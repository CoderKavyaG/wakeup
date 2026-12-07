const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const {
  AGENT_VERSION,
  CANONICAL_APP_URL,
  CANONICAL_GATEWAY_URL,
  isAllowedHost,
  isAllowedOrigin,
  isProtectedProcess,
  isSafeScriptName,
  isHiddenOrSensitiveEntry,
  isBlockedWorkspaceRoot,
  isRegisteredWorkspacePath,
  registerWorkspacePath,
  readTopicFilesInWorkspaces,
  writeWorkspaceContextFiles,
  launchApplicationOrUrl,
  scanDirectory,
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
} = require('./index.js');
const { GatewayClient } = require('./gateway-client');

test('Host validation blocks DNS rebinding hosts', () => {
  assert.equal(isAllowedHost('127.0.0.1:3131'), true);
  assert.equal(isAllowedHost('localhost:3131'), true);
  assert.equal(isAllowedHost('local.wakeup.com:3131'), true);
  assert.equal(isAllowedHost('evil.com:3131'), false);
  assert.equal(isAllowedHost('192.168.1.50:3131'), false);
  assert.equal(isAllowedHost(''), false);
});

test('Origin validation blocks untrusted browser origins', () => {
  assert.equal(isAllowedOrigin('http://localhost:3000'), true);
  assert.equal(isAllowedOrigin('https://wakeup.kavi.live'), true);
  assert.equal(isAllowedOrigin(undefined), true);
  assert.equal(isAllowedOrigin('https://evil-site.example'), false);
});

test('Protected process checks guard system and agent PIDs', () => {
  assert.equal(isProtectedProcess('svchost.exe', 1234), true);
  assert.equal(isProtectedProcess('lsass', 500), true);
  assert.equal(isProtectedProcess('node.exe', process.pid), true);
  assert.equal(isProtectedProcess('node.exe', 4), true);
  assert.equal(isProtectedProcess('node.exe', 99999), false);
});

test('Script name validation blocks shell injection', () => {
  assert.equal(isSafeScriptName('dev'), true);
  assert.equal(isSafeScriptName('build:prod'), true);
  assert.equal(isSafeScriptName('dev && calc.exe'), false);
  assert.equal(isSafeScriptName('start; rm -rf /'), false);
  assert.equal(isSafeScriptName(''), false);
});

test('Port normalization deduplicates, classifies, and sets browserOpenable', () => {
  const ports = normalizePorts([
    { port: 3000, pid: 100, processName: 'node.exe', commandLine: 'node next dev', bindAddress: '0.0.0.0' },
    { port: 3000, pid: 100, processName: 'node.exe', commandLine: 'node next dev', bindAddress: '0.0.0.0' },
    { port: 5432, pid: 200, processName: 'postgres.exe', bindAddress: '127.0.0.1' },
    { port: 22, pid: 201, processName: 'sshd.exe', bindAddress: '0.0.0.0' },
    { port: -1, pid: 300 },
    { port: 99999, pid: 301 },
  ]);

  assert.equal(ports.length, 3);
  assert.equal(ports[0].port, 22);
  assert.equal(ports[0].category, 'system');
  assert.equal(ports[0].browserOpenable, false);

  assert.equal(ports[1].port, 3000);
  assert.equal(ports[1].framework, 'Next.js');
  assert.equal(ports[1].category, 'development');
  assert.equal(ports[1].browserOpenable, true);

  assert.equal(ports[2].port, 5432);
  assert.equal(ports[2].framework, 'PostgreSQL');
  assert.equal(ports[2].category, 'databases');
  assert.equal(ports[2].browserOpenable, false);
});

test('Workspace file listing excludes sensitive files and blocks path traversal', () => {
  const files = getWorkspaceFiles(__dirname);
  const names = files.map((f) => f.name);
  assert.equal(names.includes('.agent-secret'), false);
  assert.equal(names.includes('index.js'), true);

  assert.throws(() => getWorkspaceFiles(__dirname, '../../etc'), /traversal/i);
});

test('isRegisteredWorkspacePath blocks unregistered OS directories', () => {
  assert.equal(isRegisteredWorkspacePath('C:\\Windows\\System32'), false);
  assert.equal(isRegisteredWorkspacePath('/etc/passwd'), false);
  assert.equal(isRegisteredWorkspacePath(''), false);
});

