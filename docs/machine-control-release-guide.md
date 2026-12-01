# Wakeup Companion — Release, User & Deployment Guide

## 1. User Installation & Pairing (Zero-Friction Flow)

1. **Download & Run** `Wakeup Companion_2.0.0_x64-setup.exe`.
   - Installs per-user under `%LOCALAPPDATA%\Wakeup Companion` (no administrator prompt required).
   - Launches automatically in the Windows system tray and enables startup on login.
2. **Pair Once**:
   - Open Wakeup in your browser (`/dashboard` or `/pair`) and click **Pair Computer** (or click **Pair Computer** in the system tray).
   - Approve the 6-character pairing code in your browser.
3. **Automatic Lifecycle**:
   - Machine Control connects automatically over the encrypted Cloud Relay.
   - Survives browser closes, refreshes, laptop sleep/wake, and Wi-Fi switches without re-pairing.
   - To revoke a computer, click **Revoke** in Machine Control (immediately terminates the relay session) or **Unpair** in Companion settings.
   - Uninstalling Wakeup Companion removes the app; your `%LOCALAPPDATA%\WakeupCompanion` pairing identity and `workspaces.json` are preserved unless manually deleted.

---

## 2. Cloud Deployment Checklist

### Machine Gateway (`machine-gateway/` on Railway)
Required environment variables:
- `PORT`: `8080` (injected by Railway)
- `NODE_ENV`: `production`
- `WAKEUP_API_URL`: `https://<your-wakeup-domain>`
- `GATEWAY_INTERNAL_SECRET`: Strong random secret (must match Vercel; gateway refuses to boot in production without it)

Healthcheck: `GET /health` -> `{ ok: true, service: "wakeup-machine-gateway", version: "2.0.0", ... }`

### Wakeup Web App (Vercel)
Required environment variables:
- `MACHINE_GATEWAY_URL`: `https://<your-railway-gateway-domain>`
- `GATEWAY_INTERNAL_SECRET`: Same strong random secret as Railway

---

## 3. Windows CI Build & Updater Status

- **Installer CI Build:** Run `.github/workflows/build-companion.yml` on GitHub Actions (`windows-latest`) via `workflow_dispatch` or tag `companion-v*`.
  - Artifact: `wakeup-companion-windows-x64` (`Wakeup Companion_2.0.0_x64-setup.exe` + `SHA256SUMS.txt`).
- **Auto-Updater Status:** **Disabled** in `2.0.0` (`createUpdaterArtifacts: false`, no updater plugin compiled). Users update by running a newer NSIS installer, which preserves `%LOCALAPPDATA%\WakeupCompanion` identity and configuration.
- **Future Signed Auto-Update Setup (when ready):**
  1. Generate signing keys: `npx tauri signer generate -w $env:USERPROFILE\.tauri\wakeup-companion.key`
  2. Add `TAURI_SIGNING_PRIVATE_KEY` (and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`) to GitHub Secrets.
  3. Enable `tauri-plugin-updater` and `createUpdaterArtifacts: true` with your public key and release endpoint in `wakeup-companion/src-tauri/tauri.conf.json`.
