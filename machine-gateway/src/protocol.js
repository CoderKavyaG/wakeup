const crypto = require('crypto');

const PROTOCOL_VERSION = 1;
const MAX_MESSAGE_BYTES = 512 * 1024; // 512 KB

const MACHINE_CAPABILITIES = [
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

function isAllowedCapability(action) {
  return typeof action === 'string' && MACHINE_CAPABILITIES.includes(action);
}

function verifyEd25519Signature(publicKeyPem, nonce, signatureBase64) {
  try {
    if (!publicKeyPem || !nonce || !signatureBase64) return false;
    return crypto.verify(
      null,
      Buffer.from(nonce, 'utf8'),
      publicKeyPem,
      Buffer.from(signatureBase64, 'base64')
    );
  } catch {
    return false;
  }
}

function validateAuthResponse(msg) {
  if (!msg || typeof msg !== 'object') return { ok: false, error: 'Invalid message' };
  if (msg.type !== 'auth.response') return { ok: false, error: 'Expected auth.response' };
  if (msg.protocolVersion !== PROTOCOL_VERSION) {
    return { ok: false, error: `Unsupported protocol version: ${msg.protocolVersion}` };
  }
  if (typeof msg.deviceId !== 'string' || !msg.deviceId.trim()) {
    return { ok: false, error: 'Missing deviceId' };
  }
  if (typeof msg.signature !== 'string' || !msg.signature.trim()) {
    return { ok: false, error: 'Missing signature' };
  }
  if (!Array.isArray(msg.capabilities)) {
    return { ok: false, error: 'Capabilities must be an array' };
  }
  const capabilities = msg.capabilities.filter((c) => isAllowedCapability(c));
  return {
    ok: true,
    value: {
      deviceId: msg.deviceId.trim(),
      signature: msg.signature.trim(),
      agentVersion: typeof msg.agentVersion === 'string' ? msg.agentVersion : '2.0.0',
      platform: typeof msg.platform === 'string' ? msg.platform : 'unknown',
      hostname: typeof msg.hostname === 'string' ? msg.hostname : 'unknown',
      capabilities,
    },
  };
}

function validateCommandRequest(body) {
  if (!body || typeof body !== 'object') return { ok: false, error: 'Invalid body' };
  if (typeof body.deviceId !== 'string' || !body.deviceId.trim()) {
    return { ok: false, error: 'Missing deviceId' };
  }
  if (!isAllowedCapability(body.action)) {
    return { ok: false, error: `Action "${body.action}" is not permitted` };
  }
  if (body.payload !== undefined && (typeof body.payload !== 'object' || body.payload === null || Array.isArray(body.payload))) {
    return { ok: false, error: 'Payload must be a JSON object' };
  }
  const maxTimeout = body.action === 'workspace.pickFolder' ? 60000 : 30000;
  return {
    ok: true,
    value: {
      deviceId: body.deviceId.trim(),
      action: body.action,
      payload: body.payload || {},
      timeoutMs: Math.min(Math.max(Number(body.timeoutMs) || 12000, 1000), maxTimeout),
    },
  };
}

module.exports = {
  PROTOCOL_VERSION,
  MAX_MESSAGE_BYTES,
  MACHINE_CAPABILITIES,
  isAllowedCapability,
  verifyEd25519Signature,
  validateAuthResponse,
  validateCommandRequest,
};
