const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const {
  AGENT_VERSION,
  isAllowedHost,
  isAllowedOrigin,
  isProtectedProcess,
  isSafeScriptName,
  isRegisteredWorkspacePath,
  classifyPort,
  normalizePorts,
  getWorkspaceFiles,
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
  assert.equal(isAllowedOrigin('https://wakeup.sh'), true);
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

    // 8. Unlisted app in /launch -> 400
    const badApp = await requestLocal(server, '/launch', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-wakeup-agent-secret': secret,
      },
      body: { app: 'powershell -enc evil' },
    });
    assert.equal(badApp.status, 400);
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
