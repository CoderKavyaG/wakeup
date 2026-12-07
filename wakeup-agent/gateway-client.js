const WebSocket = require('ws');
const os = require('os');
const { loadOrCreateIdentity, readIdentityMetaSafe, clearPairedMachineId, signNonce } = require('./identity');
const { writeLog } = require('./logger');

const PROTOCOL_VERSION = 1;
const HEARTBEAT_INTERVAL_MS = 30_000;
const PING_INTERVAL_MS = 25_000;
const BASE_BACKOFF_MS = 2_000;
const MAX_BACKOFF_MS = 30_000;
const IDEMPOTENCY_TTL_MS = 60_000;

const COMPANION_CAPABILITIES = [
  'machine.snapshot',
  'machine.health',
  'ports.list',
  'processes.stop',
  'workspace.read',
  'workspace.open',
  'workspace.launchScript',
  'workspace.register',
  'workspace.scan',
  'workspace.pickFolder',
  'workspace.readTopicFiles',
  'workspace.writeContext',
  'application.launch',
];

class GatewayClient {
  constructor({ gatewayUrl, agentVersion, handlers, getTelemetry }) {
    this.gatewayUrl = gatewayUrl;
    this.agentVersion = agentVersion;
    this.handlers = handlers;
    this.getTelemetry = getTelemetry;
    this.ws = null;
    this.heartbeatTimer = null;
    this.pingTimer = null;
    this.reconnectTimer = null;
    this.isAlive = false;
    this.attempts = 0;
    this.lastAttemptAt = 0;
    this.stopped = false;
    this.paused = false;
    this.authenticated = false;
    this.lastError = null;
    this.connectedAt = null;
    this.recentRequests = new Map(); // requestId -> { response, expiresAt }
  }

  start() {
    this.stopped = false;
    this.paused = false;
    this.connect();
  }

  pause() {
    this.paused = true;
    this.stop();
  }

  resume() {
    this.paused = false;
    this.start();
  }

  getStatus() {
    let identity;
    try {
      identity = readIdentityMetaSafe();
    } catch (err) {
      return {
        state: 'error',
        paired: false,
        machineId: null,
        machineName: os.hostname(),
        gatewayUrl: this.gatewayUrl,
        paused: this.paused,
        attempts: this.attempts,
        connectedAt: this.connectedAt,
        lastError: err?.message || this.lastError || 'Failed to read device identity',
      };
    }

    let state = 'disconnected';
    if (!identity.machineId) {
      state = 'unpaired';
    } else if (this.paused) {
      state = 'paused';
    } else if (this.ws && this.ws.readyState === WebSocket.OPEN && this.authenticated) {
      state = 'connected';
    } else if (this.lastError && String(this.lastError).includes('DPAPI')) {
      state = 'error';
    } else if (!this.stopped) {
      state = 'connecting';
    }
    return {
      state,
      paired: Boolean(identity.machineId),
      machineId: identity.machineId || null,
      machineName: identity.machineName || os.hostname(),
      gatewayUrl: this.gatewayUrl,
      paused: this.paused,
      attempts: this.attempts,
      connectedAt: this.connectedAt,
      lastError: this.lastError,
    };
  }

  stop() {
    this.stopped = true;
    this.authenticated = false;
    this.connectedAt = null;
    this.clearTimers();
    if (this.ws) {
      try {
        this.ws.close(1000, 'Companion stopped');
      } catch {}
      this.ws = null;
    }
  }

  clearTimers() {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  scheduleReconnect() {
    if (this.stopped) return;
    this.clearTimers();
    const now = Date.now();
    if (this.lastAttemptAt && now - this.lastAttemptAt > 120_000) {
      // Reset backoff after long sleep/offline period for fast wake recovery
      this.attempts = 0;
    }
    this.lastAttemptAt = now;
    this.attempts += 1;
    const exp = Math.min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * Math.pow(2, this.attempts - 1));
    const jitter = Math.floor(Math.random() * 500);
    const delay = exp + jitter;
    this.reconnectTimer = setTimeout(() => this.connect(), delay);
  }

