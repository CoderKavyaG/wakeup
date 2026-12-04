const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync } = require('child_process');
const { getCompanionDataDir } = require('./identity');

const HIDDEN_DIR_NAMES = new Set([
  'node_modules',
  '.git',
  '.next',
  'dist',
  'out',
  '.vercel',
  '__pycache__',
  '.ssh',
  '.aws',
  '.gnupg',
  '.kube',
  '.docker',
  '.azure',
  '.gcloud',
  '.terraform',
  '.wakeup-companion',
  'wakeupcompanion',
  '.password-store',
  '.venv',
]);

const SENSITIVE_EXACT_NAMES = new Set([
  '.agent-secret',
  '.npmrc',
  '.pypirc',
  '.netrc',
  '.git-credentials',
  '.pgpass',
  '.htpasswd',
  '.dockercfg',
  '.s3cfg',
  'identity.json',
  'device.key.dpapi',
  'companion.lock',
  'workspaces.json',
  'authorized_keys',
  'known_hosts',
  'id_rsa',
  'id_ed25519',
  'id_ecdsa',
  'id_dsa',
  'credentials',
  'credentials.json',
  '.secrets',
  'secrets.json',
  'secrets.yaml',
  'secrets.yml',
  'secrets.toml',
  'secrets.env',
  'kubeconfig',
  '.bash_history',
  '.zsh_history',
  '.sh_history',
  '.python_history',
]);

const SENSITIVE_EXTENSIONS = [
  '.key',
  '.pem',
  '.p8',
  '.ppk',
  '.p12',
  '.pfx',
  '.jks',
  '.keystore',
  '.kdbx',
  '.dpapi',
  '.secret',
  '.crt',
  '.cer',
  '.der',
  '.mobileprovision',
  '.ovpn',
  '.sqlite',
  '.sqlite3',
  '.db',
  '.tfstate',
  '.tfstate.backup',
  '.tfvars',
  '.tfvars.json',
];

const BLOCKED_PATH_SEGMENTS = new Set([
  '.ssh',
  '.aws',
  '.gnupg',
  '.kube',
  '.docker',
  '.azure',
  '.gcloud',
  '.terraform',
  '.wakeup-companion',
  'wakeupcompanion',
  '.password-store',
  '.git',
  'keychains',
]);

function normalizeCompare(p) {
  const resolved = path.resolve(p);
  return os.platform() === 'win32' ? resolved.toLowerCase() : resolved;
}

function safeRealpath(targetPath) {
  if (!targetPath || typeof targetPath !== 'string' || targetPath.includes('\0')) {
    return null;
  }
  const resolved = path.resolve(targetPath);
  if (!fs.existsSync(resolved)) {
    return null;
  }
  try {
    return fs.realpathSync(resolved);
  } catch {
    return null;
  }
}

function isPathInsideOrEqual(candidatePath, rootPath) {
  const normCandidate = normalizeCompare(candidatePath);
  const normRoot = normalizeCompare(rootPath);
  if (normCandidate === normRoot) return true;
  const rel = path.relative(normRoot, normCandidate);
  return Boolean(rel && !rel.startsWith('..') && !path.isAbsolute(rel));
}

