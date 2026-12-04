#!/usr/bin/env node
const express = require('express');
const fs = require('fs');
const path = require('path');
const { exec, execFile, spawn } = require('child_process');
const os = require('os');
const net = require('net');
const crypto = require('crypto');
const https = require('https');
const http = require('http');
const { WebSocketServer } = require('ws');
const {
  IdentityDecryptionError,
  getCompanionDataDir,
  loadOrCreateIdentity,
  clearPairedMachineId,
  initPairingSession,
  pollPairingCompletion,
  pairWithWakeup,
  loadCompanionConfig,
  saveCompanionConfig,
} = require('./identity');
const {
  HIDDEN_DIR_NAMES,
  isHiddenOrSensitiveEntry,
  isBlockedWorkspaceRoot,
  isPathInsideOrEqual,
  safeRealpath,
  getWorkspacesFilePath,
  getRegisteredWorkspacesList,
  resolveAuthorizedWorkspacePath,
  isRegisteredWorkspacePath,
  assertAuthorizedWorkspaceDir,
  registerWorkspacePath,
  buildSafeNpmInvocation,
  buildSafeEditorInvocation,
} = require('./workspace-policy');
const { GatewayClient } = require('./gateway-client');
const { installWindowsAutostart, uninstallWindowsAutostart } = require('./autostart');
const { writeLog } = require('./logger');

const AGENT_VERSION = '2.0.0';
const DEFAULT_PORT = 3131;
const INSTANCE_ID = crypto.randomUUID();
const STARTED_AT = Date.now();
const IS_COMPANION_MODE = process.env.WAKEUP_COMPANION_MODE === '1';
const CANONICAL_APP_URL = 'https://wakeup.sh';
const CANONICAL_GATEWAY_URL = 'wss://gateway.wakeup.sh';

function getAppUrl() {
  const cfg = loadCompanionConfig();
  return (
    process.env.WAKEUP_APP_URL ||
    cfg.appUrl ||
    process.env.WAKEUP_DEFAULT_APP_URL ||
    (IS_COMPANION_MODE ? CANONICAL_APP_URL : 'http://localhost:3000')
  );
}

function getGatewayUrl() {
  const cfg = loadCompanionConfig();
  return (
    process.env.MACHINE_GATEWAY_URL ||
    cfg.gatewayUrl ||
    process.env.WAKEUP_DEFAULT_GATEWAY_URL ||
    (IS_COMPANION_MODE ? CANONICAL_GATEWAY_URL : 'ws://127.0.0.1:8080')
  );
}

const WAKEUP_APP_URL = getAppUrl();
const MACHINE_GATEWAY_URL = getGatewayUrl();

function getAllowedOrigins() {
  const origins = new Set(
    [
      'http://localhost:3000',
      'http://127.0.0.1:3000',
      'https://wakeup.sh',
      'https://www.wakeup.sh',
      ...(process.env.WAKEUP_ALLOWED_ORIGINS ? process.env.WAKEUP_ALLOWED_ORIGINS.split(',').map((s) => s.trim()) : []),
    ].filter(Boolean)
  );
  try {
    const parsedApp = new URL(getAppUrl());
    if (parsedApp.protocol === 'http:' || parsedApp.protocol === 'https:') {
      origins.add(parsedApp.origin);
    }
  } catch {}
  return origins;
}

const PROTECTED_PROCESS_NAMES = new Set([
  'system',
  'idle',
  'registry',
  'smss',
  'csrss',
  'wininit',
  'services',
  'lsass',
  'svchost',
  'dwm',
  'winlogon',
  'explorer',
  'fontdrvhost',
  'memory compression',
  'launchd',
  'kernel_task',
  'systemd',
  'init',
]);

// Track processes started by Wakeup
const managedProcesses = new Map(); // pid -> { pid, script, cwd, startedAt }
// Track short-lived WebSocket session tokens
const wsTokens = new Map(); // token -> { expiresAt }

function isAllowedHost(hostHeader) {
  if (!hostHeader || typeof hostHeader !== 'string') return false;
  const host = hostHeader.trim().toLowerCase().split(':')[0];
  return host === '127.0.0.1' || host === 'localhost' || host === 'local.wakeup.com';
}

function isAllowedOrigin(originHeader) {
  if (!originHeader) return true; // Non-browser server-to-server requests (e.g. Next.js agentFetch)
  return getAllowedOrigins().has(originHeader.trim());
}

function isProtectedProcess(processName, pid) {
  if (pid === process.pid || pid === 0 || pid === 4) return true;
  if (!processName) return false;
  const norm = String(processName).toLowerCase().replace(/\.exe$/i, '').trim();
  return PROTECTED_PROCESS_NAMES.has(norm);
}

function isSafeScriptName(script) {
  return typeof script === 'string' && /^[a-zA-Z0-9:_-]{1,64}$/.test(script);
}

function detectFramework(processName, commandLine, port) {
  const cmd = (commandLine || '').toLowerCase();
  const proc = (processName || '').toLowerCase();
  if (pidOwnsAgent(port)) return 'Wakeup Agent';
  if (cmd.includes('next') || cmd.includes('.next')) return 'Next.js';
  if (cmd.includes('vite')) return 'Vite';
  if (cmd.includes('webpack')) return 'Webpack';
  if (cmd.includes('uvicorn') || cmd.includes('fastapi')) return 'FastAPI';
  if (cmd.includes('flask')) return 'Flask';
  if (cmd.includes('django') || cmd.includes('manage.py')) return 'Django';
  if (proc.includes('postgres') || port === 5432) return 'PostgreSQL';
  if (proc.includes('redis') || port === 6379) return 'Redis';
  if (proc.includes('mongod') || port === 27017) return 'MongoDB';
  if (proc.includes('docker')) return 'Docker';
  if (proc.includes('node')) return 'Node.js';
  if (proc.includes('python')) return 'Python';
  if (proc.includes('chrome')) return 'Chrome';
  return processName || 'Unknown';
}

let activePort = DEFAULT_PORT;
let activeGatewayClient = null;
function pidOwnsAgent(port) {
  return port === activePort;
}

function classifyPort({ port, processName, executablePath, commandLine, framework, isProtected }) {
  const proc = (processName || '').toLowerCase();
  const exe = (executablePath || '').toLowerCase();
  const cmd = (commandLine || '').toLowerCase();
  const fw = (framework || '').toLowerCase();

  // 1. Process / executable / command-line evidence first
  if (
    isProtected ||
    fw === 'wakeup agent' ||
    proc.includes('sshd') ||
    proc.includes('svchost') ||
    proc.includes('spoolsv') ||
    proc.includes('lsass') ||
    proc.includes('services')
  ) {
    return { category: 'system', browserOpenable: false };
  }

  if (
    proc.includes('docker') ||
    proc.includes('containerd') ||
    proc.includes('podman') ||
    proc.includes('vmmem') ||
    exe.includes('docker')
  ) {
    return { category: 'containers', browserOpenable: port >= 3000 };
  }

  if (
    proc.includes('postgres') ||
    proc.includes('mysql') ||
    proc.includes('mongod') ||
    proc.includes('redis') ||
    proc.includes('mariadb') ||
    fw === 'postgresql' ||
    fw === 'redis' ||
    fw === 'mongodb'
  ) {
    return { category: 'databases', browserOpenable: false };
  }

  if (
    proc.includes('node') ||
    proc.includes('bun') ||
    proc.includes('deno') ||
    proc.includes('python') ||
    proc.includes('uvicorn') ||
    proc.includes('ruby') ||
    proc.includes('cargo') ||
    proc.includes('go') ||
    cmd.includes('next') ||
    cmd.includes('vite') ||
    cmd.includes('webpack') ||
    cmd.includes('flask') ||
    cmd.includes('django')
  ) {
    return { category: 'development', browserOpenable: true };
  }

  // 2. Fallback to well-known ports only when process evidence is absent/generic
  if ([5432, 3306, 6379, 27017, 1433].includes(port)) {
    return { category: 'databases', browserOpenable: false };
  }
  if ((port >= 3000 && port <= 3999) || [4200, 5000, 5173, 8000, 8080, 8888].includes(port)) {
    return { category: 'development', browserOpenable: true };
  }
  if ([22, 135, 139, 445].includes(port)) {
    return { category: 'system', browserOpenable: false };
  }

  return { category: 'other', browserOpenable: port >= 1024 };
}

