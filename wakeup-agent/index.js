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
  getCompanionDataDir,
  loadOrCreateIdentity,
  clearPairedMachineId,
  initPairingSession,
  pollPairingCompletion,
  pairWithWakeup,
  loadCompanionConfig,
  saveCompanionConfig,
} = require('./identity');
const { GatewayClient } = require('./gateway-client');
const { installWindowsAutostart, uninstallWindowsAutostart } = require('./autostart');
const { writeLog } = require('./logger');

const AGENT_VERSION = '2.0.0';
const DEFAULT_PORT = 3131;
const INSTANCE_ID = crypto.randomUUID();
const STARTED_AT = Date.now();
const IS_COMPANION_MODE = process.env.WAKEUP_COMPANION_MODE === '1';

function getAppUrl() {
  const cfg = loadCompanionConfig();
  return (
    process.env.WAKEUP_APP_URL ||
    cfg.appUrl ||
    process.env.WAKEUP_DEFAULT_APP_URL ||
    (IS_COMPANION_MODE ? 'https://wakeup.app' : 'http://localhost:3000')
  );
}

function getGatewayUrl() {
  const cfg = loadCompanionConfig();
  return (
    process.env.MACHINE_GATEWAY_URL ||
    cfg.gatewayUrl ||
    process.env.WAKEUP_DEFAULT_GATEWAY_URL ||
    (IS_COMPANION_MODE ? 'wss://gateway.wakeup.app' : 'ws://127.0.0.1:8080')
  );
}

const WAKEUP_APP_URL = getAppUrl();
const MACHINE_GATEWAY_URL = getGatewayUrl();

const ALLOWED_ORIGINS = new Set(
  [
    'http://localhost:3000',
    'http://127.0.0.1:3000',
    'https://wakeup.sh',
    'https://www.wakeup.sh',
    ...(process.env.WAKEUP_ALLOWED_ORIGINS ? process.env.WAKEUP_ALLOWED_ORIGINS.split(',').map((s) => s.trim()) : []),
  ].filter(Boolean)
);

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
  return ALLOWED_ORIGINS.has(originHeader.trim());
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

