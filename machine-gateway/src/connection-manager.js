const crypto = require('crypto');
const {
  PROTOCOL_VERSION,
  MAX_MESSAGE_BYTES,
  isAllowedCapability,
  verifyEd25519Signature,
  validateAuthResponse,
} = require('./protocol');

const HEARTBEAT_TIMEOUT_MS = 90_000;
const AUTH_TIMEOUT_MS = 10_000;

class GatewayConnectionManager {
  constructor({ verifyDevice, onDevicePresenceChange } = {}) {
    this.verifyDevice = verifyDevice;
    this.onDevicePresenceChange = onDevicePresenceChange;
    this.closing = false;
    this.sessions = new Map(); // deviceId -> { ws, deviceId, meta, connectedAt, lastHeartbeatAt, capabilities }
    this.pendingCommands = new Map(); // requestId -> { resolve, reject, timer, deviceId }

    this.sweepInterval = setInterval(() => this.sweepStaleSessions(), 30_000);
    if (this.sweepInterval.unref) this.sweepInterval.unref();
  }

  close() {
    this.closing = true;
    clearInterval(this.sweepInterval);
    for (const [reqId, pending] of this.pendingCommands.entries()) {
      clearTimeout(pending.timer);
      pending.reject(new Error('Gateway shutting down'));
      this.pendingCommands.delete(reqId);
    }
    for (const session of this.sessions.values()) {
      try {
        session.ws.close(1001, 'Gateway shutting down');
      } catch {}
    }
    this.sessions.clear();
  }

  sweepStaleSessions() {
    const now = Date.now();
    for (const [deviceId, session] of this.sessions.entries()) {
      if (now - session.lastHeartbeatAt > HEARTBEAT_TIMEOUT_MS) {
        this.disconnectDevice(deviceId, 4408, 'Heartbeat timeout');
      }
    }
  }

