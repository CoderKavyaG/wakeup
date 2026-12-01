const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const RUN_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
const VALUE_NAME = 'WakeupCompanion';

function installWindowsAutostart(entryScriptPath) {
  if (os.platform() !== 'win32') {
    throw new Error('Windows autostart is only supported on Windows');
  }
  const nodeExe = process.execPath;
  const cmd = `"${nodeExe}" "${path.resolve(entryScriptPath)}"`;
  execFileSync('reg.exe', ['add', RUN_KEY, '/v', VALUE_NAME, '/t', 'REG_SZ', '/d', cmd, '/f'], {
    windowsHide: true,
  });
  return { installed: true, command: cmd };
}

function uninstallWindowsAutostart() {
  if (os.platform() !== 'win32') return { removed: false };
  try {
    execFileSync('reg.exe', ['delete', RUN_KEY, '/v', VALUE_NAME, '/f'], {
      windowsHide: true,
    });
    return { removed: true };
  } catch {
    return { removed: false };
  }
}

module.exports = { installWindowsAutostart, uninstallWindowsAutostart };