function isHiddenOrSensitiveEntry(name) {
  if (!name || typeof name !== 'string') return true;
  const lower = name.toLowerCase();
  if (HIDDEN_DIR_NAMES.has(lower)) return true;
  if (lower.startsWith('.env')) return true;
  if (SENSITIVE_EXACT_NAMES.has(lower)) return true;
  if (
    lower.startsWith('id_rsa') ||
    lower.startsWith('id_ed25519') ||
    lower.startsWith('id_ecdsa') ||
    lower.startsWith('id_dsa')
  ) {
    return true;
  }
  if (
    (lower.startsWith('service-account') || lower.includes('firebase-adminsdk')) &&
    lower.endsWith('.json')
  ) {
    return true;
  }
  return SENSITIVE_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

function isBlockedWorkspaceRoot(targetPath) {
  if (!targetPath || typeof targetPath !== 'string' || targetPath.includes('\0')) {
    return true;
  }

  const realTarget = safeRealpath(targetPath);
  const candidate = normalizeCompare(realTarget || targetPath);
  const root = normalizeCompare(path.parse(candidate).root);

  // 1. Filesystem / drive / UNC root
  if (candidate === root) return true;
  if (candidate.startsWith('\\\\') && candidate.replace(/^\\\\+/, '').split('\\').filter(Boolean).length <= 2) {
    return true;
  }

  // 2. Sensitive segments anywhere in the path
  const segments = candidate.split(/[\\/]+/).filter(Boolean);
  if (segments.some((seg) => BLOCKED_PATH_SEGMENTS.has(seg.toLowerCase()))) {
    return true;
  }

  // 3. Home directory itself, users root, temp root, and sensitive profile directories
  const homeRaw = os.homedir();
  const homeReal = safeRealpath(homeRaw) || homeRaw;
  const normHome = normalizeCompare(homeReal);
  const normHomeParent = normalizeCompare(path.dirname(normHome));
  if (candidate === normHome || candidate === normHomeParent) {
    return true;
  }

  const tempRaw = os.tmpdir();
  const tempReal = safeRealpath(tempRaw) || tempRaw;
  if (candidate === normalizeCompare(tempReal)) {
    return true;
  }

  // Companion data directory (and any nested file/folder) is strictly forbidden
  const companionDir = getCompanionDataDir();
  const companionReal = safeRealpath(companionDir) || companionDir;
  if (isPathInsideOrEqual(candidate, companionReal)) {
    return true;
  }

  const defaultLocalCompanion = path.join(homeReal, 'AppData', 'Local', 'WakeupCompanion');
  if (isPathInsideOrEqual(candidate, safeRealpath(defaultLocalCompanion) || defaultLocalCompanion)) {
    return true;
  }
  const defaultUnixCompanion = path.join(homeReal, '.wakeup-companion');
  if (isPathInsideOrEqual(candidate, safeRealpath(defaultUnixCompanion) || defaultUnixCompanion)) {
    return true;
  }

  // Sensitive profile subdirectories directly under home
  const blockedProfileSubdirs = [
    path.join(homeReal, '.config'),
    path.join(homeReal, '.local'),
    path.join(homeReal, '.npm'),
    path.join(homeReal, '.cargo'),
    path.join(homeReal, '.pki'),
    path.join(homeReal, '.cache'),
    path.join(homeReal, 'Library'),
    path.join(homeReal, 'AppData', 'Roaming'),
  ];
  for (const dir of blockedProfileSubdirs) {
    const resolvedDir = safeRealpath(dir) || dir;
    if (isPathInsideOrEqual(candidate, resolvedDir)) {
      return true;
    }
  }

  // Block exact ~/AppData and ~/AppData/Local and non-Temp AppData\Local subdirectories (Chrome, Microsoft Credentials, etc.)
  const appDataDir = safeRealpath(path.join(homeReal, 'AppData')) || path.join(homeReal, 'AppData');
  const appDataLocalDir = safeRealpath(path.join(homeReal, 'AppData', 'Local')) || path.join(homeReal, 'AppData', 'Local');
  const appDataTempDir = safeRealpath(path.join(homeReal, 'AppData', 'Local', 'Temp')) || path.join(homeReal, 'AppData', 'Local', 'Temp');
  if (candidate === normalizeCompare(appDataDir) || candidate === normalizeCompare(appDataLocalDir)) {
    return true;
  }
  if (isPathInsideOrEqual(candidate, appDataLocalDir) && !isPathInsideOrEqual(candidate, appDataTempDir)) {
    return true;
  }

  if (process.env.APPDATA) {
    const envAppData = safeRealpath(process.env.APPDATA) || process.env.APPDATA;
    if (isPathInsideOrEqual(candidate, envAppData)) {
      return true;
    }
  }
  if (process.env.LOCALAPPDATA) {
    const envLocal = safeRealpath(process.env.LOCALAPPDATA) || process.env.LOCALAPPDATA;
    if (candidate === normalizeCompare(envLocal)) {
      return true;
    }
  }

  // 4. OS & system directories
  const blockedSystemPrefixes =
    os.platform() === 'win32'
      ? [
          process.env.WINDIR || 'C:\\Windows',
          process.env.ProgramFiles || 'C:\\Program Files',
          process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)',
          process.env.ProgramData || 'C:\\ProgramData',
          'C:\\Users',
          'C:\\Recovery',
          'C:\\$Recycle.Bin',
          'C:\\System Volume Information',
        ]
      : [
          '/etc',
          '/usr',
          '/bin',
          '/sbin',
          '/system',
          '/library',
          '/private',
          '/var',
          '/proc',
          '/sys',
          '/dev',
          '/boot',
          '/root',
          '/opt',
          '/home',
          '/users',
        ];

  for (const prefix of blockedSystemPrefixes) {
    if (!prefix) continue;
    const normPrefix = normalizeCompare(prefix);
    if (normPrefix === normalizeCompare('C:\\Users') || normPrefix === '/home' || normPrefix === '/users') {
      if (candidate === normPrefix) return true;
      continue;
    }
    if (isPathInsideOrEqual(candidate, prefix)) {
      return true;
    }
  }

  return false;
}