  handleWebSocket(ws) {
    const nonce = crypto.randomBytes(32).toString('hex');
    let authenticatedDeviceId = null;

    const authTimer = setTimeout(() => {
      if (!authenticatedDeviceId) {
        try {
          ws.send(JSON.stringify({ type: 'auth.error', error: 'Authentication timeout' }));
          ws.close(4401, 'Authentication timeout');
        } catch {}
      }
    }, AUTH_TIMEOUT_MS);

    try {
      ws.send(
        JSON.stringify({
          type: 'auth.challenge',
          protocolVersion: PROTOCOL_VERSION,
          nonce,
          serverTime: Date.now(),
        })
      );
    } catch {
      clearTimeout(authTimer);
      return;
    }

    ws.on('message', async (rawData) => {
      const byteLength = Buffer.byteLength(rawData);
      if (byteLength > MAX_MESSAGE_BYTES) {
        ws.close(1009, 'Message exceeds max size');
        return;
      }

      let msg;
      try {
        msg = JSON.parse(rawData.toString('utf8'));
      } catch {
        return;
      }

      if (!authenticatedDeviceId) {
        const parsed = validateAuthResponse(msg);
        if (!parsed.ok) {
          ws.send(JSON.stringify({ type: 'auth.error', error: parsed.error }));
          ws.close(4401, parsed.error);
          clearTimeout(authTimer);
          return;
        }

        const { deviceId, signature, agentVersion, platform, hostname, capabilities: clientCapabilities } = parsed.value;
        try {
          const deviceRecord = typeof this.verifyDevice === 'function' ? await this.verifyDevice(deviceId) : null;
          if (!deviceRecord || deviceRecord.revokedAt) {
            ws.send(JSON.stringify({ type: 'auth.error', error: 'Device not registered or revoked' }));
            ws.close(4403, 'Device revoked or unknown');
            clearTimeout(authTimer);
            return;
          }

          const sigOk = verifyEd25519Signature(deviceRecord.publicKey, nonce, signature);
          if (!sigOk) {
            ws.send(JSON.stringify({ type: 'auth.error', error: 'Invalid device signature' }));
            ws.close(4401, 'Invalid signature');
            clearTimeout(authTimer);
            return;
          }

          // Never trust client-supplied capability grants; resolve strictly from server deviceRecord
          const serverCapabilities = Array.isArray(deviceRecord.capabilities)
            ? deviceRecord.capabilities.filter((c) => isAllowedCapability(c))
            : [];
          const effectiveCapabilities = serverCapabilities.filter((c) => clientCapabilities.includes(c));

          clearTimeout(authTimer);
          authenticatedDeviceId = deviceId;

          // Replace any stale connection for this deviceId
          if (this.sessions.has(deviceId)) {
            this.disconnectDevice(deviceId, 4409, 'Replaced by newer connection');
          }

          this.sessions.set(deviceId, {
            ws,
            deviceId,
            agentVersion,
            platform,
            hostname,
            capabilities: effectiveCapabilities,
            connectedAt: Date.now(),
            lastHeartbeatAt: Date.now(),
            telemetry: {},
          });

          ws.send(JSON.stringify({ type: 'auth.ok', deviceId }));
          if (this.onDevicePresenceChange) {
            void this.onDevicePresenceChange(deviceId, 'online', { agentVersion, platform, hostname });
          }
        } catch {
          ws.send(JSON.stringify({ type: 'auth.error', error: 'Verification failed' }));
          ws.close(4500, 'Verification failed');
          clearTimeout(authTimer);
        }
        return;
      }

      // Authenticated messages
      const session = this.sessions.get(authenticatedDeviceId);
      if (!session || session.ws !== ws) return;

      if (msg.type === 'heartbeat') {
        const prevDbSync = session.lastDbPresenceSyncAt || 0;
        session.lastHeartbeatAt = Date.now();
        session.telemetry = {
          cpu: typeof msg.cpu === 'number' ? msg.cpu : session.telemetry.cpu,
          ram: typeof msg.ram === 'number' ? msg.ram : session.telemetry.ram,
          activePortsCount: typeof msg.activePortsCount === 'number' ? msg.activePortsCount : session.telemetry.activePortsCount,
        };
        if (this.onDevicePresenceChange && Date.now() - prevDbSync > 60_000) {
          session.lastDbPresenceSyncAt = Date.now();
          void this.onDevicePresenceChange(authenticatedDeviceId, 'online', {
            agentVersion: session.agentVersion,
            platform: session.platform,
            hostname: session.hostname,
          });
        }
        return;
      }

      if (msg.type === 'command.response' && typeof msg.requestId === 'string') {
        const pending = this.pendingCommands.get(msg.requestId);
        if (!pending || pending.deviceId !== authenticatedDeviceId) return;
        clearTimeout(pending.timer);
        this.pendingCommands.delete(msg.requestId);
        pending.resolve(msg);
      }
    });

    ws.on('close', () => {
      clearTimeout(authTimer);
      if (authenticatedDeviceId) {
        const current = this.sessions.get(authenticatedDeviceId);
        if (current && current.ws === ws) {
          this.sessions.delete(authenticatedDeviceId);
          this.rejectPendingForDevice(authenticatedDeviceId, 'Device disconnected during command');
          if (this.onDevicePresenceChange) {
            void this.onDevicePresenceChange(authenticatedDeviceId, 'offline');
          }
        }
      }
    });
  }

  disconnectDevice(deviceId, code = 1000, reason = 'Disconnected') {
    const existing = this.sessions.get(deviceId);
    if (!existing) return;
    this.sessions.delete(deviceId);
    this.rejectPendingForDevice(deviceId, reason);
    try {
      existing.ws.close(code, reason);
    } catch {}
  }

  rejectPendingForDevice(deviceId, message) {
    for (const [reqId, pending] of this.pendingCommands.entries()) {
      if (pending.deviceId === deviceId) {
        clearTimeout(pending.timer);
        this.pendingCommands.delete(reqId);
        pending.reject(new Error(message));
      }
    }
  }