test('GatewayClient enforces command idempotency and rejects expired commands', async () => {
  let execCount = 0;
  const sent = [];
  const client = new GatewayClient({
    gatewayUrl: 'ws://127.0.0.1:8080',
    agentVersion: AGENT_VERSION,
    handlers: {
      'processes.stop': async () => {
        execCount += 1;
        return { stopped: true };
      },
    },
  });

  client.ws = {
    readyState: 1,
    send: (msg) => sent.push(JSON.parse(msg)),
  };

  // 1. Expired command must not execute handler
  await client.handleCommand('dev-1', {
    requestId: 'req-expired',
    action: 'processes.stop',
    payload: { pid: 123 },
    expiresAt: Date.now() - 1000,
  });
  assert.equal(execCount, 0);
  assert.equal(sent[0].error.code, 'expired');

  // 2. Duplicate requestId executes handler at most once
  const cmd = {
    requestId: 'req-dup-1',
    action: 'processes.stop',
    payload: { pid: 123 },
    expiresAt: Date.now() + 10000,
  };
  await client.handleCommand('dev-1', cmd);
  await client.handleCommand('dev-1', cmd);
  assert.equal(execCount, 1);
  assert.equal(sent.length, 3);
  assert.equal(sent[1].status, 'success');
  assert.equal(sent[2].status, 'success');
});

function requestLocal(server, path, { method = 'GET', headers = {}, body } = {}) {
  const addr = server.address();
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: addr.port,
        path,
        method,
        headers: {
          Host: `127.0.0.1:${addr.port}`,
          ...headers,
        },
      },
      (res) => {
        let data = '';
        res.on('data', (c) => (data += c));
        res.on('end', () => {
          resolve({ status: res.statusCode, body: data ? JSON.parse(data) : null });
        });
      }
    );
    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

