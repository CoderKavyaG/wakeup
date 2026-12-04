const http = require('http');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');
const { MAX_MESSAGE_BYTES, validateCommandRequest } = require('./protocol');
const { GatewayConnectionManager } = require('./connection-manager');

const PORT = Number(process.env.PORT || 8080);
const WAKEUP_API_URL = process.env.WAKEUP_API_URL || 'http://localhost:3000';
const DEV_FALLBACK_SECRET = 'dev-gateway-secret-change-in-prod';
const GATEWAY_INTERNAL_SECRET =
  process.env.GATEWAY_INTERNAL_SECRET ||
  (process.env.NODE_ENV === 'production' ? '' : DEV_FALLBACK_SECRET);
const STARTED_AT = Date.now();

function verifyInternalAuth(req) {
  if (!GATEWAY_INTERNAL_SECRET) return false;
  const provided = req.headers['x-gateway-secret'];
  if (typeof provided !== 'string' || provided.length !== GATEWAY_INTERNAL_SECRET.length) {
    return false;
  }
  return crypto.timingSafeEqual(Buffer.from(provided), Buffer.from(GATEWAY_INTERNAL_SECRET));
}

async function fetchDeviceFromRegistry(deviceId) {
  const res = await fetch(
    `${WAKEUP_API_URL}/api/machines/internal/verify?deviceId=${encodeURIComponent(deviceId)}`,
    {
      headers: { 'x-gateway-secret': GATEWAY_INTERNAL_SECRET },
    }
  );
  if (!res.ok) return null;
  return res.json();
}

async function reportPresenceToRegistry(deviceId, state, meta = {}) {
  try {
    await fetch(`${WAKEUP_API_URL}/api/machines/internal/presence`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-gateway-secret': GATEWAY_INTERNAL_SECRET,
      },
      body: JSON.stringify({ deviceId, state, ...meta }),
    });
  } catch {}
}

function createGatewayServer({ verifyDevice = fetchDeviceFromRegistry, onDevicePresenceChange = reportPresenceToRegistry } = {}) {
  const manager = new GatewayConnectionManager({ verifyDevice, onDevicePresenceChange });

  const server = http.createServer(async (req, res) => {
    let url;
    try {
      url = new URL(req.url || "/", 'http://localhost');
    } catch {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'invalid_url' }));
      return;
    }

    if (req.method === 'GET' && (url.pathname === '/health' || url.pathname === '/ready')) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          ok: true,
          service: 'wakeup-machine-gateway',
          version: '2.0.0',
          uptimeSec: Math.floor((Date.now() - STARTED_AT) / 1000),
          connectedDevices: manager.sessions.size,
        })
      );
      return;
    }

    // All /internal/* endpoints require GATEWAY_INTERNAL_SECRET
    if (!url.pathname.startsWith('/internal/')) {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'not_found' }));
      return;
    }

    if (!verifyInternalAuth(req)) {
      res.writeHead(403, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'forbidden' }));
      return;
    }

    if (req.method === 'GET' && url.pathname === '/internal/presence') {
      const idsParam = url.searchParams.get('deviceIds') || '';
      const ids = idsParam.split(',').map((s) => s.trim()).filter(Boolean);
      const result = {};
      for (const id of ids) {
        result[id] = manager.getPresence(id);
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ presence: result }));
      return;
    }

    if (req.method === 'POST' && url.pathname === '/internal/revoke') {
      let body = '';
      req.on('data', (chunk) => {
        body += chunk;
        if (Buffer.byteLength(body) > 16 * 1024) req.destroy();
      });
      req.on('end', () => {
        try {
          const parsed = JSON.parse(body || '{}');
          const deviceId = typeof parsed.deviceId === 'string' ? parsed.deviceId.trim() : '';
          if (!deviceId) {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'missing_device_id' }));
            return;
          }
          const wasConnected = manager.sessions.has(deviceId);
          manager.disconnectDevice(deviceId, 4403, 'Device revoked by user');
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: true, revoked: true, disconnected: wasConnected }));
        } catch {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'invalid_json' }));
        }
      });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/internal/command') {
      let raw = '';
      req.on('data', (chunk) => {
        raw += chunk;
        if (Buffer.byteLength(raw) > MAX_MESSAGE_BYTES) req.destroy();
      });
      req.on('end', async () => {
        let parsedBody;
        try {
          parsedBody = JSON.parse(raw || '{}');
        } catch {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'invalid_json' }));
          return;
        }

        const validation = validateCommandRequest(parsedBody);
        if (!validation.ok) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: validation.error }));
          return;
        }

        try {
          const response = await manager.sendCommand(validation.value);
          res.writeHead(response.status === 'success' ? 200 : 422, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify(response));
        } catch (err) {
          res.writeHead(err.statusCode || 500, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: err.message, code: err.code || 'gateway_error' }));
        }
      });
      return;
    }

    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'not_found' }));
  });

  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: MAX_MESSAGE_BYTES });
  wss.on('connection', (ws) => manager.handleWebSocket(ws));

  return {
    server,
    wss,
    manager,
    close: () =>
      new Promise((resolve) => {
        manager.close();
        wss.close(() => server.close(resolve));
      }),
  };
}

if (require.main === module) {
  if (process.env.NODE_ENV === 'production' && (!GATEWAY_INTERNAL_SECRET || GATEWAY_INTERNAL_SECRET === DEV_FALLBACK_SECRET)) {
    console.error('❌ GATEWAY_INTERNAL_SECRET must be set to a strong secret in production.');
    process.exit(1);
  }
  const gw = createGatewayServer();
  gw.server.listen(PORT, '0.0.0.0', () => {
    console.log(`⚡ Wakeup Machine Gateway listening on port ${PORT}`);
  });
  const shutdown = () => gw.close().then(() => process.exit(0));
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

module.exports = { createGatewayServer };
