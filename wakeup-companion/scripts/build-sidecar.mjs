#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const companionDir = path.resolve(__dirname, '..');
const repoRoot = path.resolve(companionDir, '..');
const agentEntry = path.join(repoRoot, 'wakeup-agent', 'index.js');
const distDir = path.join(companionDir, 'dist');
const binariesDir = path.join(companionDir, 'src-tauri', 'binaries');
const bundlePath = path.join(distDir, 'wakeup-agent.cjs');
const seaConfigPath = path.join(distDir, 'sea-config.json');
const seaBlobPath = path.join(distDir, 'sea-prep.blob');

const targetTriple =
  process.platform === 'win32'
    ? 'x86_64-pc-windows-msvc'
    : process.arch === 'arm64'
      ? 'aarch64-apple-darwin'
      : 'x86_64-unknown-linux-gnu';

const sidecarOut = path.join(
  binariesDir,
  `wakeup-agent-${targetTriple}${process.platform === 'win32' ? '.exe' : ''}`
);

fs.mkdirSync(distDir, { recursive: true });
fs.mkdirSync(binariesDir, { recursive: true });

const { build } = await import('esbuild');

// 1. Bundle Companion UI for WebView2 (resolves @tauri-apps/* bare imports)
await build({
  entryPoints: [path.join(companionDir, 'ui', 'src', 'main.js')],
  bundle: true,
  platform: 'browser',
  target: 'es2022',
  format: 'esm',
  outfile: path.join(companionDir, 'ui', 'main.bundle.js'),
  minify: true,
});
console.log('✅ Bundled companion UI: ui/main.bundle.js');

// 2. Bundle wakeup-agent sidecar

await build({
  entryPoints: [agentEntry],
  bundle: true,
  platform: 'node',
  target: 'node24',
  format: 'cjs',
  outfile: bundlePath,
  minify: true,
  nodePaths: [
    path.join(repoRoot, 'wakeup-agent', 'node_modules'),
    path.join(repoRoot, 'node_modules'),
  ],
  define: {
    'process.env.WAKEUP_DEFAULT_APP_URL': JSON.stringify(
      process.env.WAKEUP_DEFAULT_APP_URL || 'https://wakeup.kavi.live'
    ),
    'process.env.WAKEUP_DEFAULT_GATEWAY_URL': JSON.stringify(
      process.env.WAKEUP_DEFAULT_GATEWAY_URL || 'wss://gateway.wakeup.kavi.live'
    ),
  },
});

const bundleText = fs.readFileSync(bundlePath, 'utf8');
const forbiddenPatterns = [/D:\\\\projects\\\\wakeup/i, /C:\\\\Users\\\\Kavya/i];
for (const pattern of forbiddenPatterns) {
  if (pattern.test(bundleText)) {
    throw new Error(`Bundle hygiene check failed: matched ${pattern}`);
  }
}

fs.writeFileSync(
  seaConfigPath,
  JSON.stringify(
    {
      main: bundlePath,
      output: seaBlobPath,
      disableExperimentalSEAWarning: true,
      useSnapshot: false,
      useCodeCache: true,
    },
    null,
    2
  )
);

execFileSync(process.execPath, ['--experimental-sea-config', seaConfigPath], {
  stdio: 'inherit',
});

fs.copyFileSync(process.execPath, sidecarOut);

const postjectArgs = [
  sidecarOut,
  'NODE_SEA_BLOB',
  seaBlobPath,
  '--sentinel-fuse',
  'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2',
];
if (process.platform === 'darwin') {
  postjectArgs.push('--macho-segment-name', 'NODE_SEA');
}

const { inject } = await import('postject');
await inject(sidecarOut, 'NODE_SEA_BLOB', fs.readFileSync(seaBlobPath), {
  sentinelFuse: 'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2',
  machoSegmentName: process.platform === 'darwin' ? 'NODE_SEA' : undefined,
});

console.log(`✅ Built standalone sidecar: ${sidecarOut}`);