test('HTTP security boundary & auth enforcement', async () => {
  const secret = 'test-secret-0123456789abcdef0123456789abcdef';
  const app = createAgentApp(secret);
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

  try {
    // 1. /health succeeds without secret
    const health = await requestLocal(server, '/health');
    assert.equal(health.status, 200);
    assert.equal(health.body.ok, true);
    assert.equal(health.body.version, AGENT_VERSION);

    // 2. /snapshot without secret -> 403
    const unauth = await requestLocal(server, '/snapshot');
    assert.equal(unauth.status, 403);

    // 3. /snapshot with wrong secret -> 403
    const wrongSecret = await requestLocal(server, '/snapshot', {
      headers: { 'x-wakeup-agent-secret': 'wrong' },
    });
    assert.equal(wrongSecret.status, 403);

    // 4. Invalid Host header -> 403
    const badHost = await requestLocal(server, '/health', {
      headers: { Host: 'evil.com:3131' },
    });
    assert.equal(badHost.status, 403);

    // 5. Invalid Origin header -> 403
    const badOrigin = await requestLocal(server, '/health', {
      headers: { Origin: 'https://evil.com' },
    });
    assert.equal(badOrigin.status, 403);

    // 6. Protected process stop -> 403
    const protectedStop = await requestLocal(server, '/processes/stop', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-wakeup-agent-secret': secret,
      },
      body: { pid: process.pid, expectedProcessName: 'node.exe' },
    });
    assert.equal(protectedStop.status, 403);

    // 7. Command injection in /run-npm-script -> 400
    const badScript = await requestLocal(server, '/run-npm-script', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-wakeup-agent-secret': secret,
      },
      body: { path: process.cwd(), script: 'dev && calc.exe' },
    });
    assert.equal(badScript.status, 400);

    // 8. Unlisted app & unsafe URL injection in /launch -> 400
    const badApp = await requestLocal(server, '/launch', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-wakeup-agent-secret': secret,
      },
      body: { app: 'powershell -enc evil' },
    });
    assert.equal(badApp.status, 400);

    const badUrlCreds = await requestLocal(server, '/launch', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-wakeup-agent-secret': secret,
      },
      body: { url: 'https://user:pass@example.com' },
    });
    assert.equal(badUrlCreds.status, 400);

    const badUrlInject = await requestLocal(server, '/launch', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-wakeup-agent-secret': secret,
      },
      body: { url: 'https://example.com/?a=1&calc' },
    });
    assert.equal(badUrlInject.status, 400);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('Supervisor control server enforces token auth and supports pause/resume/status', async () => {
  const supToken = 'supervisor-token-123456';
  let pausedState = false;
  const mockGatewayClient = {
    paused: false,
    gatewayUrl: 'ws://127.0.0.1:8080',
    pause() {
      this.paused = true;
      pausedState = true;
    },
    resume() {
      this.paused = false;
      pausedState = false;
    },
    stop() {},
    start() {},
    getStatus() {
      return {
        state: this.paused ? 'paused' : 'connected',
        paired: true,
        machineId: 'mach_test_1',
        machineName: 'TEST-PC',
        gatewayUrl: this.gatewayUrl,
        paused: this.paused,
        attempts: 0,
        connectedAt: 1234567890,
        lastError: null,
      };
    },
  };

  const app = createSupervisorApp(supToken, {
    getGatewayClient: () => mockGatewayClient,
  });
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

  try {
    const unauth = await requestLocal(server, '/companion/status');
    assert.equal(unauth.status, 401);

    const status = await requestLocal(server, '/companion/status', {
      headers: { 'x-supervisor-token': supToken },
    });
    assert.equal(status.status, 200);
    assert.equal(status.body.state, 'connected');
    assert.equal(status.body.machineId, 'mach_test_1');

    const pauseRes = await requestLocal(server, '/companion/pause', {
      method: 'POST',
      headers: { 'x-supervisor-token': supToken },
    });
    assert.equal(pauseRes.status, 200);
    assert.equal(pausedState, true);

    const pausedStatus = await requestLocal(server, '/companion/status', {
      headers: { 'x-supervisor-token': supToken },
    });
    assert.equal(pausedStatus.body.state, 'paused');

    const resumeRes = await requestLocal(server, '/companion/resume', {
      method: 'POST',
      headers: { 'x-supervisor-token': supToken },
    });
    assert.equal(resumeRes.status, 200);
    assert.equal(pausedState, false);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('getWorkspaceFiles blocks prefix-bypass traversal and normalizePorts redacts commandLine', () => {
  const fs = require('fs');
  const os = require('os');
  const path = require('path');
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'wk-prefix-'));
  const wsDir = path.join(tmpRoot, 'app');
  const siblingDir = path.join(tmpRoot, 'app-secrets');
  fs.mkdirSync(wsDir);
  fs.mkdirSync(siblingDir);
  fs.writeFileSync(path.join(siblingDir, 'secret.txt'), 'TOP_SECRET');

  try {
    assert.throws(() => getWorkspaceFiles(wsDir, '../app-secrets'), /Path traversal/);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }

  const normalized = normalizePorts([
    {
      port: 3000,
      pid: 999999,
      processName: 'node.exe',
      commandLine: 'node server.js --api-key=supersecret',
      bindAddress: '127.0.0.1',
    },
  ]);
  assert.equal(normalized.length, 1);
  assert.equal(normalized[0].commandLine, null);
});

test('GatewayClient safely ignores sendFrame on non-OPEN socket and resets backoff after long sleep', () => {
  const client = new GatewayClient({
    gatewayUrl: 'ws://127.0.0.1:8080',
    agentVersion: '2.0.0',
    handlers: {},
  });

  // Non-OPEN socket (readyState 0 = CONNECTING) must not throw
  const connectingSocket = {
    readyState: 0,
    send() {
      throw new Error('Should not be called');
    },
  };
  assert.equal(client.sendFrame(connectingSocket, { type: 'test' }), false);

  // Backoff resets after > 120s gap
  client.attempts = 6;
  client.lastAttemptAt = Date.now() - 180_000;
  client.stopped = false;
  client.connect = () => {}; // stub so timer doesn't open real socket
  client.scheduleReconnect();
  client.clearTimers();
  assert.equal(client.attempts, 1);
});

test('Structured logger redacts secrets and writes bounded JSONL entries', () => {
  const fs = require('fs');
  const os = require('os');
  const path = require('path');
  const { writeLog } = require('./logger');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wk-log-'));
  const logFile = path.join(tmpDir, 'companion.log');
  try {
    const entry = writeLog(
      'info',
      'test.event',
      {
        machineId: 'mach_1',
        privateKey: 'SECRET_PEM',
        pollSecret: 'POLL_123',
        supervisorToken: 'TOK_456',
        commandLine: 'node --token=abc',
      },
      logFile
    );
    assert.equal(entry.machineId, 'mach_1');
    assert.equal(entry.privateKey, '[REDACTED]');
    assert.equal(entry.pollSecret, '[REDACTED]');
    assert.equal(entry.supervisorToken, '[REDACTED]');
    assert.equal(entry.commandLine, '[REDACTED]');
    const content = fs.readFileSync(logFile, 'utf8');
    assert.equal(content.includes('SECRET_PEM'), false);
    assert.equal(content.includes('POLL_123'), false);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('v2 workspace.register, workspace.scan, readTopicFiles, writeContext enforce boundaries and secret exclusion', async () => {
  const fs = require('fs');
  const os = require('os');
  const path = require('path');
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'wk-v2cap-'));
  const prevLocalAppData = process.env.LOCALAPPDATA;
  process.env.LOCALAPPDATA = tmpRoot;

  const projectDir = path.join(tmpRoot, 'my-proj');
  const outsideDir = path.join(tmpRoot, 'outside-proj');
  fs.mkdirSync(projectDir);
  fs.mkdirSync(outsideDir);
  fs.writeFileSync(
    path.join(projectDir, 'package.json'),
    JSON.stringify({ name: 'my-proj', description: 'Demo', dependencies: { next: '16.0.0', react: '19.0.0' } })
  );
  fs.writeFileSync(path.join(projectDir, '.env.local'), 'SECRET_KEY=top_secret_value\n');
  fs.writeFileSync(path.join(projectDir, 'FocusWidget.tsx'), 'export function FocusWidget() { return null; }\n');
  fs.writeFileSync(path.join(projectDir, 'huge.ts'), 'x'.repeat(600 * 1024));
  fs.writeFileSync(path.join(outsideDir, 'FocusWidget.tsx'), 'outside secret');

  try {
    // Rejects system/root and non-existent paths
    assert.throws(() => registerWorkspacePath(path.parse(tmpRoot).root), /System or root/);
    assert.throws(() => registerWorkspacePath(path.join(tmpRoot, 'does-not-exist')), /does not exist/);

    // Registers idempotently
    const reg1 = registerWorkspacePath(projectDir);
    const reg2 = registerWorkspacePath(projectDir);
    assert.equal(reg1.success, true);
    assert.equal(reg2.success, true);

    // Scans project metadata
    const scanned = await scanDirectory(projectDir);
    assert.equal(scanned.name, 'my-proj');
    assert.equal(scanned.description, 'Demo');
    assert.ok(scanned.tags.includes('Next.js'));
    assert.ok(Array.isArray(scanned.rootFiles));

    // Topic file reading enforces registered boundary, excludes .env* and >512KB files
    assert.throws(() => readTopicFilesInWorkspaces('FocusWidget', outsideDir), /not registered/);
    const envRead = readTopicFilesInWorkspaces('SECRET_KEY', projectDir);
    assert.equal(envRead.files.length, 0);
    const hugeRead = readTopicFilesInWorkspaces('xxxxx', projectDir);
    assert.equal(hugeRead.files.length, 0);
    const validRead = readTopicFilesInWorkspaces('FocusWidget', projectDir);
    assert.equal(validRead.files.length, 1);
    assert.equal(validRead.files[0].path, 'FocusWidget.tsx');

    // writeContext enforces registered boundary and writes CLAUDE.md + AGENTS.md
    assert.throws(() => writeWorkspaceContextFiles(outsideDir, '# A', '# B'), /not registered/);
    const ctxRes = writeWorkspaceContextFiles(projectDir, '# CLAUDE', '# AGENTS');
    assert.equal(ctxRes.success, true);
    assert.equal(fs.readFileSync(path.join(projectDir, 'CLAUDE.md'), 'utf8'), '# CLAUDE');
    assert.equal(fs.readFileSync(path.join(projectDir, 'AGENTS.md'), 'utf8'), '# AGENTS');
  } finally {
    process.env.LOCALAPPDATA = prevLocalAppData;
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('v2 application.launch enforces strict URL, credentials, injection, and allowlist validation', () => {
  assert.throws(() => launchApplicationOrUrl({ url: 'file:///etc/passwd' }), /Only HTTP and HTTPS/);
  assert.throws(() => launchApplicationOrUrl({ url: 'javascript:alert(1)' }), /Only HTTP and HTTPS/);
  assert.throws(() => launchApplicationOrUrl({ url: 'https://user:pass@example.com' }), /embedded credentials/);
  assert.throws(() => launchApplicationOrUrl({ url: 'https://example.com/?a=1&calc' }), /unsafe characters/);
  assert.throws(() => launchApplicationOrUrl({ url: 'not-a-url' }), /Invalid URL/);
  assert.throws(() => launchApplicationOrUrl({ app: 'powershell.exe' }), /not in the launcher allowlist/);
  assert.throws(() => launchApplicationOrUrl({}), /Missing app name/);
});

test('v2 writeWorkspaceContextFiles rejects symlink targets and oversized payloads', () => {
  const fs = require('fs');
  const os = require('os');
  const path = require('path');
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'wk-ctxsec-'));
  const prevLocalAppData = process.env.LOCALAPPDATA;
  process.env.LOCALAPPDATA = tmpRoot;
  const wsDir = path.join(tmpRoot, 'ws');
  const outsideFile = path.join(tmpRoot, 'outside.txt');
  fs.mkdirSync(wsDir);
  fs.writeFileSync(outsideFile, 'ORIGINAL');

  try {
    registerWorkspacePath(wsDir);
    assert.throws(
      () => writeWorkspaceContextFiles(wsDir, 'x'.repeat(120 * 1024), '# AGENTS'),
      /Invalid CLAUDE\.md/
    );
    try {
      fs.symlinkSync(outsideFile, path.join(wsDir, 'CLAUDE.md'));
      assert.throws(
        () => writeWorkspaceContextFiles(wsDir, '# OVERWRITE', '# AGENTS'),
        /symbolic link/
      );
      assert.equal(fs.readFileSync(outsideFile, 'utf8'), 'ORIGINAL');
    } catch (e) {
      // Symlink creation on Windows may require Developer Mode / SeCreateSymbolicLinkPrivilege
      if (e && e.code !== 'EPERM') throw e;
    }
  } finally {
    process.env.LOCALAPPDATA = prevLocalAppData;
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('loadOrCreateIdentity detects identity.json / privateKey mismatch and regenerates consistent pair', () => {
  const fs = require('fs');
  const os = require('os');
  const path = require('path');
  const crypto = require('crypto');
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'wk-ident-'));
  const prevLocalAppData = process.env.LOCALAPPDATA;
  process.env.LOCALAPPDATA = tmpRoot;
  try {
    const { loadOrCreateIdentity } = require('./identity');
    const first = loadOrCreateIdentity();
    const idPath = path.join(tmpRoot, 'WakeupCompanion', 'identity.json');
    const meta = JSON.parse(fs.readFileSync(idPath, 'utf8'));
    // Corrupt publicKey to simulate out-of-sync identity.json vs device.key.dpapi
    const other = crypto.generateKeyPairSync('ed25519', { publicKeyEncoding: { type: 'spki', format: 'pem' } });
    meta.publicKey = other.publicKey;
    meta.machineId = 'stale_id';
    fs.writeFileSync(idPath, JSON.stringify(meta, null, 2));

    const recovered = loadOrCreateIdentity();
    assert.equal(recovered.machineId, null);
    assert.notEqual(recovered.publicKey.trim(), other.publicKey.trim());
    const derived = crypto.createPublicKey(recovered.privateKey).export({ type: 'spki', format: 'pem' }).toString().trim();
    assert.equal(derived, recovered.publicKey.trim());
  } finally {
    process.env.LOCALAPPDATA = prevLocalAppData;
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('Workspace policy blocks home, credential, and companion directories across v1 & v2 endpoints and excludes sensitive files', async () => {
  const fs = require('fs');
  const os = require('os');
  const path = require('path');
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'wk-wssec-'));
  const prevLocalAppData = process.env.LOCALAPPDATA;
  process.env.LOCALAPPDATA = tmpRoot;

  const projectDir = path.join(tmpRoot, 'legit-app');
  const unregisteredDir = path.join(tmpRoot, 'unregistered-app');
  const sshDir = path.join(tmpRoot, 'fake-user', '.ssh');
  const companionDir = path.join(tmpRoot, 'WakeupCompanion');
  fs.mkdirSync(projectDir, { recursive: true });
  fs.mkdirSync(unregisteredDir, { recursive: true });
  fs.mkdirSync(sshDir, { recursive: true });
  fs.mkdirSync(companionDir, { recursive: true });

  fs.writeFileSync(path.join(projectDir, 'package.json'), JSON.stringify({ name: 'legit-app', scripts: { dev: 'next dev' } }));
  fs.writeFileSync(path.join(projectDir, 'app.ts'), 'export const appFeature = "dashboard";\n');
  fs.writeFileSync(path.join(projectDir, '.npmrc'), '//registry.npmjs.org/:_authToken=SECRET_NPM_TOKEN\n');
  fs.writeFileSync(path.join(projectDir, 'secrets.yaml'), 'api_secret: TOP_SECRET_YAML_VALUE\n');
  fs.writeFileSync(path.join(projectDir, 'id_ed25519'), '-----BEGIN OPENSSH PRIVATE KEY-----\nSECRET_SSH_KEY\n');
  fs.writeFileSync(path.join(projectDir, 'creds.p12'), 'PKCS12_SECRET_DATA\n');
  fs.writeFileSync(path.join(projectDir, 'device.key.dpapi'), 'SECRET_DPAPI_BLOB\n');
  fs.writeFileSync(path.join(projectDir, 'terraform.tfstate'), 'SECRET_TFSTATE_TOKEN\n');
  fs.writeFileSync(path.join(projectDir, 'prod.tfvars'), 'SECRET_TFVARS_KEY\n');
  fs.writeFileSync(path.join(projectDir, 'apns.p8'), 'SECRET_APNS_KEY\n');
  fs.writeFileSync(path.join(projectDir, '.bash_history'), 'export SECRET_HIST_TOKEN=1\n');
  fs.mkdirSync(path.join(projectDir, '.git'), { recursive: true });
  fs.writeFileSync(path.join(projectDir, '.git', 'config'), '[core]\n');
  fs.mkdirSync(path.join(projectDir, 'nested', '.aws'), { recursive: true });
  fs.writeFileSync(path.join(projectDir, 'nested', '.aws', 'credentials'), 'SECRET_AWS_NESTED\n');
  fs.writeFileSync(path.join(unregisteredDir, 'package.json'), JSON.stringify({ name: 'unregistered-app' }));

  const secret = 'test-secret-0123456789abcdef0123456789abcdef';
  const server = http.createServer(createAgentApp(secret));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

  try {
    // Blocks home directory, OS tmpdir root, companion data dir, and .ssh credential paths
    assert.throws(() => registerWorkspacePath(os.homedir()), /System or root/);
    assert.throws(() => registerWorkspacePath(os.tmpdir()), /System or root/);
    assert.throws(() => registerWorkspacePath(companionDir), /System or root/);
    assert.throws(() => registerWorkspacePath(sshDir), /System or root/);
    assert.equal(isBlockedWorkspaceRoot(os.homedir()), true);

    // Scanning unregistered directory must fail BEFORE touching git/files
    await assert.rejects(() => scanDirectory(unregisteredDir), /not registered/);

    // v1 endpoints enforce same registration + path policy
    const badReg = await requestLocal(server, '/register-workspace', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-wakeup-agent-secret': secret },
      body: { path: os.homedir() },
    });
    assert.equal(badReg.status, 400);

    const unregScan = await requestLocal(server, '/scan-project', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-wakeup-agent-secret': secret },
      body: { path: unregisteredDir },
    });
    assert.equal(unregScan.status, 400);

    const unregFiles = await requestLocal(server, `/files?path=${encodeURIComponent(unregisteredDir)}`, {
      headers: { 'x-wakeup-agent-secret': secret },
    });
    assert.equal(unregFiles.status, 403);

    const unregRead = await requestLocal(server, `/read-files?topic=unregistered&path=${encodeURIComponent(unregisteredDir)}`, {
      headers: { 'x-wakeup-agent-secret': secret },
    });
    assert.equal(unregRead.status, 400);

    // Poisoned workspaces.json entry containing os.homedir() must still be ignored
    const wsJson = path.join(companionDir, 'workspaces.json');
    fs.writeFileSync(wsJson, JSON.stringify([os.homedir()]));
    assert.equal(isRegisteredWorkspacePath(os.homedir()), false);

    // Legitimate workspace registration & operations succeed
    const okReg = registerWorkspacePath(projectDir);
    assert.equal(okReg.success, true);
    const scanned = await scanDirectory(projectDir);
    assert.equal(scanned.name, 'legit-app');

    // Sensitive files must never leak via topic keyword search or workspace file listing
    assert.equal(readTopicFilesInWorkspaces('SECRET_NPM_TOKEN', projectDir).files.length, 0);
    assert.equal(readTopicFilesInWorkspaces('TOP_SECRET_YAML_VALUE', projectDir).files.length, 0);
    assert.equal(readTopicFilesInWorkspaces('SECRET_SSH_KEY', projectDir).files.length, 0);
    assert.equal(readTopicFilesInWorkspaces('PKCS12_SECRET_DATA', projectDir).files.length, 0);
    assert.equal(readTopicFilesInWorkspaces('SECRET_DPAPI_BLOB', projectDir).files.length, 0);
    assert.equal(readTopicFilesInWorkspaces('SECRET_TFSTATE_TOKEN', projectDir).files.length, 0);
    assert.equal(readTopicFilesInWorkspaces('SECRET_TFVARS_KEY', projectDir).files.length, 0);
    assert.equal(readTopicFilesInWorkspaces('SECRET_APNS_KEY', projectDir).files.length, 0);
    assert.equal(readTopicFilesInWorkspaces('SECRET_HIST_TOKEN', projectDir).files.length, 0);
    assert.equal(readTopicFilesInWorkspaces('SECRET_AWS_NESTED', projectDir).files.length, 0);

    const listing = getWorkspaceFiles(projectDir).map((f) => f.name);
    assert.equal(listing.includes('.npmrc'), false);
    assert.equal(listing.includes('secrets.yaml'), false);
    assert.equal(listing.includes('id_ed25519'), false);
    assert.equal(listing.includes('terraform.tfstate'), false);
    assert.equal(listing.includes('prod.tfvars'), false);
    assert.equal(listing.includes('apns.p8'), false);
    assert.equal(listing.includes('.bash_history'), false);
    assert.equal(listing.includes('app.ts'), true);
    assert.equal(readTopicFilesInWorkspaces('dashboard', projectDir).files[0]?.path, 'app.ts');

    // Direct subpath traversal into hidden/sensitive folders inside a registered workspace must fail
    assert.throws(() => getWorkspaceFiles(projectDir, '.git'), /sensitive|hidden/i);
    assert.throws(() => getWorkspaceFiles(projectDir, 'nested/.aws'), /sensitive|hidden/i);

    // Symlink escape inside workspace must never leak files outside workspace
    try {
      fs.symlinkSync(unregisteredDir, path.join(projectDir, 'linked-outside'));
      assert.equal(getWorkspaceFiles(projectDir).some((f) => f.name === 'linked-outside'), false);
    } catch (e) {
      if (e && e.code !== 'EPERM') throw e;
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
    process.env.LOCALAPPDATA = prevLocalAppData;
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('stopProcessSafely requires confirmation, blocks PID-only/unrelated/reused PIDs, and allows confirmed dev port & managed stops', async () => {
  const killedPids = [];
  const aliveSet = new Set([5555, 6666, 7777, 8888]);
  const liveStarted = '2026-12-04T10:00:00.000Z';

  _setProcessHelpersForTest({
    discoverListeningPorts: async () => [
      {
        port: 3050,
        bindAddress: '127.0.0.1',
        pid: 5555,
        processName: 'node.exe',
        executablePath: 'C:\\Program Files\\nodejs\\node.exe',
        framework: 'Next.js',
        category: 'development',
        startedAt: liveStarted,
        protected: false,
      },
      {
        port: 5432,
        bindAddress: '127.0.0.1',
        pid: 6666,
        processName: 'postgres.exe',
        executablePath: 'C:\\Program Files\\PostgreSQL\\18\\bin\\postgres.exe',
        framework: 'PostgreSQL',
        category: 'databases',
        startedAt: liveStarted,
        protected: false,
      },
      {
        port: 52123,
        bindAddress: '127.0.0.1',
        pid: 7777,
        processName: 'chrome.exe',
        executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
        framework: 'Chrome',
        category: 'other',
        startedAt: liveStarted,
        protected: false,
      },
    ],
    inspectProcessByPid: async (pid) => {
      if (pid === 5555) return { pid: 5555, processName: 'node.exe', startedAt: liveStarted };
      if (pid === 6666) return { pid: 6666, processName: 'postgres.exe', startedAt: liveStarted };
      if (pid === 7777) return { pid: 7777, processName: 'chrome.exe', startedAt: liveStarted };
      if (pid === 8888) return { pid: 8888, processName: 'node.exe', startedAt: liveStarted };
      return null;
    },
    isPidAlive: async (pid) => aliveSet.has(pid),
    terminatePid: async (pid) => {
      killedPids.push(pid);
      aliveSet.delete(pid);
    },
  });

  try {
    // 1. Missing explicit confirmation rejected
    const noConfirm = await stopProcessSafely({
      pid: 5555,
      port: 3050,
      expectedProcessName: 'node.exe',
      expectedStartedAt: liveStarted,
    });
    assert.equal(noConfirm.status, 400);
    assert.equal(noConfirm.body.error, 'confirmation_required');

    // 2. Arbitrary PID-only stop rejected for unmanaged process
    const pidOnly = await stopProcessSafely({
      pid: 5555,
      expectedProcessName: 'node.exe',
      confirmed: true,
    });
    assert.equal(pidOnly.status, 400);
    assert.equal(pidOnly.body.error, 'port_required');

    // 3. Unrelated user app (Chrome) & DB (Postgres) rejected
    const stopDb = await stopProcessSafely({
      pid: 6666,
      port: 5432,
      expectedProcessName: 'postgres.exe',
      expectedStartedAt: liveStarted,
      confirmed: true,
    });
    assert.equal(stopDb.status, 403);
    assert.equal(stopDb.body.error, 'process_not_eligible');

    const stopOther = await stopProcessSafely({
      pid: 7777,
      port: 52123,
      expectedProcessName: 'chrome.exe',
      expectedStartedAt: liveStarted,
      confirmed: true,
    });
    assert.equal(stopOther.status, 403);
    assert.equal(stopOther.body.error, 'process_not_eligible');

    // 4. PID reuse (process name or start timestamp changed) rejected
    const nameMismatch = await stopProcessSafely({
      pid: 5555,
      port: 3050,
      expectedProcessName: 'vite.exe',
      expectedStartedAt: liveStarted,
      confirmed: true,
    });
    assert.equal(nameMismatch.status, 409);
    assert.equal(nameMismatch.body.error, 'pid_reused');

    const timeMismatch = await stopProcessSafely({
      pid: 5555,
      port: 3050,
      expectedProcessName: 'node.exe',
      expectedStartedAt: '2026-12-03T00:00:00.000Z',
      confirmed: true,
    });
    assert.equal(timeMismatch.status, 409);
    assert.equal(timeMismatch.body.error, 'pid_reused');

    // 5. Confirmed dev server stop with matching identity succeeds
    const okDev = await stopProcessSafely({
      pid: 5555,
      port: 3050,
      expectedProcessName: 'node.exe',
      expectedStartedAt: liveStarted,
      confirmed: true,
    });
    assert.equal(okDev.status, 200);
    assert.equal(okDev.body.success, true);

    // 6. Confirmed Wakeup-managed spawned process stop succeeds even without port
    managedProcesses.set(8888, { pid: 8888, script: 'dev', cwd: process.cwd(), startedAt: liveStarted });
    const okManaged = await stopProcessSafely({
      pid: 8888,
      confirmed: true,
    });
    assert.equal(okManaged.status, 200);
    assert.deepEqual(killedPids, [5555, 8888]);
  } finally {
    managedProcesses.clear();
    _setProcessHelpersForTest(null);
  }
});

test('Transient DPAPI decryption failure preserves paired identity and status polling skips DPAPI subprocess', () => {
  const fs = require('fs');
  const os = require('os');
  const path = require('path');
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'wk-dpapi-'));
  const prevLocalAppData = process.env.LOCALAPPDATA;
  process.env.LOCALAPPDATA = tmpRoot;
  const {
    IdentityDecryptionError,
    loadOrCreateIdentity,
    savePairedMachineId,
    clearIdentityCache,
    _setDpapiHandlersForTest,
  } = require('./identity');

  let unprotectCalls = 0;
  let shouldFailUnprotect = false;
  _setDpapiHandlersForTest({
    protect: (text) => Buffer.from(text, 'utf8').toString('base64'),
    unprotect: (b64) => {
      unprotectCalls += 1;
      if (shouldFailUnprotect) {
        throw new Error('DPAPI keystore temporarily unavailable');
      }
      return Buffer.from(b64, 'base64').toString('utf8');
    },
  });

  try {
    const initial = loadOrCreateIdentity();
    savePairedMachineId('mach_preserved_123');
    clearIdentityCache();
    unprotectCalls = 0;

    // 1. Transient DPAPI failure throws IdentityDecryptionError and preserves pairing on disk
    shouldFailUnprotect = true;
    assert.throws(() => loadOrCreateIdentity(), (err) => err instanceof IdentityDecryptionError);

    const idPath = path.join(tmpRoot, 'WakeupCompanion', 'identity.json');
    const savedAfterError = JSON.parse(fs.readFileSync(idPath, 'utf8'));
    assert.equal(savedAfterError.machineId, 'mach_preserved_123');
    assert.equal(savedAfterError.publicKey.trim(), initial.publicKey.trim());

    // 2. Recovery + caching: GatewayClient.getStatus never spawns unprotect, and repeat loads use cache
    shouldFailUnprotect = false;
    const gwClient = new GatewayClient({ gatewayUrl: 'ws://127.0.0.1:8080', agentVersion: AGENT_VERSION, handlers: {} });
    const status = gwClient.getStatus();
    assert.equal(status.paired, true);
    assert.equal(status.machineId, 'mach_preserved_123');
    assert.equal(unprotectCalls, 1);

    const restored = loadOrCreateIdentity();
    const restoredCached = loadOrCreateIdentity();
    assert.equal(restored.machineId, 'mach_preserved_123');
    assert.equal(restoredCached.privateKey, initial.privateKey);
    assert.equal(unprotectCalls, 2); // Only initial failed + 1 successful decrypt; cached thereafter
  } finally {
    _setDpapiHandlersForTest(null);
    process.env.LOCALAPPDATA = prevLocalAppData;
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('Canonical wakeup.kavi.live origins and Node 24 safe Windows launcher helpers work without shell injection', () => {
  const os = require('os');
  assert.equal(CANONICAL_APP_URL, 'https://wakeup.kavi.live');
  assert.equal(CANONICAL_GATEWAY_URL, 'wss://gateway.wakeup.kavi.live');
  assert.equal(isAllowedOrigin('https://wakeup.kavi.live'), true);
  assert.equal(isAllowedOrigin('https://wakeup.app'), false);

  const npmInv = buildSafeNpmInvocation('dev');
  if (os.platform() === 'win32') {
    assert.match(npmInv.command, /cmd\.exe$/i);
    assert.deepEqual(npmInv.args, ['/d', '/s', '/c', 'npm.cmd', 'run', 'dev']);
    const explorerInv = buildSafeEditorInvocation('C:\\Projects\\My App', 'explorer');
    assert.equal(explorerInv.command, 'explorer.exe');
    const vsInv = buildSafeEditorInvocation('C:\\Projects\\My App', 'vscode');
    assert.equal(vsInv.args.includes('C:\\Projects\\My App'), true);
  }
});
