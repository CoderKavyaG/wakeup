const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { execFileSync, spawn } = require('child_process');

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

function protectSecretString(plainText) {
  if (os.platform() !== 'win32') {
    return Buffer.from(plainText, 'utf8').toString('base64');
  }
  const b64 = Buffer.from(plainText, 'utf8').toString('base64');
  const script = [
    'Add-Type -AssemblyName System.Security',
    `$bytes = [Convert]::FromBase64String('${b64}')`,
    '$enc = [System.Security.Cryptography.ProtectedData]::Protect($bytes, $null, [System.Security.Cryptography.DataProtectionScope]::CurrentUser)',
    '[Convert]::ToBase64String($enc)',
  ].join('; ');
  return execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
    windowsHide: true,
    encoding: 'utf8',
  }).trim();
}

function unprotectSecretString(protectedB64) {
  if (os.platform() !== 'win32') {
    return Buffer.from(protectedB64, 'base64').toString('utf8');
  }
  const script = [
    'Add-Type -AssemblyName System.Security',
    `$bytes = [Convert]::FromBase64String('${protectedB64.trim()}')`,
    '$dec = [System.Security.Cryptography.ProtectedData]::Unprotect($bytes, $null, [System.Security.Cryptography.DataProtectionScope]::CurrentUser)',
    '[Convert]::ToBase64String($dec)',
  ].join('; ');
  const decB64 = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
    windowsHide: true,
    encoding: 'utf8',
  }).trim();
  return Buffer.from(decB64, 'base64').toString('utf8');
}

function loadOrCreateIdentity() {
  const dir = ensureDataDir();
  const identityFile = path.join(dir, 'identity.json');
  const keyFile = path.join(dir, 'device.key.dpapi');

  if (fs.existsSync(identityFile) && fs.existsSync(keyFile)) {
    try {
      const meta = JSON.parse(fs.readFileSync(identityFile, 'utf8'));
      const privateKey = unprotectSecretString(fs.readFileSync(keyFile, 'utf8'));
      return { ...meta, privateKey };
    } catch {
      // Fall through to regenerate if corrupted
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

  fs.writeFileSync(identityFile, JSON.stringify(meta, null, 2), { mode: 0o600 });
  fs.writeFileSync(keyFile, protectSecretString(privateKey), { mode: 0o600 });
  return { ...meta, privateKey };
}

function savePairedMachineId(machineId) {
  const dir = ensureDataDir();
  const identityFile = path.join(dir, 'identity.json');
  const meta = JSON.parse(fs.readFileSync(identityFile, 'utf8'));
  meta.machineId = machineId;
  meta.pairedAt = new Date().toISOString();
  fs.writeFileSync(identityFile, JSON.stringify(meta, null, 2), { mode: 0o600 });
  return meta;
}

function clearPairedMachineId() {
  const dir = ensureDataDir();
  const identityFile = path.join(dir, 'identity.json');
  if (!fs.existsSync(identityFile)) return;
  const meta = JSON.parse(fs.readFileSync(identityFile, 'utf8'));
  meta.machineId = null;
  fs.writeFileSync(identityFile, JSON.stringify(meta, null, 2), { mode: 0o600 });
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
  fs.writeFileSync(getConfigPath(), JSON.stringify(next, null, 2), { mode: 0o600 });
  return next;
}

module.exports = {
  getCompanionDataDir,
  loadOrCreateIdentity,
  savePairedMachineId,
  clearPairedMachineId,
  signNonce,
  initPairingSession,
  pollPairingCompletion,
  pairWithWakeup,
  loadCompanionConfig,
  saveCompanionConfig,
};