function normalizePorts(rawEntries) {
  const seen = new Set();
  const normalized = [];
  for (const entry of rawEntries) {
    const port = Number(entry.port);
    const pid = Number(entry.pid || 0);
    if (!Number.isInteger(port) || port <= 0 || port > 65535) continue;
    const key = `${port}:${pid}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const processName = entry.processName || null;
    const commandLine = entry.commandLine || null;
    const executablePath = entry.executablePath || null;
    const managed = managedProcesses.has(pid);
    const isProtected = isProtectedProcess(processName, pid);
    const framework = detectFramework(processName, commandLine, port);
    const { category, browserOpenable } = classifyPort({
      port,
      processName,
      executablePath,
      commandLine,
      framework,
      isProtected,
    });

    normalized.push({
      port,
      protocol: 'tcp',
      bindAddress: entry.bindAddress || '127.0.0.1',
      pid,
      processName,
      executablePath,
      commandLine: null,
      framework,
      category,
      browserOpenable,
      startedAt: entry.startedAt || null,
      managedByWakeup: managed,
      protected: isProtected,
    });
  }
  normalized.sort((a, b) => a.port - b.port || a.pid - b.pid);
  return normalized;
}

function execHidden(command, options = {}) {
  return new Promise((resolve) => {
    exec(command, { windowsHide: true, timeout: 5000, ...options }, (error, stdout, stderr) => {
      resolve({ error, stdout: stdout || '', stderr: stderr || '' });
    });
  });
}

function execFileHidden(file, args, options = {}) {
  return new Promise((resolve) => {
    execFile(file, args, { windowsHide: true, timeout: 6000, ...options }, (error, stdout, stderr) => {
      resolve({ error, stdout: stdout || '', stderr: stderr || '' });
    });
  });
}

async function discoverListeningPorts() {
  const platform = os.platform();
  if (platform === 'win32') {
    const psScript = [
      '$ErrorActionPreference = "SilentlyContinue"',
      '$procs = @{}',
      'Get-CimInstance Win32_Process | ForEach-Object { $procs[[int]$_.ProcessId] = $_ }',
      '$conns = Get-NetTCPConnection -State Listen | ForEach-Object {',
      '  $p = $procs[[int]$_.OwningProcess]',
      '  [PSCustomObject]@{',
      '    port = [int]$_.LocalPort',
      '    bindAddress = [string]$_.LocalAddress',
      '    pid = [int]$_.OwningProcess',
      '    processName = if ($p) { $p.Name } else { $null }',
      '    executablePath = if ($p) { $p.ExecutablePath } else { $null }',
      '    commandLine = if ($p) { $p.CommandLine } else { $null }',
      '    startedAt = if ($p -and $p.CreationDate) { $p.CreationDate.ToString("o") } else { $null }',
      '  }',
      '}',
      '$conns | ConvertTo-Json -Compress',
    ].join('\n');

    const { error, stdout } = await execFileHidden('powershell.exe', [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      psScript,
    ]);

    if (!error && stdout.trim()) {
      try {
        const parsed = JSON.parse(stdout.trim());
        const list = Array.isArray(parsed) ? parsed : [parsed];
        return normalizePorts(list);
      } catch {
        // fallback below if JSON parse fails
      }
    }

    // Fallback to netstat + tasklist if Get-NetTCPConnection is restricted
    const { stdout: netOut } = await execHidden('netstat -ano -p TCP');
    const entries = [];
    for (const line of netOut.split('\n')) {
      if (!line.includes('LISTENING')) continue;
      const parts = line.trim().split(/\s+/);
      if (parts.length < 5) continue;
      const localAddr = parts[1];
      const pid = parseInt(parts[parts.length - 1], 10);
      const lastColon = localAddr.lastIndexOf(':');
      if (lastColon === -1) continue;
      const bindAddress = localAddr.slice(0, lastColon).replace(/^\[|\]$/g, '');
      const port = parseInt(localAddr.slice(lastColon + 1), 10);
      if (!Number.isNaN(port) && !Number.isNaN(pid)) {
        entries.push({ port, bindAddress, pid });
      }
    }
    return normalizePorts(entries);
  }

  // macOS / Linux
  const { error, stdout } = await execFileHidden('lsof', ['-iTCP', '-sTCP:LISTEN', '-P', '-n', '-Fn']);
  if (error || !stdout) return [];
  const entries = [];
  let currentPid = null;
  let currentCmd = null;
  for (const line of stdout.split('\n')) {
    if (line.startsWith('p')) currentPid = parseInt(line.slice(1), 10);
    else if (line.startsWith('c')) currentCmd = line.slice(1);
    else if (line.startsWith('n')) {
      const addr = line.slice(1);
      const idx = addr.lastIndexOf(':');
      if (idx !== -1 && currentPid) {
        const port = parseInt(addr.slice(idx + 1), 10);
        const bindAddress = addr.slice(0, idx) || '*';
        entries.push({ port, bindAddress, pid: currentPid, processName: currentCmd });
      }
    }
  }
  return normalizePorts(entries);
}

let prevCpuTimes = null;
function getMachineStats() {
  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const ram = Math.round(((totalMem - freeMem) / totalMem) * 100);

  const cpus = os.cpus();
  let totalUser = 0;
  let totalSys = 0;
  let totalIdle = 0;
  for (const cpu of cpus) {
    totalUser += cpu.times.user;
    totalSys += cpu.times.sys;
    totalIdle += cpu.times.idle;
  }

  const currentTimes = { totalUser, totalSys, totalIdle };
  let cpu = 0;
  if (prevCpuTimes) {
    const userDiff = currentTimes.totalUser - prevCpuTimes.totalUser;
    const sysDiff = currentTimes.totalSys - prevCpuTimes.totalSys;
    const idleDiff = currentTimes.totalIdle - prevCpuTimes.totalIdle;
    const totalDiff = userDiff + sysDiff + idleDiff;
    if (totalDiff > 0) {
      cpu = Math.round(((totalDiff - idleDiff) / totalDiff) * 100);
    }
  }
  prevCpuTimes = currentTimes;

  return {
    cpu,
    ram,
    totalMemGb: Number((totalMem / 1024 ** 3).toFixed(1)),
    freeMemGb: Number((freeMem / 1024 ** 3).toFixed(1)),
  };
}

async function isPidAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

let processHelpersOverride = null;

function _setProcessHelpersForTest(overrides) {
  processHelpersOverride = overrides || null;
}

async function inspectProcessByPid(targetPid) {
  if (processHelpersOverride?.inspectProcessByPid) {
    return processHelpersOverride.inspectProcessByPid(targetPid);
  }
  const pid = Number(targetPid);
  if (!Number.isInteger(pid) || pid <= 0) return null;
  if (os.platform() === 'win32') {
    const psScript = [
      '$ErrorActionPreference = "SilentlyContinue"',
      `$p = Get-CimInstance Win32_Process -Filter "ProcessId = ${pid}" | Select-Object ProcessId,Name,ExecutablePath,CreationDate`,
      'if ($p) { [PSCustomObject]@{ pid = [int]$p.ProcessId; processName = $p.Name; executablePath = $p.ExecutablePath; startedAt = if ($p.CreationDate) { $p.CreationDate.ToString("o") } else { $null } } | ConvertTo-Json -Compress }',
    ].join('; ');
    const { error, stdout } = await execFileHidden('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', psScript]);
    if (error || !stdout.trim()) return null;
    try {
      return JSON.parse(stdout.trim());
    } catch {
      return null;
    }
  }
  const { error, stdout } = await execFileHidden('ps', ['-p', String(pid), '-o', 'comm=,lstart=']);
  if (error || !stdout.trim()) return null;
  const line = stdout.trim();
  const spaceIdx = line.indexOf(' ');
  return {
    pid,
    processName: (spaceIdx === -1 ? line : line.slice(0, spaceIdx)).trim(),
    executablePath: null,
    startedAt: spaceIdx === -1 ? null : line.slice(spaceIdx + 1).trim(),
  };
}

function timestampsConsistent(a, b) {
  if (!a || !b) return false;
  if (String(a).trim() === String(b).trim()) return true;
  const ta = Date.parse(a);
  const tb = Date.parse(b);
  if (Number.isNaN(ta) || Number.isNaN(tb)) return false;
  return Math.abs(ta - tb) <= 2000;
}

async function stopProcessSafely({
  pid,
  port,
  expectedProcessName,
  expectedStartedAt,
  force = false,
  confirmed = false,
}) {
  const targetPid = Number(pid);
  if (!Number.isInteger(targetPid) || targetPid <= 0) {
    return { status: 400, body: { error: 'invalid_pid', message: 'A valid positive PID is required.' } };
  }

  if (isProtectedProcess(expectedProcessName, targetPid)) {
    return {
      status: 403,
      body: { error: 'protected_process', message: 'Cannot terminate a system-critical or Wakeup Agent process.' },
    };
  }

  if (confirmed !== true) {
    return {
      status: 400,
      body: {
        error: 'confirmation_required',
        message: 'Explicit user confirmation is required before stopping a process.',
      },
    };
  }

  const listPorts = processHelpersOverride?.discoverListeningPorts || discoverListeningPorts;
  const checkAlive = processHelpersOverride?.isPidAlive || isPidAlive;
  const killFn = processHelpersOverride?.terminatePid;

  const livePorts = await listPorts();
  const matchingListeners = livePorts.filter((p) => p.pid === targetPid);
  const managed = managedProcesses.get(targetPid) || null;
  const procMeta = await inspectProcessByPid(targetPid);

  const liveName = matchingListeners[0]?.processName || procMeta?.processName || null;
  if (isProtectedProcess(liveName, targetPid)) {
    return {
      status: 403,
      body: { error: 'protected_process', message: 'Cannot terminate a system-critical or Wakeup Agent process.' },
    };
  }

  const liveStartedAt = matchingListeners[0]?.startedAt || procMeta?.startedAt || null;

  if (managed) {
    if (procMeta?.startedAt && managed.startedAt && !timestampsConsistent(procMeta.startedAt, managed.startedAt)) {
      managedProcesses.delete(targetPid);
      return {
        status: 409,
        body: {
          error: 'pid_reused',
          message: `PID ${targetPid} start timestamp changed since Wakeup launched it.`,
        },
      };
    }
    if (port !== undefined && port !== null) {
      const targetPort = Number(port);
      const ownsPort = matchingListeners.some((p) => p.port === targetPort);
      if (!ownsPort) {
        return {
          status: 409,
          body: {
            error: 'ownership_changed',
            message: `PID ${targetPid} no longer owns port ${targetPort}. Refreshed state before acting.`,
          },
        };
      }
    }
  } else {
    // Unmanaged external processes CANNOT be terminated by arbitrary PID alone.
    const targetPort = port !== undefined && port !== null ? Number(port) : NaN;
    if (!Number.isInteger(targetPort) || targetPort <= 0 || targetPort > 65535) {
      return {
        status: 400,
        body: {
          error: 'port_required',
          message: 'Arbitrary PID-only termination is disabled. Select a recognized listening dev port or Wakeup-started process.',
        },
      };
    }

    const listener = matchingListeners.find((p) => p.port === targetPort);
    if (!listener) {
      return {
        status: 409,
        body: {
          error: 'ownership_changed',
          message: `PID ${targetPid} no longer owns port ${targetPort}. Refreshed state before acting.`,
        },
      };
    }

    const resolvedName = listener.processName || procMeta?.processName || null;
    if (!resolvedName) {
      return {
        status: 409,
        body: {
          error: 'unverified_process',
          message: `Could not verify process identity for PID ${targetPid} on port ${targetPort}. Refusing to terminate.`,
        },
      };
    }
    if (isProtectedProcess(resolvedName, targetPid)) {
      return {
        status: 403,
        body: { error: 'protected_process', message: 'Cannot terminate a system-critical or Wakeup Agent process.' },
      };
    }

    // Re-classify using full resolved process metadata (covers netstat fallback where listener.processName may have been null)
    const effectiveClassification = classifyPort({
      port: listener.port,
      processName: resolvedName,
      executablePath: listener.executablePath || procMeta?.executablePath || null,
      commandLine: null,
      framework: listener.framework,
      isProtected: false,
    });
    const effectiveCategory = listener.processName ? listener.category : effectiveClassification.category;

    if (effectiveCategory !== 'development') {
      return {
        status: 403,
        body: {
          error: 'process_not_eligible',
          message: `Port ${targetPort} ("${resolvedName}", category "${effectiveCategory}") is not a recognized development server.`,
        },
      };
    }

    if (!expectedProcessName || typeof expectedProcessName !== 'string' || !expectedProcessName.trim()) {
      return {
        status: 400,
        body: {
          error: 'process_identity_required',
          message: 'Expected process name is required to verify PID consistency before stopping.',
        },
      };
    }
    const exp = expectedProcessName.toLowerCase().replace(/\.exe$/i, '').trim();
    const actual = resolvedName.toLowerCase().replace(/\.exe$/i, '').trim();
    if (exp !== actual) {
      return {
        status: 409,
        body: {
          error: 'pid_reused',
          message: `Expected "${expectedProcessName}" on PID ${targetPid}, but found "${resolvedName}".`,
        },
      };
    }

    if (expectedStartedAt && (!liveStartedAt || !timestampsConsistent(expectedStartedAt, liveStartedAt))) {
      return {
        status: 409,
        body: {
          error: 'pid_reused',
          message: `PID ${targetPid} start timestamp changed or could not be verified. Refreshed state before acting.`,
        },
      };
    }
  }

  const isWin = os.platform() === 'win32';
  let method = 'graceful';

  if (killFn) {
    await killFn(targetPid, { force: false });
  } else if (isWin) {
    await execFileHidden('taskkill', ['/PID', String(targetPid)]);
  } else {
    try {
      process.kill(targetPid, 'SIGTERM');
    } catch {}
  }

  // Wait up to 1500ms for graceful exit
  let alive = await checkAlive(targetPid);
  for (let i = 0; i < 5 && alive; i++) {
    await new Promise((r) => setTimeout(r, 300));
    alive = await checkAlive(targetPid);
  }

  if (alive && force) {
    method = 'forced';
    if (killFn) {
      await killFn(targetPid, { force: true });
    } else if (isWin) {
      await execFileHidden('taskkill', ['/F', '/T', '/PID', String(targetPid)]);
    } else {
      try {
        process.kill(targetPid, 'SIGKILL');
      } catch {}
    }
    await new Promise((r) => setTimeout(r, 300));
    alive = await checkAlive(targetPid);
  }

  if (alive) {
    return {
      status: 409,
      body: {
        error: 'still_running',
        message: `Process ${targetPid} did not exit gracefully. Confirm force stop to terminate.`,
      },
    };
  }

  managedProcesses.delete(targetPid);
  return {
    status: 200,
    body: {
      success: true,
      pid: targetPid,
      port: port ? Number(port) : null,
      method,
      affectedPorts: matchingListeners.map((l) => l.port),
    },
  };
}

async function scanDirectory(targetPath, { allowUnregistered = false } = {}) {
  const resolved = assertAuthorizedWorkspaceDir(targetPath);
  if (!allowUnregistered && !isRegisteredWorkspacePath(resolved)) {
    throw new Error('Workspace path is not registered on this machine');
  }

  const result = {
    name: path.basename(resolved),
    description: '',
    tags: [],
    githubUrl: '',
    lastCommitMessage: '',
    deployHints: [],
    folderPath: resolved,
  };

  const pkgPath = path.join(resolved, 'package.json');
  if (fs.existsSync(pkgPath) && !fs.lstatSync(pkgPath).isSymbolicLink()) {
    try {
      const realPkg = fs.realpathSync(pkgPath);
      if (isPathInsideOrEqual(realPkg, resolved)) {
        const pkg = JSON.parse(fs.readFileSync(realPkg, 'utf8'));
        if (pkg.name) result.name = pkg.name;
        if (pkg.description) result.description = pkg.description;
        const allDeps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
        if (allDeps['next']) result.tags.push('Next.js');
        if (allDeps['react']) result.tags.push('React');
        if (allDeps['vue']) result.tags.push('Vue');
        if (allDeps['svelte']) result.tags.push('Svelte');
        if (allDeps['vite']) result.tags.push('Vite');
        if (allDeps['express'] || allDeps['fastapi'] || allDeps['flask']) result.tags.push('Backend');
        if (allDeps['prisma']) result.tags.push('Prisma');
        if (allDeps['tailwindcss']) result.tags.push('TailwindCSS');
        if (allDeps['typescript']) result.tags.push('TypeScript');
      }
    } catch {}
  }

  if (fs.existsSync(path.join(resolved, 'requirements.txt')) || fs.existsSync(path.join(resolved, 'main.py'))) {
    result.tags.push('Python');
  }
  if (fs.existsSync(path.join(resolved, 'go.mod'))) result.tags.push('Go');
  if (fs.existsSync(path.join(resolved, 'Cargo.toml'))) result.tags.push('Rust');
  if (fs.existsSync(path.join(resolved, 'Dockerfile'))) result.tags.push('Docker');

  const gitDir = path.join(resolved, '.git');
  if (fs.existsSync(gitDir) && !fs.lstatSync(gitDir).isSymbolicLink()) {
    const [{ stdout: urlOut }, { stdout: msgOut }] = await Promise.all([
      execFileHidden('git', ['remote', 'get-url', 'origin'], { cwd: resolved }),
      execFileHidden('git', ['log', '-1', '--pretty=%s'], { cwd: resolved }),
    ]);
    if (urlOut.trim()) result.githubUrl = urlOut.trim();
    if (msgOut.trim()) result.lastCommitMessage = msgOut.trim();
  }

  result.tags = [...new Set(result.tags)];
  try {
    result.rootFiles = getWorkspaceFiles(resolved);
  } catch {
    result.rootFiles = [];
  }
  return result;
}

async function getGitInfo(targetPath) {
  if (!targetPath || !fs.existsSync(targetPath)) {
    return { branch: '', commit: '', uncommitted: 0, error: 'Workspace path does not exist' };
  }
  const resolved = safeRealpath(targetPath);
  if (!resolved || !isRegisteredWorkspacePath(resolved)) {
    return { branch: '', commit: '', uncommitted: 0, error: 'Workspace path is not registered on this machine' };
  }
  const gitDir = path.join(resolved, '.git');
  if (!fs.existsSync(gitDir) || fs.lstatSync(gitDir).isSymbolicLink()) {
    return { branch: '', commit: '', uncommitted: 0, error: null };
  }
  const [{ stdout: branch }, { stdout: commit }, { stdout: statusOut }] = await Promise.all([
    execFileHidden('git', ['branch', '--show-current'], { cwd: resolved }),
    execFileHidden('git', ['log', '-1', '--pretty=%s'], { cwd: resolved }),
    execFileHidden('git', ['status', '--porcelain'], { cwd: resolved }),
  ]);
  const uncommitted = statusOut ? statusOut.split('\n').filter((l) => l.trim()).length : 0;
  return { branch: branch.trim(), commit: commit.trim(), uncommitted, error: null };
}

function getNpmScripts(targetPath) {
  const resolved = safeRealpath(targetPath);
  if (!resolved || isBlockedWorkspaceRoot(resolved)) return {};
  const pkgPath = path.join(resolved, 'package.json');
  if (!fs.existsSync(pkgPath)) return {};
  try {
    if (fs.lstatSync(pkgPath).isSymbolicLink()) return {};
    const realPkg = fs.realpathSync(pkgPath);
    if (!isPathInsideOrEqual(realPkg, resolved)) return {};
    const pkg = JSON.parse(fs.readFileSync(realPkg, 'utf8'));
    return pkg.scripts || {};
  } catch {
    return {};
  }
}

function getWorkspaceFiles(targetPath, subPath = '') {
  const realRoot = assertAuthorizedWorkspaceDir(targetPath);
  if (typeof subPath !== 'string' || subPath.includes('\0')) {
    throw new Error('Invalid subpath');
  }
  const resolvedTarget = subPath ? path.resolve(realRoot, subPath) : realRoot;
  if (!isPathInsideOrEqual(resolvedTarget, realRoot)) {
    throw new Error('Path traversal outside workspace is not permitted');
  }
  if (!fs.existsSync(resolvedTarget)) {
    throw new Error('Target directory does not exist');
  }
  if (fs.lstatSync(resolvedTarget).isSymbolicLink()) {
    throw new Error('Path traversal outside workspace is not permitted');
  }
  const realTarget = fs.realpathSync(resolvedTarget);
  if (!isPathInsideOrEqual(realTarget, realRoot)) {
    throw new Error('Path traversal outside workspace is not permitted');
  }
  if (isBlockedWorkspaceRoot(realTarget)) {
    throw new Error('Access to sensitive directory inside workspace is not permitted');
  }
  const relFromRoot = path.relative(realRoot, realTarget);
  if (relFromRoot) {
    const relSegments = relFromRoot.split(/[\\/]+/).filter(Boolean);
    if (relSegments.some((seg) => isHiddenOrSensitiveEntry(seg))) {
      throw new Error('Access to hidden or sensitive workspace directory is not permitted');
    }
  }
  const items = fs.readdirSync(realTarget, { withFileTypes: true });
  return items
    .filter((item) => {
      if (item.isSymbolicLink() || isHiddenOrSensitiveEntry(item.name)) return false;
      const itemReal = safeRealpath(path.join(realTarget, item.name));
      return Boolean(itemReal && isPathInsideOrEqual(itemReal, realRoot));
    })
    .map((item) => ({ name: item.name, isDirectory: item.isDirectory() }))
    .sort((a, b) => (a.isDirectory === b.isDirectory ? a.name.localeCompare(b.name) : a.isDirectory ? -1 : 1))
    .slice(0, 60);
}

function readTopicFilesInWorkspaces(topic, optionalPath = '') {
  if (!topic || typeof topic !== 'string' || !topic.trim()) {
    throw new Error('Missing topic');
  }
  const needle = topic.trim().toLowerCase();
  let roots = [];
  if (optionalPath && typeof optionalPath === 'string' && optionalPath.trim()) {
    const auth = resolveAuthorizedWorkspacePath(optionalPath);
    if (!auth) {
      throw new Error('Workspace path is not registered on this machine');
    }
    roots = [auth.realTarget];
  } else {
    roots = getRegisteredWorkspacesList();
  }

  if (roots.length === 0) {
    return { files: [], error: 'No registered workspaces available on this machine' };
  }

  const MAX_FILES = 3;
  const MAX_LINES = 200;
  const MAX_FILE_BYTES = 512 * 1024;
  const BINARY_AND_LOCK_EXTS = [
    '.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico', '.pdf', '.exe', '.dll',
    '.blob', '.zip', '.tar', '.gz', '.7z', '.wasm', '.node', '.so', '.dylib',
    '.glb', '.gltf', '.woff', '.woff2', '.ttf',
  ];
  const SKIP_FILENAMES = new Set(['package-lock.json', 'yarn.lock', 'pnpm-lock.yaml']);
  const filesFound = [];

  for (const rootDir of roots) {
    if (filesFound.length >= MAX_FILES) break;
    const realRoot = safeRealpath(rootDir);
    if (!realRoot || isBlockedWorkspaceRoot(realRoot)) continue;

    function traverse(dir) {
      if (filesFound.length >= MAX_FILES) return;
      let items = [];
      try {
        items = fs.readdirSync(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const item of items) {
        if (filesFound.length >= MAX_FILES) break;
        if (item.isSymbolicLink()) continue;
        if (isHiddenOrSensitiveEntry(item.name)) continue;
        const lower = item.name.toLowerCase();
        const fullPath = path.join(dir, item.name);
        try {
          if (fs.lstatSync(fullPath).isSymbolicLink()) continue;
        } catch {
          continue;
        }
        const realFull = safeRealpath(fullPath);
        if (!realFull || !isPathInsideOrEqual(realFull, realRoot) || isBlockedWorkspaceRoot(realFull)) {
          continue;
        }

        if (item.isDirectory()) {
          traverse(realFull);
        } else if (item.isFile()) {
          if (SKIP_FILENAMES.has(lower) || BINARY_AND_LOCK_EXTS.some((ext) => lower.endsWith(ext))) {
            continue;
          }
          try {
            const st = fs.statSync(realFull);
            if (st.size > MAX_FILE_BYTES) continue;
            const content = fs.readFileSync(realFull, 'utf8');
            if (lower.includes(needle) || content.toLowerCase().includes(needle)) {
              const lines = content.split('\n');
              filesFound.push({
                path: path.relative(realRoot, realFull),
                workspace: path.basename(realRoot),
                content: lines.slice(0, MAX_LINES).join('\n'),
                truncated: lines.length > MAX_LINES,
              });
            }
          } catch {}
        }
      }
    }

    traverse(realRoot);
  }

  return { files: filesFound };
}

function writeWorkspaceContextFiles(targetPath, claudeMd, agentsMd) {
  if (!targetPath || typeof targetPath !== 'string' || !fs.existsSync(targetPath)) {
    throw new Error('Workspace path does not exist');
  }
  if (!isRegisteredWorkspacePath(targetPath)) {
    throw new Error('Workspace path is not registered on this machine');
  }
  const resolved = fs.realpathSync(path.resolve(targetPath));
  if (!fs.statSync(resolved).isDirectory()) {
    throw new Error('Workspace path must be a directory');
  }
  const MAX_CONTEXT_BYTES = 100 * 1024;
  if (typeof claudeMd !== 'string' || !claudeMd.trim() || Buffer.byteLength(claudeMd, 'utf8') > MAX_CONTEXT_BYTES) {
    throw new Error('Invalid CLAUDE.md content');
  }
  if (typeof agentsMd !== 'string' || !agentsMd.trim() || Buffer.byteLength(agentsMd, 'utf8') > MAX_CONTEXT_BYTES) {
    throw new Error('Invalid AGENTS.md content');
  }
  for (const [fileName, content] of [['CLAUDE.md', claudeMd], ['AGENTS.md', agentsMd]]) {
    const destPath = path.join(resolved, fileName);
    if (fs.existsSync(destPath)) {
      if (fs.lstatSync(destPath).isSymbolicLink()) {
        throw new Error(`Refusing to write ${fileName} through a symbolic link`);
      }
      const realDest = fs.realpathSync(destPath);
      if (realDest !== path.join(resolved, fileName)) {
        throw new Error(`Refusing to write ${fileName} outside workspace`);
      }
    }
    fs.writeFileSync(destPath, content, 'utf8');
  }
  return { success: true, written: ['CLAUDE.md', 'AGENTS.md'], path: resolved };
}

function launchApplicationOrUrl(payload = {}) {
  const { app: appName, browser, url } = payload || {};
  const isWin = os.platform() === 'win32';

  if (url) {
    let parsed;
    try {
      parsed = new URL(String(url));
    } catch {
      throw new Error('Invalid URL format');
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error('Only HTTP and HTTPS URLs are permitted');
    }
    if (parsed.username || parsed.password) {
      throw new Error('URLs with embedded credentials are not permitted');
    }
    const safeUrl = parsed.toString();
    if (/[\r\n\0"&|<>^`]/.test(safeUrl)) {
      throw new Error('URL contains unsafe characters');
    }
    if (isWin) {
      const target = browser === 'chrome' ? 'chrome' : browser === 'edge' ? 'msedge' : null;
      const args = target ? ['/c', 'start', '', target, safeUrl] : ['/c', 'start', '', safeUrl];
      spawn('cmd.exe', args, { detached: true, stdio: 'ignore', windowsHide: true }).unref();
    } else {
      spawn('open', [safeUrl], { detached: true, stdio: 'ignore' }).unref();
    }
    return { success: true };
  }

  if (typeof appName !== 'string' || !appName.trim()) {
    throw new Error('Missing app name');
  }

  const allowedApps = new Map([
    ['VS Code', isWin ? ['cmd.exe', ['/c', 'start', '', 'code']] : ['open', ['-a', 'Visual Studio Code']]],
    ['Terminal', isWin ? ['cmd.exe', ['/c', 'start', 'cmd.exe']] : ['open', ['-a', 'Terminal']]],
    ['Chrome', isWin ? ['cmd.exe', ['/c', 'start', '', 'chrome']] : ['open', ['-a', 'Google Chrome']]],
    ['Brave', isWin ? ['cmd.exe', ['/c', 'start', '', 'brave']] : ['open', ['-a', 'Brave Browser']]],
    ['Discord', isWin ? ['cmd.exe', ['/c', 'start', '', 'discord://']] : ['open', ['-a', 'Discord']]],
    ['Spotify', isWin ? ['cmd.exe', ['/c', 'start', '', 'spotify:']] : ['open', ['-a', 'Spotify']]],
    ['Docker Desktop', isWin ? ['cmd.exe', ['/c', 'start', '', 'Docker Desktop']] : ['open', ['-a', 'Docker']]],
  ]);

  const mapped = allowedApps.get(appName);
  if (!mapped) {
    throw new Error(`Application "${appName}" is not in the launcher allowlist`);
  }
  spawn(mapped[0], mapped[1], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
  return { success: true };
}