async function stopProcessSafely({ pid, port, expectedProcessName, expectedStartedAt, force = false }) {
  const targetPid = Number(pid);
  if (!Number.isInteger(targetPid) || targetPid <= 0) {
    return { status: 400, body: { error: 'invalid_pid', message: 'A valid positive PID is required.' } };
  }

  // Re-verify live listeners right before termination
  const livePorts = await discoverListeningPorts();
  const matchingListeners = livePorts.filter((p) => p.pid === targetPid);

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

  const liveStartedAt = matchingListeners[0]?.startedAt || null;
  if (expectedStartedAt && liveStartedAt && expectedStartedAt !== liveStartedAt) {
    return {
      status: 409,
      body: {
        error: 'pid_reused',
        message: `PID ${targetPid} start timestamp changed. Refreshed state before acting.`,
      },
    };
  }

  const liveName = matchingListeners[0]?.processName || null;
  if (isProtectedProcess(liveName || expectedProcessName, targetPid)) {
    return {
      status: 403,
      body: { error: 'protected_process', message: 'Cannot terminate a system-critical or Wakeup Agent process.' },
    };
  }

  if (expectedProcessName && liveName) {
    const exp = expectedProcessName.toLowerCase().replace(/\.exe$/i, '');
    const actual = liveName.toLowerCase().replace(/\.exe$/i, '');
    if (exp !== actual) {
      return {
        status: 409,
        body: {
          error: 'pid_reused',
          message: `Expected "${expectedProcessName}" on PID ${targetPid}, but found "${liveName}".`,
        },
      };
    }
  }

  const isWin = os.platform() === 'win32';
  let method = 'graceful';

  if (isWin) {
    await execFileHidden('taskkill', ['/PID', String(targetPid)]);
  } else {
    try {
      process.kill(targetPid, 'SIGTERM');
    } catch {}
  }

  // Wait up to 1500ms for graceful exit
  let alive = await isPidAlive(targetPid);
  for (let i = 0; i < 5 && alive; i++) {
    await new Promise((r) => setTimeout(r, 300));
    alive = await isPidAlive(targetPid);
  }

  if (alive && force) {
    method = 'forced';
    if (isWin) {
      await execFileHidden('taskkill', ['/F', '/T', '/PID', String(targetPid)]);
    } else {
      try {
        process.kill(targetPid, 'SIGKILL');
      } catch {}
    }
    await new Promise((r) => setTimeout(r, 300));
    alive = await isPidAlive(targetPid);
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

async function scanDirectory(targetPath) {
  const resolved = path.resolve(targetPath);
  const stat = fs.statSync(resolved);
  if (!stat.isDirectory()) throw new Error('Path is not a directory');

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
  if (fs.existsSync(pkgPath)) {
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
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
    } catch {}
  }

  if (fs.existsSync(path.join(resolved, 'requirements.txt')) || fs.existsSync(path.join(resolved, 'main.py'))) {
    result.tags.push('Python');
  }
  if (fs.existsSync(path.join(resolved, 'go.mod'))) result.tags.push('Go');
  if (fs.existsSync(path.join(resolved, 'Cargo.toml'))) result.tags.push('Rust');
  if (fs.existsSync(path.join(resolved, 'Dockerfile'))) result.tags.push('Docker');

  if (fs.existsSync(path.join(resolved, '.git'))) {
    const [{ stdout: urlOut }, { stdout: msgOut }] = await Promise.all([
      execFileHidden('git', ['remote', 'get-url', 'origin'], { cwd: resolved }),
      execFileHidden('git', ['log', '-1', '--pretty=%s'], { cwd: resolved }),
    ]);
    if (urlOut.trim()) result.githubUrl = urlOut.trim();
    if (msgOut.trim()) result.lastCommitMessage = msgOut.trim();
  }

  result.tags = [...new Set(result.tags)];
  return result;
}

async function getGitInfo(targetPath) {
  if (!targetPath || !fs.existsSync(targetPath)) {
    return { branch: '', commit: '', uncommitted: 0, error: 'Workspace path does not exist' };
  }
  if (!fs.existsSync(path.join(targetPath, '.git'))) {
    return { branch: '', commit: '', uncommitted: 0, error: null };
  }
  const [{ stdout: branch }, { stdout: commit }, { stdout: statusOut }] = await Promise.all([
    execFileHidden('git', ['branch', '--show-current'], { cwd: targetPath }),
    execFileHidden('git', ['log', '-1', '--pretty=%s'], { cwd: targetPath }),
    execFileHidden('git', ['status', '--porcelain'], { cwd: targetPath }),
  ]);
  const uncommitted = statusOut ? statusOut.split('\n').filter((l) => l.trim()).length : 0;
  return { branch: branch.trim(), commit: commit.trim(), uncommitted, error: null };
}

function getNpmScripts(targetPath) {
  const pkgPath = path.join(targetPath, 'package.json');
  if (!fs.existsSync(pkgPath)) return {};
  try {
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    return pkg.scripts || {};
  } catch {
    return {};
  }
}

const HIDDEN_DIR_NAMES = new Set(['node_modules', '.git', '.next', 'dist', 'out', '.vercel', '__pycache__']);

function isHiddenOrSensitiveEntry(name) {
  const lower = name.toLowerCase();
  if (HIDDEN_DIR_NAMES.has(lower)) return true;
  if (lower.startsWith('.env') || lower === '.agent-secret' || lower.endsWith('.key') || lower.endsWith('.pem')) {
    return true;
  }
  return false;
}

function getWorkspaceFiles(targetPath, subPath = '') {
  const resolvedRoot = path.resolve(targetPath);
  const realRoot = fs.existsSync(resolvedRoot) ? fs.realpathSync(resolvedRoot) : resolvedRoot;
  const resolvedTarget = subPath ? path.resolve(realRoot, subPath) : realRoot;
  const realTarget = fs.existsSync(resolvedTarget) ? fs.realpathSync(resolvedTarget) : resolvedTarget;
  if (realTarget !== realRoot && !realTarget.startsWith(realRoot + path.sep)) {
    throw new Error('Path traversal outside workspace is not permitted');
  }
  const items = fs.readdirSync(realTarget, { withFileTypes: true });
  return items
    .filter((item) => !item.isSymbolicLink() && !isHiddenOrSensitiveEntry(item.name))
    .map((item) => ({ name: item.name, isDirectory: item.isDirectory() }))
    .sort((a, b) => (a.isDirectory === b.isDirectory ? a.name.localeCompare(b.name) : a.isDirectory ? -1 : 1))
    .slice(0, 60);
}

function getWorkspacesFilePath() {
  const dataPath = path.join(getCompanionDataDir(), 'workspaces.json');
  const legacyPath = path.join(__dirname, 'workspaces.json');
  if (!fs.existsSync(dataPath) && fs.existsSync(legacyPath)) {
    try {
      fs.copyFileSync(legacyPath, dataPath);
    } catch {}
  }
  return dataPath;
}

function getRegisteredWorkspacesList() {
  const workspacesPath = getWorkspacesFilePath();
  if (!fs.existsSync(workspacesPath)) return [];
  try {
    const list = JSON.parse(fs.readFileSync(workspacesPath, 'utf8'));
    return Array.isArray(list) ? list.map((p) => path.resolve(p)) : [];
  } catch {
    return [];
  }
}

function isRegisteredWorkspacePath(targetPath) {
  if (!targetPath || typeof targetPath !== 'string') return false;
  const resolved = path.resolve(targetPath);
  const realTarget = fs.existsSync(resolved) ? fs.realpathSync(resolved) : resolved;
  const workspaces = getRegisteredWorkspacesList();
  return workspaces.some((ws) => {
    const realWs = fs.existsSync(ws) ? fs.realpathSync(ws) : ws;
    return realTarget === realWs || realTarget.startsWith(realWs + path.sep);
  });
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
      let files = [];
      let filesError = null;
      try {
        files = getWorkspaceFiles(workspacePath);
      } catch (err) {
        filesError = err.message;
      }
      const git = await getGitInfo(workspacePath);
      const npmScripts = getNpmScripts(workspacePath);
      return {
        path: workspacePath,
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
    try {
      res.json(getWorkspaceFiles(targetPath, subPath));
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.get('/git', async (req, res) => {
    const targetPath = req.query.path;
    if (!targetPath || typeof targetPath !== 'string') {
      return res.status(400).json({ error: 'Missing path' });
    }
    res.json(await getGitInfo(targetPath));
  });

  app.get('/git-status-all', async (req, res) => {
    res.json(await getRegisteredWorkspacesStatus());
  });

  app.get('/npm-scripts', (req, res) => {
    const targetPath = req.query.path;
    if (!targetPath || typeof targetPath !== 'string') {
      return res.status(400).json({ error: 'Missing path' });
    }
    res.json({ scripts: getNpmScripts(targetPath) });
  });

  app.post('/run-npm-script', (req, res) => {
    const { path: targetPath, script } = req.body || {};
    if (!targetPath || !isSafeScriptName(script)) {
      return res.status(400).json({ error: 'Invalid workspace path or script name' });
    }
    const scripts = getNpmScripts(targetPath);
    if (!Object.prototype.hasOwnProperty.call(scripts, script)) {
      return res.status(400).json({ error: `Script "${script}" not found in package.json` });
    }

    const npmCmd = os.platform() === 'win32' ? 'npm.cmd' : 'npm';
    const child = spawn(npmCmd, ['run', script], {
      cwd: path.resolve(targetPath),
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    });
    if (child.pid) {
      managedProcesses.set(child.pid, {
        pid: child.pid,
        script,
        cwd: path.resolve(targetPath),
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
    const safePath = path.resolve(targetPath);
    const isWin = os.platform() === 'win32';
    const file = appToOpen === 'vscode' ? (isWin ? 'code.cmd' : 'code') : isWin ? 'explorer.exe' : 'open';

    const child = spawn(file, [safePath], { detached: true, stdio: 'ignore', windowsHide: true });
    child.on('error', (err) => console.error('[open] failed:', err.message));
    child.unref();
    res.json({ success: true });
  });

  app.post('/launch', (req, res) => {
    const { app: appName, browser, url } = req.body || {};
    const isWin = os.platform() === 'win32';

    if (url) {
      try {
        const parsed = new URL(url);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
          return res.status(400).json({ error: 'Only HTTP and HTTPS URLs are permitted' });
        }
      } catch {
        return res.status(400).json({ error: 'Invalid URL format' });
      }
      const safeUrl = String(url);
      if (isWin) {
        const target = browser === 'chrome' ? 'chrome' : browser === 'edge' ? 'msedge' : safeUrl;
        const args = browser === 'chrome' || browser === 'edge' ? ['/c', 'start', '', target, safeUrl] : ['/c', 'start', '', safeUrl];
        spawn('cmd.exe', args, { detached: true, stdio: 'ignore', windowsHide: true }).unref();
      } else {
        spawn('open', [safeUrl], { detached: true, stdio: 'ignore' }).unref();
      }
      return res.json({ success: true });
    }

    if (typeof appName !== 'string' || !appName.trim()) {
      return res.status(400).json({ error: 'Missing app name' });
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
      return res.status(400).json({ error: `Application "${appName}" is not in the launcher allowlist` });
    }
    spawn(mapped[0], mapped[1], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
    res.json({ success: true });
  });

  app.post('/register-workspace', (req, res) => {
    const targetPath = req.body?.path;
    if (!targetPath || typeof targetPath !== 'string' || !fs.existsSync(targetPath)) {
      return res.status(400).json({ error: 'Invalid workspace path' });
    }
    const resolved = path.resolve(targetPath);
    const workspacesPath = getWorkspacesFilePath();
    let workspaces = [];
    if (fs.existsSync(workspacesPath)) {
      try {
        workspaces = JSON.parse(fs.readFileSync(workspacesPath, 'utf8'));
      } catch {}
    }
    if (!Array.isArray(workspaces)) workspaces = [];
    if (!workspaces.includes(resolved)) {
      workspaces.push(resolved);
      fs.writeFileSync(workspacesPath, JSON.stringify(workspaces, null, 2));
    }
    res.json({ success: true });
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
    const { error, stdout } = await execFileHidden('powershell.exe', psArgs, {
      timeout: 60_000,
    });
    if (error) return res.status(500).json({ error: error.message });
    const pickedPath = stdout.trim();
    if (!pickedPath) return res.status(400).json({ error: 'No folder selected' });
    try {
      res.json(await scanDirectory(pickedPath));
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.get('/read-files', (req, res) => {
    const topic = req.query.topic;
    const targetPath = typeof req.query.path === 'string' ? req.query.path : process.cwd();
    if (!topic || typeof topic !== 'string') return res.status(400).json({ error: 'Missing topic' });

    try {
      const resolvedRoot = path.resolve(targetPath);
      const filesFound = [];
      const maxFiles = 3;
      const maxLines = 200;

      function traverse(dir) {
        if (filesFound.length >= maxFiles) return;
        let items = [];
        try {
          items = fs.readdirSync(dir, { withFileTypes: true });
        } catch {
          return;
        }
        for (const item of items) {
          if (filesFound.length >= maxFiles) break;
          if (item.isSymbolicLink()) continue; // skip symlinks for safety
          const fullPath = path.join(dir, item.name);
          const lower = item.name.toLowerCase();
          if (item.isDirectory()) {
            if (['node_modules', '.next', 'dist', '.git', 'out', '.vercel'].includes(lower)) continue;
            traverse(fullPath);
          } else if (item.isFile()) {
            // Never read secret/env/binary files
            if (
              lower.startsWith('.env') ||
              lower === '.agent-secret' ||
              lower.endsWith('.key') ||
              lower.endsWith('.pem') ||
              lower === 'package-lock.json' ||
              lower.endsWith('.png') ||
              lower.endsWith('.jpg') ||
              lower.endsWith('.pdf')
            ) {
              continue;
            }
            try {
              const content = fs.readFileSync(fullPath, 'utf8');
              if (lower.includes(topic.toLowerCase()) || content.toLowerCase().includes(topic.toLowerCase())) {
                const lines = content.split('\n');
                filesFound.push({
                  path: path.relative(resolvedRoot, fullPath),
                  content: lines.slice(0, maxLines).join('\n'),
                  truncated: lines.length > maxLines,
                });
              }
            } catch {}
          }
        }
      }

      traverse(resolvedRoot);
      res.json({ files: filesFound });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/generate-context', async (req, res) => {
    const targetPath = req.body?.path;
    if (!targetPath || typeof targetPath !== 'string') {
      return res.status(400).json({ error: 'Missing path' });
    }
    try {
      const scanned = await scanDirectory(targetPath);
      const rootFiles = getWorkspaceFiles(targetPath);
      const response = await fetch(`${WAKEUP_APP_URL}/api/projects/generate-context`, {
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
      fs.writeFileSync(path.join(path.resolve(targetPath), 'CLAUDE.md'), claudeMd, 'utf8');
      fs.writeFileSync(path.join(path.resolve(targetPath), 'AGENTS.md'), agentsMd, 'utf8');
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

    const rawCwd = params.get('cwd') || os.homedir();
    let cwd = os.homedir();
    try {
      if (fs.existsSync(rawCwd) && fs.statSync(rawCwd).isDirectory()) {
        cwd = path.resolve(rawCwd);
      }
    } catch {}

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
        if (!isRegisteredWorkspacePath(wsPath)) {
          throw new Error('Workspace path is not registered on this machine');
        }
        return {
          path: wsPath,
          subPath,
          files: getWorkspaceFiles(wsPath, subPath),
          git: await getGitInfo(wsPath),
          npmScripts: getNpmScripts(wsPath),
        };
      },
      'workspace.open': async (p) => {
        const targetPath = p.path;
        if (!targetPath || !fs.existsSync(targetPath)) throw new Error('Target path does not exist');
        if (!isRegisteredWorkspacePath(targetPath)) {
          throw new Error('Workspace path is not registered on this machine');
        }
        const isWin = os.platform() === 'win32';
        const file = p.app === 'vscode' ? (isWin ? 'code.cmd' : 'code') : isWin ? 'explorer.exe' : 'open';
        spawn(file, [path.resolve(targetPath)], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
        return { success: true };
      },
      'workspace.launchScript': async (p) => {
        const { path: targetPath, script } = p;
        if (!targetPath || !isSafeScriptName(script)) throw new Error('Invalid path or script');
        if (!isRegisteredWorkspacePath(targetPath)) {
          throw new Error('Workspace path is not registered on this machine');
        }
        const scripts = getNpmScripts(targetPath);
        if (!Object.prototype.hasOwnProperty.call(scripts, script)) {
          throw new Error(`Script "${script}" not found`);
        }
        const npmCmd = os.platform() === 'win32' ? 'npm.cmd' : 'npm';
        const child = spawn(npmCmd, ['run', script], {
          cwd: path.resolve(targetPath),
          detached: true,
          stdio: 'ignore',
          windowsHide: true,
        });
        if (child.pid) {
          managedProcesses.set(child.pid, {
            pid: child.pid,
            script,
            cwd: path.resolve(targetPath),
            startedAt: new Date().toISOString(),
          });
          child.on('exit', () => managedProcesses.delete(child.pid));
        }
        child.unref();
        return { success: true, pid: child.pid || null };
      },
      'application.launch': async (p) => {
        const isWin = os.platform() === 'win32';
        const allowed = new Map([
          ['VS Code', isWin ? ['cmd.exe', ['/c', 'start', '', 'code']] : ['open', ['-a', 'Visual Studio Code']]],
          ['Terminal', isWin ? ['cmd.exe', ['/c', 'start', 'cmd.exe']] : ['open', ['-a', 'Terminal']]],
          ['Chrome', isWin ? ['cmd.exe', ['/c', 'start', '', 'chrome']] : ['open', ['-a', 'Google Chrome']]],
          ['Docker Desktop', isWin ? ['cmd.exe', ['/c', 'start', '', 'Docker Desktop']] : ['open', ['-a', 'Docker']]],
        ]);
        const mapped = allowed.get(p.app);
        if (!mapped) throw new Error(`App "${p.app}" not in allowlist`);
        spawn(mapped[0], mapped[1], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
        return { success: true };
      },
    },
  });

  activeGatewayClient = gatewayClient;
  const identity = loadOrCreateIdentity();
  const cfg = loadCompanionConfig();
  if (cfg.paused) {
    gatewayClient.paused = true;
  } else if (identity.machineId) {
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
  isAllowedHost,
  isAllowedOrigin,
  isProtectedProcess,
  isSafeScriptName,
  isRegisteredWorkspacePath,
  detectFramework,
  classifyPort,
  normalizePorts,
  getWorkspaceFiles,
  createAgentApp,
  createSupervisorApp,
};
