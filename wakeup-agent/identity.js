const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { execFileSync, spawn } = require('child_process');

class IdentityDecryptionError extends Error {
  constructor(message, cause) {
    super(message);
    this.name = 'IdentityDecryptionError';
    this.code = 'DPAPI_DECRYPT_FAILED';
    if (cause) this.cause = cause;
  }
}

let cachedIdentity = null;
let dpapiHandlersOverride = null;

function clearIdentityCache() {
  cachedIdentity = null;
}

function _setDpapiHandlersForTest(handlers) {
  dpapiHandlersOverride = handlers || null;
  clearIdentityCache();
}

function getCompanionDataDir() {
  if (os.platform() === 'win32' && process.env.LOCALAPPDATA) {
    return path.join(process.env.LOCALAPPDATA, 'WakeupCompanion');
  }
  return path.join(os.homedir(), '.wakeup-companion');
}

function ensureDataDir() {
  const dir = getCompanionDataDir();
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  }
  return dir;
}

function writeFileAtomic(filePath, content, options = { mode: 0o600 }) {
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, content, options);
  fs.renameSync(tmpPath, filePath);
}

function assertBase64String(value, label) {
  const trimmed = String(value || '').trim();
  if (!trimmed || !/^[A-Za-z0-9+/=\r\n]+$/.test(trimmed)) {
    throw new Error(`Invalid ${label} encoding`);
  }
  return trimmed.replace(/[\r\n]/g, '');
}

function protectSecretString(plainText) {
  if (dpapiHandlersOverride?.protect) {
    return dpapiHandlersOverride.protect(plainText);
  }
  if (os.platform() !== 'win32') {
    return Buffer.from(plainText, 'utf8').toString('base64');
  }
  const b64 = assertBase64String(Buffer.from(plainText, 'utf8').toString('base64'), 'DPAPI plaintext');
  const script = [
    'Add-Type -AssemblyName System.Security',
    `$bytes = [Convert]::FromBase64String('${b64}')`,
    '$enc = [System.Security.Cryptography.ProtectedData]::Protect($bytes, $null, [System.Security.Cryptography.DataProtectionScope]::CurrentUser)',
    '[Convert]::ToBase64String($enc)',
  ].join('; ');
  return execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
    windowsHide: true,
    encoding: 'utf8',
    timeout: 10_000,
  }).trim();
}

function unprotectSecretString(protectedB64) {
  if (dpapiHandlersOverride?.unprotect) {
    return dpapiHandlersOverride.unprotect(protectedB64);
  }
  if (os.platform() !== 'win32') {
    return Buffer.from(protectedB64, 'base64').toString('utf8');
  }
  const cleanB64 = assertBase64String(protectedB64, 'DPAPI ciphertext');
  const script = [
    'Add-Type -AssemblyName System.Security',
    `$bytes = [Convert]::FromBase64String('${cleanB64}')`,
    '$dec = [System.Security.Cryptography.ProtectedData]::Unprotect($bytes, $null, [System.Security.Cryptography.DataProtectionScope]::CurrentUser)',
    '[Convert]::ToBase64String($dec)',
  ].join('; ');
  const decB64 = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
    windowsHide: true,
    encoding: 'utf8',
    timeout: 10_000,
  }).trim();
  return Buffer.from(decB64, 'base64').toString('utf8');
}

function readIdentityMetaSafe() {
  const dir = ensureDataDir();
  const identityFile = path.join(dir, 'identity.json');
  if (!fs.existsSync(identityFile)) {
    return { exists: false, machineId: null, machineName: os.hostname(), publicKey: null };
  }
  try {
    const meta = JSON.parse(fs.readFileSync(identityFile, 'utf8')) || {};
    return {
      exists: true,
      ...meta,
      machineId: meta.machineId || null,
      machineName: meta.machineName || meta.hostname || os.hostname(),
    };
  } catch (err) {
    throw new IdentityDecryptionError('Failed to read existing device identity metadata', err);
  }
}

function loadOrCreateIdentity() {
  const dir = ensureDataDir();
  const identityFile = path.join(dir, 'identity.json');
  const keyFile = path.join(dir, 'device.key.dpapi');
  const hasMeta = fs.existsSync(identityFile);
  const hasKey = fs.existsSync(keyFile);

  if (hasMeta && hasKey) {
    let idStat;
    let keyStat;
    try {
      idStat = fs.statSync(identityFile);
      keyStat = fs.statSync(keyFile);
    } catch (err) {
      throw new IdentityDecryptionError('Existing device identity files are temporarily inaccessible', err);
    }

    if (
      cachedIdentity &&
      cachedIdentity.dir === dir &&
      cachedIdentity.idMtimeMs === idStat.mtimeMs &&
      cachedIdentity.keyMtimeMs === keyStat.mtimeMs
    ) {
      return cachedIdentity.value;
    }

    let meta;
    try {
      meta = JSON.parse(fs.readFileSync(identityFile, 'utf8'));
    } catch (err) {
      throw new IdentityDecryptionError('Existing device identity metadata could not be parsed; refusing to wipe pairing', err);
    }

    let privateKey;
    try {
      privateKey = unprotectSecretString(fs.readFileSync(keyFile, 'utf8'));
    } catch (err) {
      throw new IdentityDecryptionError(
        `Failed to decrypt existing device key via DPAPI (${err?.message || 'unknown error'}); pairing preserved`,
        err
      );
    }

    let derivedPub = '';
    try {
      derivedPub = crypto
        .createPublicKey(privateKey)
        .export({ type: 'spki', format: 'pem' })
        .toString()
        .trim();
    } catch (err) {
      throw new IdentityDecryptionError('Decrypted device key is invalid; refusing to overwrite paired identity', err);
    }

    if (meta?.publicKey && derivedPub === String(meta.publicKey).trim()) {
      const value = { ...meta, privateKey };
      cachedIdentity = {
        dir,
        idMtimeMs: idStat.mtimeMs,
        keyMtimeMs: keyStat.mtimeMs,
        value,
      };
      return value;
    }
    // Decryption succeeded cleanly and both artifacts parsed cleanly, yet keypair genuinely mismatched -> regenerate consistent pair
  } else if (hasMeta && !hasKey) {
    // Do not wipe a paired identity if the key file is temporarily missing or locked
    try {
      const meta = JSON.parse(fs.readFileSync(identityFile, 'utf8'));
      if (meta?.machineId) {
        throw new IdentityDecryptionError('Paired device key file is missing; refusing to overwrite identity.json');
      }
    } catch (err) {
      if (err instanceof IdentityDecryptionError) throw err;
    }
  }

  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519', {
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });

  const meta = {
    machineId: null,
    publicKey,
    hostname: os.hostname(),
    platform: os.platform(),
    createdAt: new Date().toISOString(),
  };

  writeFileAtomic(identityFile, JSON.stringify(meta, null, 2), { mode: 0o600 });
  writeFileAtomic(keyFile, protectSecretString(privateKey), { mode: 0o600 });

  const idStat = fs.statSync(identityFile);
  const keyStat = fs.statSync(keyFile);
  const value = { ...meta, privateKey };
  cachedIdentity = {
    dir,
    idMtimeMs: idStat.mtimeMs,
    keyMtimeMs: keyStat.mtimeMs,
    value,
  };
  return value;
}