async function pickWindowsFolderAndScan() {
  if (os.platform() !== 'win32') {
    throw new Error('Folder picker is only supported on Windows');
  }
  const psScriptPath = path.join(__dirname, 'picker.ps1');
  const psArgs = fs.existsSync(psScriptPath)
    ? ['-ExecutionPolicy', 'Bypass', '-File', psScriptPath]
    : [
        '-NoProfile',
        '-ExecutionPolicy',
        'Bypass',
        '-Command',
        "Add-Type -AssemblyName System.Windows.Forms; $f = New-Object System.Windows.Forms.FolderBrowserDialog; if ($f.ShowDialog() -eq 'OK') { $f.SelectedPath }",
      ];
  const { error, stdout } = await execFileHidden('powershell.exe', psArgs, { timeout: 55_000 });
  if (error) throw new Error(error.message);
  const pickedPath = (stdout || '').trim();
  if (!pickedPath) return { cancelled: true };
  return { cancelled: false, ...(await scanDirectory(pickedPath, { allowUnregistered: true })) };
}

async function getRegisteredWorkspacesStatus() {
  const workspaces = getRegisteredWorkspacesList();
  if (workspaces.length === 0) return [];

  return Promise.all(
    workspaces.map(async (targetPath) => {
      const exists = fs.existsSync(targetPath);
      const name = path.basename(targetPath);
      const git = exists ? await getGitInfo(targetPath) : { branch: '', commit: '', uncommitted: 0, error: 'Missing' };
      const npmScripts = exists ? getNpmScripts(targetPath) : {};
      return {
        path: targetPath,
        name,
        exists,
        branch: git.branch,
        uncommitted: git.uncommitted,
        lastCommit: git.commit,
        npmScripts,
      };
    })
  );
}