function getWorkspacesFilePath() {
  const dataPath = path.join(getCompanionDataDir(), 'workspaces.json');
  const legacyPath = path.join(__dirname, 'workspaces.json');
  if (!fs.existsSync(dataPath) && fs.existsSync(legacyPath)) {
    try {
      fs.mkdirSync(path.dirname(dataPath), { recursive: true });
      fs.copyFileSync(legacyPath, dataPath);
    } catch {}
  }
  return dataPath;
}

function getRegisteredWorkspacesList() {
  const workspacesPath = getWorkspacesFilePath();
  if (!fs.existsSync(workspacesPath)) return [];
  try {
    const list = JSON.parse(fs.readFileSync(workspacesPath, 'utf8'));
    if (!Array.isArray(list)) return [];
    const valid = [];
    const seen = new Set();
    for (const entry of list) {
      if (typeof entry !== 'string') continue;
      const real = safeRealpath(entry);
      if (!real) continue;
      try {
        if (!fs.statSync(real).isDirectory()) continue;
      } catch {
        continue;
      }
      if (isBlockedWorkspaceRoot(real)) continue;
      const key = normalizeCompare(real);
      if (!seen.has(key)) {
        seen.add(key);
        valid.push(real);
      }
    }
    return valid;
  } catch {
    return [];
  }
}

function resolveAuthorizedWorkspacePath(targetPath) {
  if (!targetPath || typeof targetPath !== 'string' || targetPath.includes('\0')) {
    return null;
  }
  const realTarget = safeRealpath(targetPath);
  if (!realTarget || isBlockedWorkspaceRoot(realTarget)) {
    return null;
  }
  const registered = getRegisteredWorkspacesList();
  for (const root of registered) {
    if (isPathInsideOrEqual(realTarget, root)) {
      return { realTarget, workspaceRoot: root };
    }
  }
  return null;
}

function isRegisteredWorkspacePath(targetPath) {
  return Boolean(resolveAuthorizedWorkspacePath(targetPath));
}

function assertAuthorizedWorkspaceDir(targetPath) {
  if (!targetPath || typeof targetPath !== 'string' || !targetPath.trim()) {
    throw new Error('Missing workspace path');
  }
  if (targetPath.includes('\0')) {
    throw new Error('Invalid workspace path');
  }
  const realTarget = safeRealpath(targetPath);
  if (!realTarget) {
    throw new Error('Workspace path does not exist');
  }
  if (!fs.statSync(realTarget).isDirectory()) {
    throw new Error('Workspace path must be a directory');
  }
  if (isBlockedWorkspaceRoot(realTarget)) {
    throw new Error('System or root directories, home directories, or credential directories cannot be accessed as workspaces');
  }
  return realTarget;
}

