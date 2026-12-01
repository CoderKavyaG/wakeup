const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const http = require('node:http');
const WebSocket = require('ws');

const { createGatewayServer } = require('../src/server');

function generateEd25519Pair() {
  return crypto.generateKeyPairSync('ed25519', {
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
}

function httpJson(port, path, { method = 'GET', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { hostname: '127.0.0.1', port, path, method, headers },
      (res) => {
        let data = '';
        res.on('data', (c) => (data += c));
        res.on('end', () => resolve({ status: res.statusCode, body: data ? JSON.parse(data) : null }));
      }
    );
    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

function connectCompanion(port, { deviceId, privateKey, capabilities = ['machine.snapshot', 'ports.list'], onCommand }) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    ws.on('error', reject);
    ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString('utf8'));
      if (msg.type === 'auth.challenge') {
        const signature = crypto.sign(null, Buffer.from(msg.nonce, 'utf8'), privateKey).toString('base64');
        ws.send(
          JSON.stringify({
            type: 'auth.response',
            protocolVersion: 1,
            deviceId,
            signature,
            agentVersion: '2.0.0',
            platform: 'win32',
            hostname: 'test-pc',
            capabilities,
          })
        );
      } else if (msg.type === 'auth.ok') {
        resolve(ws);
      } else if (msg.type === 'auth.error') {
        reject(new Error(msg.error));
      } else if (msg.type === 'command.request' && onCommand) {
        Promise.resolve(onCommand(msg)).then((result) => {
          ws.send(
            JSON.stringify({
              type: 'command.response',
              requestId: msg.requestId,
              deviceId,
              status: 'success',
              result,
              error: null,
            })
          );
        });
      }
    });
  });
}

const SECRET = process.env.GATEWAY_INTERNAL_SECRET || 'dev-gateway-secret-change-in-prod';

async function startTestGateway(devices) {
  const gw = createGatewayServer({
    verifyDevice: async (id) => devices.get(id) || null,
    onDevicePresenceChange: async () => {},
  });
  await new Promise((resolve) => gw.server.listen(0, '127.0.0.1', resolve));
  return { gw, port: gw.server.address().port };
}

test('Gateway /health returns ok without leaking device details', async () => {
  const { gw, port } = await startTestGateway(new Map());
  try {
    const health = await httpJson(port, '/health');
    assert.equal(health.status, 200);
    assert.equal(health.body.ok, true);
    assert.equal(health.body.connectedDevices, 0);
  } finally {
    await gw.close();
  }
});

test('Gateway rejects internal API calls without valid secret', async () => {
  const { gw, port } = await startTestGateway(new Map());
  try {
    const res = await httpJson(port, '/internal/presence?deviceIds=dev-1');
    assert.equal(res.status, 403);
  } finally {
    await gw.close();
  }
});

test('Gateway rejects invalid Ed25519 signature and unknown/revoked devices', async () => {
  const { publicKey } = generateEd25519Pair();
  const wrong = generateEd25519Pair();
  const devices = new Map([
    ['dev-1', { id: 'dev-1', publicKey, revokedAt: null }],
    ['dev-revoked', { id: 'dev-revoked', publicKey, revokedAt: new Date().toISOString() }],
  ]);
  const { gw, port } = await startTestGateway(devices);
  try {
    await assert.rejects(
      connectCompanion(port, { deviceId: 'dev-1', privateKey: wrong.privateKey }),
      /Invalid device signature/
    );
    await assert.rejects(
      connectCompanion(port, { deviceId: 'dev-revoked', privateKey: wrong.privateKey }),
      /revoked/
    );
    await assert.rejects(
      connectCompanion(port, { deviceId: 'dev-missing', privateKey: wrong.privateKey }),
      /not registered/
    );
  } finally {
    await gw.close();
  }
});