async function buildSnapshot(workspacePath = '') {
  const [portsResult, workspacesResult, workspaceDetail] = await Promise.all([
    discoverListeningPorts()
      .then((data) => ({ data, error: null }))
      .catch((err) => ({ data: [], error: err.message })),
    getRegisteredWorkspacesStatus()
      .then((data) => ({ data, error: null }))
      .catch((err) => ({ data: [], error: err.message })),
    (async () => {
      if (!workspacePath) return { path: '', exists: false, files: [], git: null, npmScripts: {}, error: null };
      const exists = fs.existsSync(workspacePath);
      if (!exists) {
        return {
          path: workspacePath,
          exists: false,
          files: [],
          git: null,
          npmScripts: {},
          error: 'Workspace directory not found on disk',
        };
      }
      const auth = resolveAuthorizedWorkspacePath(workspacePath);
      if (!auth) {
        return {
          path: workspacePath,
          exists: true,
          files: [],
          git: null,
          npmScripts: {},
          error: 'Workspace path is not registered on this machine',
        };
      }
      const resolvedWs = auth.realTarget;
      let files = [];
      let filesError = null;
      try {
        files = getWorkspaceFiles(resolvedWs);
      } catch (err) {
        filesError = err.message;
      }
      const git = await getGitInfo(resolvedWs);
      const npmScripts = getNpmScripts(resolvedWs);
      return {
        path: resolvedWs,
        exists: true,
        files,
        git,
        npmScripts,
        error: filesError || git.error,
      };
    })(),
  ]);

  return {
    agent: {
      version: AGENT_VERSION,
      instanceId: INSTANCE_ID,
      uptimeSec: Math.floor((Date.now() - STARTED_AT) / 1000),
      platform: os.platform(),
      hostname: os.hostname(),
      port: activePort,
    },
    machine: getMachineStats(),
    ports: portsResult.data,
    portsError: portsResult.error,
    workspaces: workspacesResult.data,
    workspacesError: workspacesResult.error,
    workspace: workspaceDetail,
    managedPids: Array.from(managedProcesses.values()),
    timestamp: new Date().toISOString(),
  };
}