function savePairedMachineId(machineId) {
  const dir = ensureDataDir();
  const identityFile = path.join(dir, 'identity.json');
  const meta = JSON.parse(fs.readFileSync(identityFile, 'utf8'));
  meta.machineId = machineId;
  meta.pairedAt = new Date().toISOString();
  writeFileAtomic(identityFile, JSON.stringify(meta, null, 2), { mode: 0o600 });
  clearIdentityCache();
  return meta;
}

function clearPairedMachineId() {
  const dir = ensureDataDir();
  const identityFile = path.join(dir, 'identity.json');
  clearIdentityCache();
  if (!fs.existsSync(identityFile)) return;
  const meta = JSON.parse(fs.readFileSync(identityFile, 'utf8'));
  meta.machineId = null;
  writeFileAtomic(identityFile, JSON.stringify(meta, null, 2), { mode: 0o600 });
}

function signNonce(privateKeyPem, nonce) {
  return crypto.sign(null, Buffer.from(nonce, 'utf8'), privateKeyPem).toString('base64');
}

async function initPairingSession(appUrl) {
  const identity = loadOrCreateIdentity();
  const initRes = await fetch(`${appUrl}/api/machines/pair/init`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      publicKey: identity.publicKey,
      hostname: os.hostname(),
      platform: os.platform(),
      displayName: os.hostname(),
    }),
  });

  if (!initRes.ok) {
    const err = await initRes.json().catch(() => ({}));
    throw new Error(err.error || `Pairing init failed (${initRes.status})`);
  }

  return initRes.json();
}

async function pollPairingCompletion(appUrl, pollSecret, onApproved) {
  const deadline = Date.now() + 5 * 60 * 1000;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 2000));
    try {
      const pollRes = await fetch(`${appUrl}/api/machines/pair/complete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pollSecret }),
      });
      if (!pollRes.ok) continue;
      const data = await pollRes.json();
      if (data.status === 'approved' && data.machineId) {
        savePairedMachineId(data.machineId);
        if (onApproved) onApproved(data.machineId);
        return data.machineId;
      }
    } catch {}
  }
  throw new Error('Pairing timed out before approval');
}

async function pairWithWakeup(appUrl, { openBrowser = true } = {}) {
  const { code, pollSecret, verificationPath } = await initPairingSession(appUrl);
  const fullUrl = `${appUrl}${verificationPath}`;

  console.log(`\n🔑 Pairing Code: ${code}`);
  console.log(`🌐 Open in browser to approve: ${fullUrl}\n`);

  if (openBrowser) {
    if (os.platform() === 'win32') {
      spawn('cmd.exe', ['/c', 'start', '', fullUrl], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
    } else {
      spawn('open', [fullUrl], { detached: true, stdio: 'ignore' }).unref();
    }
  }

  const machineId = await pollPairingCompletion(appUrl, pollSecret);
  console.log(`✅ Paired successfully as machine ${machineId}`);
  return machineId;
}

function getConfigPath() {
  return path.join(ensureDataDir(), 'config.json');
}

function loadCompanionConfig() {
  const cfgPath = getConfigPath();
  if (!fs.existsSync(cfgPath)) {
    return {};
  }
  try {
    return JSON.parse(fs.readFileSync(cfgPath, 'utf8')) || {};
  } catch {
    return {};
  }
}

function saveCompanionConfig(partial) {
  const current = loadCompanionConfig();
  const next = { ...current, ...partial };
  writeFileAtomic(getConfigPath(), JSON.stringify(next, null, 2), { mode: 0o600 });
  return next;
}

module.exports = {
  IdentityDecryptionError,
  getCompanionDataDir,
  loadOrCreateIdentity,
  readIdentityMetaSafe,
  clearIdentityCache,
  _setDpapiHandlersForTest,
  savePairedMachineId,
  clearPairedMachineId,
  signNonce,
  initPairingSession,
  pollPairingCompletion,
  pairWithWakeup,
  loadCompanionConfig,
  saveCompanionConfig,
};