  getPresence(deviceId) {
    const session = this.sessions.get(deviceId);
    if (!session) {
      return { deviceId, online: false, state: 'offline' };
    }
    const stale = Date.now() - session.lastHeartbeatAt > HEARTBEAT_TIMEOUT_MS;
    return {
      deviceId,
      online: !stale,
      state: stale ? 'offline' : 'online',
      agentVersion: session.agentVersion,
      platform: session.platform,
      hostname: session.hostname,
      capabilities: session.capabilities,
      connectedAt: session.connectedAt,
      lastHeartbeatAt: session.lastHeartbeatAt,
      telemetry: session.telemetry,
    };
  }

  async sendCommand({ deviceId, action, payload, timeoutMs = 12000 }) {
    if (this.closing) {
      throw new Error('Gateway shutting down');
    }

    if (!isAllowedCapability(action)) {
      const err = new Error(`Action "${action}" is not permitted`);
      err.statusCode = 400;
      err.code = 'invalid_action';
      throw err;
    }

    const session = this.sessions.get(deviceId);
    if (!session || session.ws.readyState !== 1) {
      const err = new Error('Machine is currently offline');
      err.statusCode = 503;
      err.code = 'device_offline';
      throw err;
    }

    if (!session.capabilities.includes(action)) {
      const err = new Error(`Device is not authorized for capability "${action}"`);
      err.statusCode = 403;
      err.code = 'capability_denied';
      throw err;
    }

    // Fail closed: re-verify live revocation & server-authorized capabilities before dispatching
    if (typeof this.verifyDevice !== 'function') {
      const err = new Error('Device verification unavailable');
      err.statusCode = 503;
      err.code = 'verification_unavailable';
      throw err;
    }

    let freshRecord;
    try {
      freshRecord = await this.verifyDevice(deviceId);
    } catch {
      const err = new Error('Unable to verify device authorization');
      err.statusCode = 503;
      err.code = 'verification_unavailable';
      throw err;
    }

    if (this.closing) {
      throw new Error('Gateway shutting down');
    }

    if (!freshRecord || freshRecord.revokedAt) {
      this.disconnectDevice(deviceId, 4403, 'Device revoked or unknown');
      const err = new Error('Machine access has been revoked');
      err.statusCode = 403;
      err.code = 'device_revoked';
      throw err;
    }

    const freshServerCapabilities = Array.isArray(freshRecord.capabilities)
      ? freshRecord.capabilities.filter((c) => isAllowedCapability(c))
      : [];
    // Only restrict session capabilities if server narrowed them; never widen beyond client-supported set
    session.capabilities = session.capabilities.filter((c) => freshServerCapabilities.includes(c));

    if (!freshServerCapabilities.includes(action) || !session.capabilities.includes(action)) {
      const err = new Error(`Device is not authorized for capability "${action}"`);
      err.statusCode = 403;
      err.code = 'capability_denied';
      throw err;
    }

    const requestId = crypto.randomUUID();
    const issuedAt = Date.now();
    const expiresAt = issuedAt + timeoutMs;

    const frame = JSON.stringify({
      type: 'command.request',
      requestId,
      deviceId,
      action,
      payload,
      issuedAt,
      expiresAt,
    });

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pendingCommands.delete(requestId);
        const err = new Error('Command timed out waiting for machine response');
        err.statusCode = 504;
        err.code = 'command_timeout';
        reject(err);
      }, timeoutMs);

      this.pendingCommands.set(requestId, { resolve, reject, timer, deviceId });
      try {
        session.ws.send(frame);
      } catch (e) {
        clearTimeout(timer);
        this.pendingCommands.delete(requestId);
        const err = new Error('Failed to transmit command to machine');
        err.statusCode = 503;
        err.code = 'send_failed';
        reject(err);
      }
    });
  }
}

module.exports = { GatewayConnectionManager, HEARTBEAT_TIMEOUT_MS };