  connect() {
    if (this.stopped) return;
    let identity;
    try {
      identity = loadOrCreateIdentity();
    } catch (err) {
      this.authenticated = false;
      this.lastError = err?.message || 'Unable to unlock device identity key';
      writeLog('error', 'gateway.identity_error', { error: this.lastError });
      this.scheduleReconnect();
      return;
    }
    if (!identity.machineId) {
      return;
    }

    const baseWsUrl = `${this.gatewayUrl.replace(/^http/, 'ws').replace(/\/$/, '')}/ws`;
    const wsSep = baseWsUrl.includes('?') ? '&' : '?';
    const wsUrl = `${baseWsUrl}${wsSep}deviceId=${encodeURIComponent(identity.machineId)}`;
    const ws = new WebSocket(wsUrl);
    this.ws = ws;
    this.isAlive = true;

    ws.on('pong', () => {
      this.isAlive = true;
    });

    ws.on('message', async (raw) => {
      let msg;
      try {
        msg = JSON.parse(raw.toString('utf8'));
      } catch {
        return;
      }

      if (msg.type === 'auth.challenge') {
        const signature = signNonce(identity.privateKey, msg.nonce);
        ws.send(
          JSON.stringify({
            type: 'auth.response',
            protocolVersion: PROTOCOL_VERSION,
            deviceId: identity.machineId,
            signature,
            agentVersion: this.agentVersion,
            platform: os.platform(),
            hostname: os.hostname(),
            capabilities: COMPANION_CAPABILITIES,
          })
        );
        return;
      }

      if (msg.type === 'auth.ok') {
        this.attempts = 0;
        this.authenticated = true;
        this.lastError = null;
        this.connectedAt = Date.now();
        writeLog('info', 'gateway.connected', { machineId: identity.machineId, gatewayUrl: this.gatewayUrl });
        console.log(`☁️  Connected to Machine Gateway as ${identity.machineId}`);
        this.startHeartbeat(identity.machineId);
        this.startPingLoop();
        return;
      }

      if (msg.type === 'auth.error') {
        this.authenticated = false;
        this.lastError = msg.error || 'Gateway authentication rejected';
        writeLog('warn', 'gateway.auth_error', { machineId: identity.machineId, error: this.lastError });
        console.warn(`⚠️  Gateway auth rejected: ${msg.error}`);
        if (String(msg.error || '').toLowerCase().includes('revoked')) {
          clearPairedMachineId();
          this.stop();
        }
        return;
      }

      if (msg.type === 'command.request') {
        await this.handleCommand(identity.machineId, msg);
      }
    });

    ws.on('close', (code) => {
      if (this.ws !== ws) return;
      this.authenticated = false;
      this.connectedAt = null;
      this.clearTimers();
      writeLog('info', 'gateway.disconnected', { code, machineId: identity.machineId });
      if (code === 4403) {
        this.lastError = 'Machine access revoked';
        clearPairedMachineId();
        this.stop();
        return;
      }
      if (code === 4409) {
        this.lastError = 'Replaced by another companion instance';
      }
      this.scheduleReconnect();
    });

    ws.on('error', (err) => {
      this.lastError = err?.message || 'Gateway connection error';
      // close event handles reconnect
    });
  }

  startPingLoop() {
    if (this.pingTimer) clearInterval(this.pingTimer);
    this.pingTimer = setInterval(() => {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
      if (!this.isAlive) {
        // Sleep/wake or silent network drop detected -> force reconnect
        this.ws.terminate();
        return;
      }
      this.isAlive = false;
      try {
        this.ws.ping();
      } catch {}
    }, PING_INTERVAL_MS);
    if (this.pingTimer.unref) this.pingTimer.unref();
  }

  startHeartbeat(deviceId) {
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
    this.heartbeatTimer = setInterval(async () => {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
      const telemetry = this.getTelemetry ? await this.getTelemetry().catch(() => ({})) : {};
      this.ws.send(
        JSON.stringify({
          type: 'heartbeat',
          deviceId,
          timestamp: Date.now(),
          ...telemetry,
        })
      );
    }, HEARTBEAT_INTERVAL_MS);
    if (this.heartbeatTimer.unref) this.heartbeatTimer.unref();
  }

  pruneIdempotencyCache() {
    const now = Date.now();
    for (const [reqId, entry] of this.recentRequests.entries()) {
      if (entry.expiresAt <= now) {
        this.recentRequests.delete(reqId);
      }
    }
  }

  sendFrame(targetWs, payload) {
    if (!targetWs || targetWs.readyState !== WebSocket.OPEN) return false;
    try {
      targetWs.send(JSON.stringify(payload));
      return true;
    } catch {
      return false;
    }
  }

  async handleCommand(deviceId, cmd) {
    const activeWs = this.ws;
    if (!activeWs || activeWs.readyState !== WebSocket.OPEN) return;
    this.pruneIdempotencyCache();

    // Idempotency: return cached response if same requestId was already processed
    if (cmd.requestId && this.recentRequests.has(cmd.requestId)) {
      const cached = this.recentRequests.get(cmd.requestId);
      this.sendFrame(activeWs, cached.response);
      return;
    }

    if (typeof cmd.expiresAt === 'number' && Date.now() > cmd.expiresAt) {
      this.sendFrame(activeWs, {
        type: 'command.response',
        requestId: cmd.requestId,
        deviceId,
        status: 'error',
        result: null,
        error: { code: 'expired', message: 'Command expired before execution' },
      });
      return;
    }

    const handler = this.handlers[cmd.action];
    if (!handler) {
      this.sendFrame(activeWs, {
        type: 'command.response',
        requestId: cmd.requestId,
        deviceId,
        status: 'error',
        result: null,
        error: { code: 'unsupported_action', message: `Unsupported action: ${cmd.action}` },
      });
      return;
    }

    let response;
    try {
      const result = await handler(cmd.payload || {});
      response = {
        type: 'command.response',
        requestId: cmd.requestId,
        deviceId,
        status: 'success',
        result,
        error: null,
      };
      writeLog('info', 'command.succeeded', { action: cmd.action, requestId: cmd.requestId });
    } catch (err) {
      response = {
        type: 'command.response',
        requestId: cmd.requestId,
        deviceId,
        status: 'error',
        result: null,
        error: { code: 'execution_error', message: err.message || 'Command failed' },
      };
      writeLog('warn', 'command.failed', { action: cmd.action, requestId: cmd.requestId, error: err.message });
    }

    if (cmd.requestId) {
      this.recentRequests.set(cmd.requestId, {
        response,
        expiresAt: Date.now() + IDEMPOTENCY_TTL_MS,
      });
    }
    this.sendFrame(activeWs, response);
  }
}

module.exports = { GatewayClient, COMPANION_CAPABILITIES };
