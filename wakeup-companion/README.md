# Wakeup Companion (Windows Tauri v2)

Native Windows system-tray companion for **Wakeup Machine Control 2.0**, supervising the `wakeup-agent` Node sidecar with zero Node.js prerequisite for end users.

## Architecture

- **Tauri v2 Shell (`src-tauri/`)**:
  - Single-instance lock (`tauri-plugin-single-instance`)
  - System tray (`src-tauri/src/tray.rs`) with status, Open Wakeup, Open Machine Control, Pair Computer, Pause/Resume, Restart Companion, Settings, and Quit
  - User-level Windows autostart (`HKCU\Software\Microsoft\Windows\CurrentVersion\Run` via `tauri-plugin-autostart`), enabled by default on first run
  - Bounded crash-restart supervisor (`src-tauri/src/sidecar.rs`) communicating with `wakeup-agent` over loopback HTTP authenticated by a per-launch random `WAKEUP_SUPERVISOR_TOKEN`
- **Sidecar (`wakeup-agent`)**:
  - Bundled into a standalone Windows executable (`src-tauri/binaries/wakeup-agent-x86_64-pc-windows-msvc.exe`) using `esbuild` + Node Single Executable Application (SEA)
  - Stores DPAPI-encrypted Ed25519 identity, `workspaces.json`, and `config.json` in `%LOCALAPPDATA%\WakeupCompanion`

## Prerequisites to Build Installer Locally

1. **Node.js 24+**
2. **Rust toolchain** (`rustup` + `x86_64-pc-windows-msvc`)
3. **Visual Studio C++ Build Tools** (Desktop development with C++)
4. **WebView2 Runtime** (preinstalled on Windows 10/11)

## Build Steps

```powershell
cd wakeup-companion
npm install
npm run build
```

Installer output: `src-tauri/target/release/bundle/nsis/Wakeup Companion_2.0.0_x64-setup.exe`.

## Updater Signing Setup

`src-tauri/tauri.conf.json` configures `tauri-plugin-updater` with `createUpdaterArtifacts: true`. Before shipping releases:

1. Generate a Tauri signing keypair:
   ```powershell
   npx tauri signer generate -w $env:USERPROFILE\.tauri\wakeup-companion.key
   ```
2. Replace `REPLACE_WITH_TAURI_SIGNING_PUBLIC_KEY` in `src-tauri/tauri.conf.json` with the generated public key.
3. Update `plugins.updater.endpoints` to your GitHub Releases `latest.json` URL.
4. Set `TAURI_SIGNING_PRIVATE_KEY` (and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` if encrypted) in CI when running `npm run build`.
