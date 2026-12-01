# Wakeup Companion — Release, User & Deployment Guide

## 1. Architecture Overview

- **Wakeup Web App (Next.js / Vercel):** Dashboard (`MachineControlWidget`), pairing UI (`/pair`), Prisma machine registry (`Machine`, `MachinePairingToken`), and `/api/machines/*` command/presence routes.
- **Machine Gateway (`machine-gateway/`):** Standalone WebSocket + internal HTTP relay authenticating companions via Ed25519 challenge-response, tracking live presence (`90s` heartbeat window), and enforcing capability allowlists.
- **Wakeup Companion (`wakeup-companion/` + `wakeup-agent/`):** Tauri v2 Windows tray application supervising the standalone Node 24 SEA `wakeup-agent.exe` sidecar over loopback HTTP with a per-launch `WAKEUP_SUPERVISOR_TOKEN`.

---

## 2. Companion Installation & Lifecycle

1. **Install:** Download `Wakeup Companion_2.0.0_x64-setup.exe` from GitHub Actions (`wakeup-companion-windows-x64`) and run it.
   - Installs per-user under `%LOCALAPPDATA%\Wakeup Companion\` (`wakeup-companion.exe`, `wakeup-agent.exe`, `uninstall.exe`) — no admin privileges or Node.js required.
   - Creates Start Menu shortcut: `Start Menu\Programs\Wakeup Companion.lnk`.
2. **Identity & Configuration Storage (`%LOCALAPPDATA%\WakeupCompanion\`):**
   - `identity.json` & `device.key.dpapi` (DPAPI-protected Ed25519 private key)
   - `config.json` (`appUrl`, `gatewayUrl`, `paused`)
   - `workspaces.json` (registered workspace allowlist)
   - `companion.lock` (single-instance PID guard)
   - `logs\companion.log` (JSONL lifecycle logs, 2 MB rotation, secrets redacted)
3. **Pairing:** Click **Pair This Computer** (in the Companion window or system tray) and approve the 6-character code in Wakeup (`/pair`).
4. **Controls:**
   - **Pause / Resume Connection:** Stops/resumes the outbound gateway WebSocket without clearing pairing identity.
   - **Restart Companion:** Cleanly shuts down and respawns the sidecar.
   - **Launch at Windows Startup:** Toggles user-level `HKCU\Software\Microsoft\Windows\CurrentVersion\Run` autostart via `tauri-plugin-autostart`.
   - **Unpair / Revoke:** Revoking in Wakeup Machine Control sends `4403` to terminate the gateway session immediately; **Unpair** in Companion clears the local `machineId`.
5. **Updates:** Auto-updater is disabled in `2.0.0` (`createUpdaterArtifacts: false`). Update by running a newer NSIS installer, which preserves `%LOCALAPPDATA%\WakeupCompanion\`.

---

## 3. Cloud Deployment Checklist

### Machine Gateway (`machine-gateway/` on Railway)
- `PORT`: `8080`
- `NODE_ENV`: `production`
- `WAKEUP_API_URL`: `https://<your-wakeup-domain>`
- `GATEWAY_INTERNAL_SECRET`: Strong random secret (gateway fails closed in production if unset)
- Healthcheck: `GET /health` -> `{ ok: true, service: "wakeup-machine-gateway", version: "2.0.0" }`

### Wakeup Web App (Vercel)
- `MACHINE_GATEWAY_URL`: `https://<your-railway-gateway-domain>`
- `GATEWAY_INTERNAL_SECRET`: Matching secret from Railway

---

## 4. Verification Status & Known Limitations

- **Verified on Windows:** CI NSIS build (`Run #4`, commit `50fe98a`), per-user installation, Start Menu shortcut, single-instance sidecar lock, live Gateway `CONNECTED` state, Gateway restart auto-reconnect, live `/dashboard` Machine Control (`Services & Ports`, `Files & Diagnostics`, `Cloud Gateway`), `agent.test.js` (`13/13`), `gateway.test.js` (`8/8`), `npx tsc --noEmit`, and `npm run build`.
- **Not Yet Verified:** Clean Windows VM install/uninstall, OS reboot autostart verification, and live Railway/Vercel public `wss://` deployment.
- **Known Limitations:** Unsigned installer triggers Windows SmartScreen (`Unknown publisher`); auto-updater is disabled until Tauri signing keys are provisioned.