test('Gateway routes correlated commands and enforces capability allowlists', async () => {
  const { publicKey, privateKey } = generateEd25519Pair();
  const devices = new Map([['dev-1', { id: 'dev-1', publicKey, revokedAt: null }]]);
  const { gw, port } = await startTestGateway(devices);
  try {
    const ws = await connectCompanion(port, {
      deviceId: 'dev-1',
      privateKey,
      onCommand: (cmd) => ({ action: cmd.action, ports: [3000] }),
    });

    const cmdRes = await httpJson(port, '/internal/command', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-gateway-secret': SECRET },
      body: { deviceId: 'dev-1', action: 'machine.snapshot', payload: {} },
    });
    assert.equal(cmdRes.status, 200);
    assert.deepEqual(cmdRes.body.result, { action: 'machine.snapshot', ports: [3000] });

    const denied = await httpJson(port, '/internal/command', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-gateway-secret': SECRET },
      body: { deviceId: 'dev-1', action: 'processes.stop', payload: { pid: 10 } },
    });
    assert.equal(denied.status, 403);

    const shellRejected = await httpJson(port, '/internal/command', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-gateway-secret': SECRET },
      body: { deviceId: 'dev-1', action: 'terminal.exec', payload: {} },
    });
    assert.equal(shellRejected.status, 400);

    ws.close();
  } finally {
    await gw.close();
  }
});

test('Gateway returns 503 for offline device and kicks revoked devices immediately', async () => {
  const { publicKey, privateKey } = generateEd25519Pair();
  const devices = new Map([['dev-1', { id: 'dev-1', publicKey, revokedAt: null }]]);
  const { gw, port } = await startTestGateway(devices);
  try {
    const offlineCmd = await httpJson(port, '/internal/command', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-gateway-secret': SECRET },
      body: { deviceId: 'dev-1', action: 'machine.snapshot', payload: {} },
    });
    assert.equal(offlineCmd.status, 503);

    const ws = await connectCompanion(port, { deviceId: 'dev-1', privateKey });
    await httpJson(port, '/internal/revoke', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-gateway-secret': SECRET },
      body: { deviceId: 'dev-1' },
    });
    await new Promise((r) => setTimeout(r, 80));

    const presence = await httpJson(port, '/internal/presence?deviceIds=dev-1', {
      headers: { 'x-gateway-secret': SECRET },
    });
    assert.equal(presence.body.presence['dev-1'].online, false);
    ws.close();
  } finally {
    await gw.close();
  }
});

test('Gateway replaces duplicate connection cleanly for same deviceId', async () => {
  const { publicKey, privateKey } = generateEd25519Pair();
  const devices = new Map([['dev-1', { id: 'dev-1', publicKey, revokedAt: null }]]);
  const { gw, port } = await startTestGateway(devices);
  try {
    const ws1 = await connectCompanion(port, { deviceId: 'dev-1', privateKey });
    let ws1Closed = false;
    ws1.on('close', () => {
      ws1Closed = true;
    });

    const ws2 = await connectCompanion(port, { deviceId: 'dev-1', privateKey });
    await new Promise((r) => setTimeout(r, 80));
    assert.equal(ws1Closed, true);

    const presence = await httpJson(port, '/internal/presence?deviceIds=dev-1', {
      headers: { 'x-gateway-secret': SECRET },
    });
    assert.equal(presence.body.presence['dev-1'].online, true);
    ws2.close();
  } finally {
    await gw.close();
  }
});

test('Gateway returns 504 on command timeout when companion does not reply', async () => {
  const { publicKey, privateKey } = generateEd25519Pair();
  const devices = new Map([['dev-1', { id: 'dev-1', publicKey, revokedAt: null }]]);
  const { gw, port } = await startTestGateway(devices);
  try {
    const ws = await connectCompanion(port, { deviceId: 'dev-1', privateKey });
    const res = await httpJson(port, '/internal/command', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-gateway-secret': SECRET },
      body: { deviceId: 'dev-1', action: 'machine.snapshot', payload: {}, timeoutMs: 1000 },
    });
    assert.equal(res.status, 504);
    assert.equal(res.body.code, 'command_timeout');
    ws.close();
  } finally {
    await gw.close();
  }
});

test('Gateway shutdown cleanly rejects in-flight pending commands', async () => {
  const { publicKey, privateKey } = generateEd25519Pair();
  const devices = new Map([['dev-1', { id: 'dev-1', publicKey, revokedAt: null }]]);
  const { gw, port } = await startTestGateway(devices);
  const ws = await connectCompanion(port, { deviceId: 'dev-1', privateKey });
  const pending = gw.manager.sendCommand({
    deviceId: 'dev-1',
    action: 'machine.snapshot',
    payload: {},
    timeoutMs: 5000,
  });
  const assertion = assert.rejects(pending, /Gateway shutting down/);
  await gw.close();
  await assertion;
  ws.close();
});
