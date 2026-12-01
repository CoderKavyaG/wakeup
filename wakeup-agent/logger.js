const fs = require('fs');
const path = require('path');
const { getCompanionDataDir } = require('./identity');

const MAX_LOG_BYTES = 2 * 1024 * 1024; // 2 MB
const REDACT_KEY_RE = /key|secret|token|password|auth|credential|commandline|pollsecret/i;

function getLogFilePath() {
  const logsDir = path.join(getCompanionDataDir(), 'logs');
  if (!fs.existsSync(logsDir)) {
    fs.mkdirSync(logsDir, { recursive: true });
  }
  return path.join(logsDir, 'companion.log');
}

function redactValue(value, depth = 0) {
  if (depth > 4 || value === null || value === undefined) return value;
  if (typeof value === 'string') {
    return value.length > 500 ? `${value.slice(0, 500)}...[truncated]` : value;
  }
  if (Array.isArray(value)) {
    return value.slice(0, 20).map((item) => redactValue(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (REDACT_KEY_RE.test(k)) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = redactValue(v, depth + 1);
      }
    }
    return out;
  }
  return value;
}

function rotateIfNeeded(logPath) {
  try {
    if (!fs.existsSync(logPath)) return;
    const stat = fs.statSync(logPath);
    if (stat.size >= MAX_LOG_BYTES) {
      const backupPath = `${logPath}.1`;
      if (fs.existsSync(backupPath)) {
        fs.unlinkSync(backupPath);
      }
      fs.renameSync(logPath, backupPath);
    }
  } catch {}
}

function writeLog(level, event, meta = {}, logPathOverride = null) {
  const entry = {
    ts: new Date().toISOString(),
    level,
    event,
    ...redactValue(meta),
  };
  try {
    const logPath = logPathOverride || getLogFilePath();
    rotateIfNeeded(logPath);
    fs.appendFileSync(logPath, JSON.stringify(entry) + '\n', { encoding: 'utf8', mode: 0o600 });
  } catch {}
  return entry;
}

module.exports = {
  MAX_LOG_BYTES,
  getLogFilePath,
  redactValue,
  rotateIfNeeded,
  writeLog,
};