function createAgentApp(agentSecret) {
  const app = express();
  app.use(express.json({ limit: '256kb' }));

  // 1. Host & Origin validation (DNS rebinding + CSRF defense)
  app.use((req, res, next) => {
    if (!isAllowedHost(req.headers.host)) {
      return res.status(403).json({ error: 'invalid_host' });
    }
    const origin = req.headers.origin;
    if (!isAllowedOrigin(origin)) {
      return res.status(403).json({ error: 'invalid_origin' });
    }
    if (origin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type,x-wakeup-agent-secret');
    }
    if (req.method === 'OPTIONS') {
      return res.status(204).end();
    }
    next();
  });

  // 2. Minimal unauthenticated health probe for discovery
  app.get('/health', (req, res) => {
    res.json({
      ok: true,
      agent: 'wakeup-agent',
      version: AGENT_VERSION,
      instanceId: INSTANCE_ID,
      port: activePort,
    });
  });

  // 3. Constant-time authentication for all other endpoints
  app.use((req, res, next) => {
    const provided = req.headers['x-wakeup-agent-secret'];
    if (typeof provided !== 'string' || provided.length !== agentSecret.length) {
      return res.status(403).json({ error: 'forbidden' });
    }
    const ok = crypto.timingSafeEqual(Buffer.from(provided), Buffer.from(agentSecret));
    if (!ok) {
      return res.status(403).json({ error: 'forbidden' });
    }
    next();
  });

  // 4. Short-lived WebSocket session token
  app.post('/ws-token', (req, res) => {
    const token = crypto.randomBytes(24).toString('hex');
    const expiresAt = Date.now() + 60_000;
    wsTokens.set(token, { expiresAt });
    res.json({ token, expiresAt });
  });

  // 5. Unified Machine Snapshot
  app.get('/snapshot', async (req, res) => {
    const workspacePath = typeof req.query.workspace === 'string' ? req.query.workspace.trim() : '';
    res.json(await buildSnapshot(workspacePath));
  });

  app.get('/stats', (req, res) => res.json(getMachineStats()));

  app.get('/ports', async (req, res) => {
    try {
      const ports = await discoverListeningPorts();
      res.json(ports);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/processes/stop', async (req, res) => {
    try {
      const result = await stopProcessSafely(req.body || {});
      res.status(result.status).json(result.body);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.get('/files', (req, res) => {
    const targetPath = req.query.path;
    const subPath = typeof req.query.subPath === 'string' ? req.query.subPath : '';
    if (!targetPath || typeof targetPath !== 'string') {
      return res.status(400).json({ error: 'Missing path' });
    }
    const auth = resolveAuthorizedWorkspacePath(targetPath);
    if (!auth) {
      return res.status(403).json({ error: 'Workspace path is not registered on this machine' });
    }
    try {
      res.json(getWorkspaceFiles(auth.realTarget, subPath));
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.get('/git', async (req, res) => {
    const targetPath = req.query.path;
    if (!targetPath || typeof targetPath !== 'string') {
      return res.status(400).json({ error: 'Missing path' });
    }
    const auth = resolveAuthorizedWorkspacePath(targetPath);
    if (!auth) {
      return res.status(403).json({ error: 'Workspace path is not registered on this machine' });
    }
    res.json(await getGitInfo(auth.realTarget));
  });

  app.get('/git-status-all', async (req, res) => {
    res.json(await getRegisteredWorkspacesStatus());
  });

  app.get('/npm-scripts', (req, res) => {
    const targetPath = req.query.path;
    if (!targetPath || typeof targetPath !== 'string') {
      return res.status(400).json({ error: 'Missing path' });
    }
    const auth = resolveAuthorizedWorkspacePath(targetPath);
    if (!auth) {
      return res.status(403).json({ error: 'Workspace path is not registered on this machine' });
    }
    res.json({ scripts: getNpmScripts(auth.realTarget) });
  });

  app.post('/run-npm-script', (req, res) => {
    const { path: targetPath, script } = req.body || {};
    if (!targetPath || !isSafeScriptName(script)) {
      return res.status(400).json({ error: 'Invalid workspace path or script name' });
    }
    const auth = resolveAuthorizedWorkspacePath(targetPath);
    if (!auth) {
      return res.status(403).json({ error: 'Workspace path is not registered on this machine' });
    }
    const resolvedWs = auth.realTarget;
    const scripts = getNpmScripts(resolvedWs);
    if (!Object.prototype.hasOwnProperty.call(scripts, script)) {
      return res.status(400).json({ error: `Script "${script}" not found in package.json` });
    }

    const inv = buildSafeNpmInvocation(script);
    const child = spawn(inv.command, inv.args, {
      cwd: resolvedWs,
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    });
    child.on('error', (err) => console.error('[run-npm-script] failed:', err.message));
    if (child.pid) {
      managedProcesses.set(child.pid, {
        pid: child.pid,
        script,
        cwd: resolvedWs,
        startedAt: new Date().toISOString(),
      });
      child.on('exit', () => managedProcesses.delete(child.pid));
    }
    child.unref();
    res.json({ success: true, pid: child.pid || null });
  });

  app.post('/open', (req, res) => {
    const { path: targetPath, app: appToOpen } = req.body || {};
    if (!targetPath || typeof targetPath !== 'string' || !fs.existsSync(targetPath)) {
      return res.status(400).json({ error: 'Target path does not exist' });
    }
    const auth = resolveAuthorizedWorkspacePath(targetPath);
    if (!auth) {
      return res.status(403).json({ error: 'Workspace path is not registered on this machine' });
    }
    try {
      const inv = buildSafeEditorInvocation(auth.realTarget, appToOpen);
      const child = spawn(inv.command, inv.args, { detached: true, stdio: 'ignore', windowsHide: true });
      child.on('error', (err) => console.error('[open] failed:', err.message));
      child.unref();
      res.json({ success: true });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/launch', (req, res) => {
    try {
      res.json(launchApplicationOrUrl(req.body || {}));
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/register-workspace', (req, res) => {
    try {
      res.json(registerWorkspacePath(req.body?.path));
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/scan-project', async (req, res) => {
    const targetPath = req.body?.path;
    if (!targetPath || typeof targetPath !== 'string') {
      return res.status(400).json({ error: 'Missing path' });
    }
    try {
      res.json(await scanDirectory(targetPath));
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/pick-and-scan-folder', async (req, res) => {
    if (os.platform() !== 'win32') {
      return res.status(400).json({ error: 'Folder picker only supported on Windows' });
    }
    try {
      const picked = await pickWindowsFolderAndScan();
      if (picked.cancelled) return res.status(400).json({ error: 'No folder selected' });
      res.json(picked);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.get('/read-files', (req, res) => {
    const topic = req.query.topic;
    const optionalPath = typeof req.query.path === 'string' ? req.query.path : '';
    try {
      res.json(readTopicFilesInWorkspaces(topic, optionalPath));
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/generate-context', async (req, res) => {
    const targetPath = req.body?.path;
    if (!targetPath || typeof targetPath !== 'string') {
      return res.status(400).json({ error: 'Missing path' });
    }
    const auth = resolveAuthorizedWorkspacePath(targetPath);
    if (!auth) {
      return res.status(403).json({ error: 'Workspace path is not registered on this machine' });
    }
    const resolvedWs = auth.realTarget;
    try {
      const scanned = await scanDirectory(resolvedWs);
      const rootFiles = getWorkspaceFiles(resolvedWs);
      const appUrl = getAppUrl();
      const response = await fetch(`${appUrl}/api/projects/generate-context`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-wakeup-agent-secret': agentSecret,
        },
        body: JSON.stringify({ scanned: { ...scanned, rootFiles } }),
      });
      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || `API returned ${response.status}`);
      }
      const { claudeMd, agentsMd } = await response.json();
      if (!claudeMd || !agentsMd) throw new Error('Missing generated context files');
      writeWorkspaceContextFiles(resolvedWs, claudeMd, agentsMd);
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/pair/start', async (req, res) => {
    try {
      const data = await initPairingSession(WAKEUP_APP_URL);
      void pollPairingCompletion(WAKEUP_APP_URL, data.pollSecret, () => {
        if (activeGatewayClient) {
          activeGatewayClient.start();
        }
      }).catch(() => {});
      res.json({
        code: data.code,
        verificationPath: data.verificationPath,
        expiresAt: data.expiresAt,
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/restart', (req, res) => {
    res.json({ success: true, message: 'Restarting agent...' });
    setTimeout(() => process.exit(0), 300);
  });

  return app;
}

function timingSafeEqualStr(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function createSupervisorApp(supervisorToken, { getGatewayClient, onShutdown } = {}) {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  app.use((req, res, next) => {
    const provided = req.headers['x-supervisor-token'];
    if (!supervisorToken || !timingSafeEqualStr(provided, supervisorToken)) {
      return res.status(401).json({ error: 'Unauthorized supervisor request' });
    }
    next();
  });

  app.get('/companion/status', (req, res) => {
    const client = typeof getGatewayClient === 'function' ? getGatewayClient() : activeGatewayClient;
    const gwStatus = client ? client.getStatus() : {
      state: 'unpaired',
      paired: false,
      machineId: null,
      machineName: os.hostname(),
      gatewayUrl: getGatewayUrl(),
      paused: false,
      attempts: 0,
      connectedAt: null,
      lastError: null,
    };
    res.json({
      agentVersion: AGENT_VERSION,
      pid: process.pid,
      uptimeSeconds: Math.floor((Date.now() - STARTED_AT) / 1000),
      appUrl: getAppUrl(),
      gatewayUrl: getGatewayUrl(),
      dataDir: getCompanionDataDir(),
      ...gwStatus,
    });
  });

  app.post('/companion/pair', async (req, res) => {
    try {
      const appUrl = getAppUrl();
      const data = await initPairingSession(appUrl);
      void pollPairingCompletion(appUrl, data.pollSecret, () => {
        const client = typeof getGatewayClient === 'function' ? getGatewayClient() : activeGatewayClient;
        if (client) client.start();
      }).catch(() => {});
      res.json({
        code: data.code,
        verificationPath: data.verificationPath,
        verificationUrl: `${appUrl.replace(/\/$/, '')}${data.verificationPath || `/pair?code=${encodeURIComponent(data.code)}`}`,
        expiresAt: data.expiresAt,
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/companion/pause', (req, res) => {
    const client = typeof getGatewayClient === 'function' ? getGatewayClient() : activeGatewayClient;
    if (client) client.pause();
    saveCompanionConfig({ paused: true });
    res.json({ success: true, paused: true });
  });

  app.post('/companion/resume', (req, res) => {
    const client = typeof getGatewayClient === 'function' ? getGatewayClient() : activeGatewayClient;
    saveCompanionConfig({ paused: false });
    if (client) client.resume();
    res.json({ success: true, paused: false });
  });

  app.post('/companion/config', (req, res) => {
    const { appUrl, gatewayUrl } = req.body || {};
    const patch = {};
    if (typeof appUrl === 'string' && /^https?:\/\/.+/.test(appUrl.trim())) {
      patch.appUrl = appUrl.trim().replace(/\/$/, '');
    }
    if (typeof gatewayUrl === 'string' && /^wss?:\/\/.+/.test(gatewayUrl.trim())) {
      patch.gatewayUrl = gatewayUrl.trim().replace(/\/$/, '');
    }
    const updated = saveCompanionConfig(patch);
    const client = typeof getGatewayClient === 'function' ? getGatewayClient() : activeGatewayClient;
    if (patch.gatewayUrl && client) {
      client.gatewayUrl = patch.gatewayUrl;
      if (!client.paused) {
        client.stop();
        client.start();
      }
    }
    res.json({ success: true, config: updated });
  });

  app.post('/companion/unpair', (req, res) => {
    const client = typeof getGatewayClient === 'function' ? getGatewayClient() : activeGatewayClient;
    if (client) client.stop();
    clearPairedMachineId();
    res.json({ success: true, paired: false });
  });

  app.post('/companion/shutdown', (req, res) => {
    res.json({ success: true });
    if (typeof onShutdown === 'function') {
      setTimeout(() => onShutdown(), 50);
    } else {
      setTimeout(() => process.exit(0), 50);
    }
  });

  return app;
}

function acquireCompanionLock() {
  const lockPath = path.join(getCompanionDataDir(), 'companion.lock');
  if (fs.existsSync(lockPath)) {
    try {
      const existing = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
      if (existing?.pid && existing.pid !== process.pid) {
        try {
          process.kill(existing.pid, 0);
          return { acquired: false, existingPid: existing.pid, lockPath };
        } catch {
          // Stale lockfile from crashed process
        }
      }
    } catch {}
  }
  try {
    fs.writeFileSync(lockPath, JSON.stringify({ pid: process.pid, startedAt: STARTED_AT }), { mode: 0o600 });
  } catch {}
  return { acquired: true, lockPath };
}

function releaseCompanionLock() {
  try {
    const lockPath = path.join(getCompanionDataDir(), 'companion.lock');
    if (fs.existsSync(lockPath)) {
      const existing = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
      if (existing?.pid === process.pid) {
        fs.unlinkSync(lockPath);
      }
    }
  } catch {}
}

function startAgentServer() {
  if (IS_COMPANION_MODE) {
    const lock = acquireCompanionLock();
    if (!lock.acquired) {
      writeLog('warn', 'companion.duplicate_prevented', { existingPid: lock.existingPid });
      console.error(`⚠️  Wakeup Companion sidecar already running (PID ${lock.existingPid}). Exiting.`);
      process.exit(0);
    }
    process.on('exit', releaseCompanionLock);
    process.on('uncaughtException', (err) => {
      writeLog('error', 'companion.uncaught_exception', { message: err?.message, stack: err?.stack });
      releaseCompanionLock();
      process.exit(1);
    });
    process.on('unhandledRejection', (reason) => {
      writeLog('error', 'companion.unhandled_rejection', { reason: String(reason) });
    });
  }

  const AGENT_SECRET = crypto.randomBytes(32).toString('hex');
  const dataDir = getCompanionDataDir();
  const secretBaseDir = IS_COMPANION_MODE ? dataDir : __dirname;
  const SECRET_PATH = path.join(secretBaseDir, '.agent-secret');
  try {
    fs.writeFileSync(SECRET_PATH, AGENT_SECRET, { mode: 0o600 });
  } catch {}

  const certsPath = path.join(__dirname, 'certs');
  const keyPath = path.join(certsPath, 'local.key');
  const crtPath = path.join(certsPath, 'local.crt');
  let httpsServer = null;

  if (fs.existsSync(keyPath) && fs.existsSync(crtPath)) {
    const serverOptions = {
      key: fs.readFileSync(keyPath),
      cert: fs.readFileSync(crtPath),
    };
    const app = createAgentApp(AGENT_SECRET);
    const server = https.createServer(serverOptions, app);
    httpsServer = server;
    const wss = new WebSocketServer({ server });

  wss.on('connection', (ws, req) => {
    if (!isAllowedHost(req.headers.host) || !isAllowedOrigin(req.headers.origin)) {
      ws.close(4403, 'Forbidden origin or host');
      return;
    }

    const params = new URL(req.url, 'https://127.0.0.1').searchParams;
    const token = params.get('token');
    const tokenEntry = token ? wsTokens.get(token) : null;
    if (!tokenEntry || tokenEntry.expiresAt < Date.now()) {
      ws.close(4401, 'Unauthorized WebSocket session');
      return;
    }
    wsTokens.delete(token); // single-use

    const rawCwd = params.get('cwd');
    let cwd = os.homedir();
    if (rawCwd) {
      const auth = resolveAuthorizedWorkspacePath(rawCwd);
      if (!auth) {
        ws.close(4403, 'Workspace path is not registered on this machine');
        return;
      }
      cwd = auth.realTarget;
    }

    const shell = process.platform === 'win32' ? 'powershell.exe' : 'bash';
    const pty = spawn(shell, [], { cwd, env: process.env, windowsHide: true });

    if (ws.readyState === ws.OPEN) {
      ws.send(`\r\n*** Connected to Wakeup Terminal (${cwd}) ***\r\n\r\n`);
    }

    pty.on('error', (err) => {
      if (ws.readyState === ws.OPEN) {
        ws.send(`\r\n*** Terminal Error: ${err.message} ***\r\n`);
        ws.close(1011, 'PTY spawn failed');
      }
    });

    ws.on('message', (data) => {
      const raw = data.toString();
      if (ws.readyState === ws.OPEN) ws.send(raw === '\r' ? '\r\n' : raw);
      const msg = process.platform === 'win32' ? raw.replace(/\r(?!\n)/g, '\r\n') : raw;
      try {
        pty.stdin.write(msg);
      } catch {}
    });

    pty.stdout.on('data', (data) => {
      if (ws.readyState === ws.OPEN) ws.send(data.toString());
    });
    pty.stderr.on('data', (data) => {
      if (ws.readyState === ws.OPEN) ws.send(data.toString());
    });

    ws.on('close', () => pty.kill());
    pty.on('exit', () => {
      if (ws.readyState === ws.OPEN) ws.close(1000, 'Shell exited');
    });
  });

    function listenOnPort(port) {
      activePort = port;
      server.listen(port, '127.0.0.1', () => {
        console.log(`⚡ Wakeup Agent v${AGENT_VERSION} loopback listening on https://127.0.0.1:${port}`);
        try {
          fs.writeFileSync(path.join(secretBaseDir, 'active-port.json'), JSON.stringify({ port, instanceId: INSTANCE_ID }), 'utf8');
        } catch (e) {
          console.error('❌ Failed to write active-port.json:', e);
        }
      });

      server.once('error', (err) => {
        if (err.code === 'EADDRINUSE') {
          console.warn(`⚠️ Port ${port} busy, trying ${port + 1}...`);
          listenOnPort(port + 1);
        } else {
          console.error('❌ Agent server error:', err);
          process.exit(1);
        }
      });
    }

    listenOnPort(DEFAULT_PORT);
  } else {
    console.log('☁️  No local dev TLS certs found; running in Cloud Gateway companion mode.');
  }

  // Start outbound Machine Gateway client if paired
  const gatewayClient = new GatewayClient({
    gatewayUrl: MACHINE_GATEWAY_URL,
    agentVersion: AGENT_VERSION,
    getTelemetry: async () => {
      const stats = getMachineStats();
      const ports = await discoverListeningPorts().catch(() => []);
      return { cpu: stats.cpu, ram: stats.ram, activePortsCount: ports.length };
    },
    handlers: {
      'machine.snapshot': async (p) => buildSnapshot(typeof p.workspace === 'string' ? p.workspace : ''),
      'machine.health': async () => ({
        ok: true,
        version: AGENT_VERSION,
        uptimeSec: Math.floor((Date.now() - STARTED_AT) / 1000),
        ...getMachineStats(),
      }),
      'ports.list': async () => discoverListeningPorts(),
      'processes.stop': async (p) => {
        const res = await stopProcessSafely(p || {});
        if (res.status !== 200) throw new Error(res.body?.message || res.body?.error || 'Stop failed');
        return res.body;
      },
      'workspace.read': async (p) => {
        const wsPath = typeof p.path === 'string' ? p.path : '';
        const subPath = typeof p.subPath === 'string' ? p.subPath : '';
        if (!wsPath || !fs.existsSync(wsPath)) throw new Error('Workspace path not found');
        const auth = resolveAuthorizedWorkspacePath(wsPath);
        if (!auth) {
          throw new Error('Workspace path is not registered on this machine');
        }
        return {
          path: auth.realTarget,
          subPath,
          files: getWorkspaceFiles(auth.realTarget, subPath),
          git: await getGitInfo(auth.realTarget),
          npmScripts: getNpmScripts(auth.realTarget),
        };
      },
      'workspace.open': async (p) => {
        const targetPath = p.path;
        if (!targetPath || !fs.existsSync(targetPath)) throw new Error('Target path does not exist');
        const auth = resolveAuthorizedWorkspacePath(targetPath);
        if (!auth) {
          throw new Error('Workspace path is not registered on this machine');
        }
        const inv = buildSafeEditorInvocation(auth.realTarget, p.app);
        const child = spawn(inv.command, inv.args, { detached: true, stdio: 'ignore', windowsHide: true });
        child.on('error', (err) => console.error('[workspace.open] failed:', err.message));
        child.unref();
        return { success: true };
      },
      'workspace.launchScript': async (p) => {
        const { path: targetPath, script } = p;
        if (!targetPath || !isSafeScriptName(script)) throw new Error('Invalid path or script');
        const auth = resolveAuthorizedWorkspacePath(targetPath);
        if (!auth) {
          throw new Error('Workspace path is not registered on this machine');
        }
        const resolvedWs = auth.realTarget;
        const scripts = getNpmScripts(resolvedWs);
        if (!Object.prototype.hasOwnProperty.call(scripts, script)) {
          throw new Error(`Script "${script}" not found`);
        }
        const inv = buildSafeNpmInvocation(script);
        const child = spawn(inv.command, inv.args, {
          cwd: resolvedWs,
          detached: true,
          stdio: 'ignore',
          windowsHide: true,
        });
        child.on('error', (err) => console.error('[workspace.launchScript] failed:', err.message));
        if (child.pid) {
          managedProcesses.set(child.pid, {
            pid: child.pid,
            script,
            cwd: resolvedWs,
            startedAt: new Date().toISOString(),
          });
          child.on('exit', () => managedProcesses.delete(child.pid));
        }
        child.unref();
        return { success: true, pid: child.pid || null };
      },
      'workspace.register': async (p) => registerWorkspacePath(p?.path),
      'workspace.scan': async (p) => {
        const targetPath = typeof p?.path === 'string' ? p.path : '';
        if (!targetPath) throw new Error('Missing path');
        return scanDirectory(targetPath);
      },
      'workspace.pickFolder': async () => pickWindowsFolderAndScan(),
      'workspace.readTopicFiles': async (p) => readTopicFilesInWorkspaces(p?.topic, p?.path),
      'workspace.writeContext': async (p) => writeWorkspaceContextFiles(p?.path, p?.claudeMd, p?.agentsMd),
      'application.launch': async (p) => launchApplicationOrUrl(p || {}),
    },
  });

  activeGatewayClient = gatewayClient;
  let identity = { machineId: null };
  try {
    identity = loadOrCreateIdentity();
  } catch (err) {
    gatewayClient.lastError = err?.message || 'Failed to unlock paired device identity';
    writeLog('error', 'companion.identity_load_failed', { error: gatewayClient.lastError });
  }
  const cfg = loadCompanionConfig();
  if (cfg.paused) {
    gatewayClient.paused = true;
  } else if (identity.machineId || gatewayClient.lastError) {
    gatewayClient.start();
  }

  let supervisorServer = null;
  const supervisorToken = process.env.WAKEUP_SUPERVISOR_TOKEN;
  if (supervisorToken) {
    const shutdownAll = () => {
      writeLog('info', 'companion.shutdown', { pid: process.pid });
      gatewayClient.stop();
      if (httpsServer) {
        try { httpsServer.close(); } catch {}
      }
      if (supervisorServer) {
        try { supervisorServer.close(); } catch {}
      }
      releaseCompanionLock();
      process.exit(0);
    };
    const supApp = createSupervisorApp(supervisorToken, {
      getGatewayClient: () => gatewayClient,
      onShutdown: shutdownAll,
    });
    supervisorServer = http.createServer(supApp);
    supervisorServer.listen(Number(process.env.WAKEUP_CONTROL_PORT || 0), '127.0.0.1', () => {
      const addr = supervisorServer.address();
      const controlPort = addr && typeof addr === 'object' ? addr.port : 0;
      console.log(JSON.stringify({ event: 'companion_ready', controlPort, pid: process.pid }));
    });
    process.on('SIGTERM', shutdownAll);
    process.on('SIGINT', shutdownAll);
  }

  const CRON_MS = 60 * 60 * 1000;
  async function runCron() {
    try {
      await fetch(`${getAppUrl()}/api/intelligence`, { method: 'POST' });
    } catch {}
  }
  setTimeout(runCron, 45_000);
  setInterval(runCron, CRON_MS);
}

async function runCli() {
  const args = process.argv.slice(2);
  if (args.includes('--install-autostart')) {
    const res = installWindowsAutostart(__filename);
    console.log('✅ Windows autostart registered:', res.command);
    return;
  }
  if (args.includes('--uninstall-autostart')) {
    uninstallWindowsAutostart();
    console.log('✅ Windows autostart removed');
    return;
  }
  if (args.includes('--pair')) {
    await pairWithWakeup(WAKEUP_APP_URL, { openBrowser: !args.includes('--no-browser') });
  }
  startAgentServer();
}

if (require.main === module) {
  runCli().catch((err) => {
    console.error('❌ Companion startup failed:', err.message);
    process.exit(1);
  });
}

module.exports = {
  AGENT_VERSION,
  CANONICAL_APP_URL,
  CANONICAL_GATEWAY_URL,
  isAllowedHost,
  isAllowedOrigin,
  isProtectedProcess,
  isSafeScriptName,
  isHiddenOrSensitiveEntry,
  isBlockedWorkspaceRoot,
  isPathInsideOrEqual,
  isRegisteredWorkspacePath,
  resolveAuthorizedWorkspacePath,
  registerWorkspacePath,
  readTopicFilesInWorkspaces,
  writeWorkspaceContextFiles,
  launchApplicationOrUrl,
  scanDirectory,
  detectFramework,
  classifyPort,
  normalizePorts,
  getWorkspaceFiles,
  buildSafeNpmInvocation,
  buildSafeEditorInvocation,
  stopProcessSafely,
  managedProcesses,
  _setProcessHelpersForTest,
  createAgentApp,
  createSupervisorApp,
};