function registerWorkspacePath(targetPath) {
  const resolved = assertAuthorizedWorkspaceDir(targetPath);
  const workspacesPath = getWorkspacesFilePath();
  let existing = [];
  if (fs.existsSync(workspacesPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(workspacesPath, 'utf8'));
      if (Array.isArray(parsed)) existing = parsed;
    } catch {}
  }

  const deduped = [];
  const seen = new Set();
  for (const entry of existing) {
    if (typeof entry !== 'string') continue;
    const real = safeRealpath(entry);
    if (!real || isBlockedWorkspaceRoot(real)) continue;
    const key = normalizeCompare(real);
    if (!seen.has(key)) {
      seen.add(key);
      deduped.push(real);
    }
  }

  const targetKey = normalizeCompare(resolved);
  if (!seen.has(targetKey)) {
    deduped.push(resolved);
  }

  fs.mkdirSync(path.dirname(workspacesPath), { recursive: true });
  fs.writeFileSync(workspacesPath, JSON.stringify(deduped, null, 2), { mode: 0o600 });
  return { success: true, path: resolved };
}

function resolveWindowsVsCodeExecutable() {
  if (os.platform() !== 'win32') return 'code';
  const candidates = [
    process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Programs', 'Microsoft VS Code', 'Code.exe') : '',
    process.env.ProgramFiles ? path.join(process.env.ProgramFiles, 'Microsoft VS Code', 'Code.exe') : '',
    process.env['ProgramFiles(x86)'] ? path.join(process.env['ProgramFiles(x86)'], 'Microsoft VS Code', 'Code.exe') : '',
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }

  try {
    const out = execFileSync('where.exe', ['code.cmd'], { windowsHide: true, encoding: 'utf8' });
    const first = out.split(/\r?\n/).map((s) => s.trim()).find(Boolean);
    if (first) {
      const exeSibling = path.resolve(path.dirname(first), '..', 'Code.exe');
      if (fs.existsSync(exeSibling)) return exeSibling;
      return first;
    }
  } catch {}
  return 'code.cmd';
}

function buildSafeNpmInvocation(script) {
  if (os.platform() === 'win32') {
    return {
      command: process.env.ComSpec || 'cmd.exe',
      args: ['/d', '/s', '/c', 'npm.cmd', 'run', script],
    };
  }
  return {
    command: 'npm',
    args: ['run', script],
  };
}

function buildSafeEditorInvocation(resolvedTargetPath, appToOpen) {
  if (os.platform() !== 'win32') {
    return {
      command: appToOpen === 'vscode' ? 'code' : 'open',
      args: [resolvedTargetPath],
    };
  }
  if (appToOpen !== 'vscode') {
    return {
      command: 'explorer.exe',
      args: [resolvedTargetPath],
    };
  }

  const exeOrCmd = resolveWindowsVsCodeExecutable();
  if (exeOrCmd.toLowerCase().endsWith('.exe')) {
    return {
      command: exeOrCmd,
      args: [resolvedTargetPath],
    };
  }

  // Fallback for custom code.cmd installs only if path contains zero cmd.exe metacharacters
  if (/[\r\n\0"&|<>^%!]/.test(resolvedTargetPath)) {
    throw new Error('Workspace path contains characters unsafe for .cmd fallback launcher');
  }
  return {
    command: process.env.ComSpec || 'cmd.exe',
    args: ['/d', '/s', '/c', exeOrCmd, resolvedTargetPath],
  };
}

module.exports = {
  HIDDEN_DIR_NAMES,
  isHiddenOrSensitiveEntry,
  isBlockedWorkspaceRoot,
  isPathInsideOrEqual,
  safeRealpath,
  getWorkspacesFilePath,
  getRegisteredWorkspacesList,
  resolveAuthorizedWorkspacePath,
  isRegisteredWorkspacePath,
  assertAuthorizedWorkspaceDir,
  registerWorkspacePath,
  buildSafeNpmInvocation,
  buildSafeEditorInvocation,
};
