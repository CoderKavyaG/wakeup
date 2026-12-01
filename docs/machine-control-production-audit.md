# Wakeup Machine Control 2.0 — Production Readiness Audit

**Date:** 2026-12-01  
**Scope:** `wakeup-agent/`, `wakeup-companion/`, `machine-gateway/`, `src/app/api/machines/`, `src/lib/machineConnection.ts`, `src/lib/gatewayClient.ts`, `src/components/widgets/MachineControlWidget.tsx`, `prisma/schema.prisma`, `electron/`.

---

## 1. Executive Summary

The core Machine Control 2.0 architecture (Ed25519 device identity, Windows DPAPI key protection, outbound WebSocket gateway, Next.js cloud registry, and Tauri v2 desktop companion + Node 24 SEA sidecar) is structurally sound. However, auditing the actual source files revealed **4 P0 critical issues** and **7 P1 pre-release issues** that would break production packaging, leak secrets, or create race conditions/UX friction.

---

## 2. Findings by Severity

### P0 — Critical (Security / Packaging / Product-Breaking)

1. **`tauri.conf.json` `frontendDist: "../"` bundles entire `wakeup-companion/` tree**
   - **Location:** `wakeup-companion/src-tauri/tauri.conf.json`
   - **Impact:** Setting `frontendDist` to `"../"` causes `tauri build` to bundle `node_modules/`, `dist/`, `scripts/`, and `src-tauri/target/` recursively into the desktop binary.
   - **Fix:** Move static UI assets (`index.html`, `src/`) into `wakeup-companion/ui/` and set `frontendDist: "../ui"`.

2. **Missing `src-tauri/icons/icon.ico` breaks Windows NSIS build**
   - **Location:** `wakeup-companion/src-tauri/tauri.conf.json`, `wakeup-companion/src-tauri/icons/`
   - **Impact:** `tauri.conf.json` references `icons/icon.ico`, which does not exist on disk; `tauri build` fails on Windows.
   - **Fix:** Generate a valid multi-resolution `icon.ico` from `icon.png`.

3. **Hardcoded `GATEWAY_INTERNAL_SECRET` fallback in production**
   - **Location:** `src/lib/gatewayClient.ts`, `machine-gateway/src/server.js`
   - **Impact:** Both Next.js and `machine-gateway` fall back to `'dev-gateway-secret-change-in-prod'` if `GATEWAY_INTERNAL_SECRET` is unset, allowing forged `/internal/*` requests in misconfigured production deployments.
   - **Fix:** Fail closed in `NODE_ENV === 'production'` when `GATEWAY_INTERNAL_SECRET` is missing or equals the dev placeholder; normalize `ws://`/`wss://` to `http://`/`https://` in `gatewayClient.ts`.

4. **Raw `commandLine` exposure in `normalizePorts()`**
   - **Location:** `wakeup-agent/index.js` (`normalizePorts`)
   - **Impact:** Raw process command-line strings (which frequently contain API keys, DB URLs, or tokens) are transmitted over the gateway and rendered in the browser UI.
   - **Fix:** Use `commandLine` only locally for `detectFramework()` and `classifyPort()`, and omit/set `commandLine: null` in the serialized response.

### P1 — Must Fix Before Release

5. **Non-atomic pairing approval & completion race conditions**
   - **Location:** `src/app/api/machines/pair/approve/route.ts`, `src/app/api/machines/pair/complete/route.ts`
   - **Impact:** Concurrent requests can approve or consume the same pairing token twice; `pair/complete` also lacks rate limiting.
   - **Fix:** Use atomic conditional `prisma.machinePairingToken.updateMany` (`approvedAt: null` / `consumedAt: null`) and add rate limiting on `/api/machines/pair/complete`.

6. **Duplicate Windows autostart entry between legacy `autostart.js` and Tauri**
   - **Location:** `wakeup-agent/autostart.js` (`WakeupCompanion`) vs `tauri-plugin-autostart` (`Wakeup Companion`)
   - **Impact:** Users who previously ran `install.ps1` end up with two `HKCU\...\Run` entries launching both raw Node `wakeup-agent` and `Wakeup Companion.exe`.
   - **Fix:** Clean up legacy `HKCU\Software\Microsoft\Windows\CurrentVersion\Run\WakeupCompanion` when running in Tauri companion mode.

7. **Tray menu status & Pause/Resume labels are static**
   - **Location:** `wakeup-companion/src-tauri/src/tray.rs`
   - **Impact:** The tray menu stays stuck on `"Status: Starting..."` and `"Pause Connection"` regardless of actual connection state.
   - **Fix:** Store tray `MenuItem` handles in Tauri state and dynamically update status text, tooltip, and `Pause`/`Resume` label on every state poll.

8. **Internal jargon exposed in Companion UI**
   - **Location:** `wakeup-companion/src/main.js`, `wakeup-companion/index.html`
   - **Impact:** Strings like `"Starting sidecar..."` and `"Gateway WS URL"` expose implementation details to non-technical users.
   - **Fix:** Replace with user-facing copy (`"Starting Wakeup Companion..."`, `"Relay Server URL"`, `"Pair This Computer"`).

9. **Sleep/wake reconnect backoff penalty**
   - **Location:** `wakeup-agent/gateway-client.js`
   - **Impact:** After prolonged offline/sleep periods, `attempts` remains elevated, delaying reconnect after wake.
   - **Fix:** Reset `attempts = 0` when the elapsed time since last attempt exceeds 120 seconds.

10. **No reproducible Windows CI build workflow**
    - **Location:** Missing `.github/workflows/build-companion.yml`
    - **Impact:** Local dev machine lacks `rustc`/`cargo`/MSVC; no automated way to produce and verify `Wakeup Companion Setup.exe`.
    - **Fix:** Add `.github/workflows/build-companion.yml` targeting `windows-latest` to run tests, build the Node 24 SEA sidecar, build the Tauri NSIS installer, generate SHA-256 checksums, and upload artifacts.

11. **Missing `process.kill` PID start-time verification on Windows**
    - **Location:** `wakeup-agent/index.js` (`stopProcessSafely`)
    - **Impact:** `stopProcessSafely` checks port ownership and process name, which is strong, and can also compare `startedAt` if passed to further guard against rapid PID reuse.
    - **Fix:** Support optional `expectedStartedAt` verification in `stopProcessSafely`.

### P2 — Important Quality Issues

12. **`machine-gateway/src/server.js` version mismatch (`1.0.0` vs `2.0.0`)**: Align service version metadata.
13. **Legacy `electron/` & `install.ps1` references**: Document `electron/` as deprecated legacy shell (zero `src/` imports).
14. **Next.js `MachineControlWidget` / `machineConnection.ts` test coverage**: Add unit tests for `machineProtocol` and `machineConnection` state transitions.

### P3 — Later Enhancements

15. **Signed auto-updater release publishing**: Provision `TAURI_SIGNING_PRIVATE_KEY` in GitHub Actions secrets and update `pubkey` + `endpoints` in `tauri.conf.json`.
16. **Code-signing Windows installer (`signtool` / EV or Azure Trusted Signing)** to eliminate SmartScreen warnings.

---

## 3. Capability Matrix

| Capability | Local Fallback | Cloud Gateway | User Permission / Guard | Security Boundary |
|---|---|---|---|---|
| `machine.snapshot` | Yes | Yes | Authenticated session + machine owner | Registered workspaces only; no raw `commandLine` |
| `ports.list` | Yes | Yes | Authenticated session + machine owner | Listening sockets only; `commandLine` omitted |
| `process.stop` | Yes | Yes | Explicit confirmation dialog | Re-verifies PID, port ownership, process name, protected PIDs |
| `workspace.list` | Yes | Yes | Authenticated session + machine owner | Explicit `workspaces.json` allowlist |
| `workspace.files` | Yes | Yes | Authenticated session + machine owner | Path traversal blocked; `.env`/keys/secrets excluded |
| `workspace.git_status` | Yes | Yes | Authenticated session + machine owner | Registered workspace roots only |
| `workspace.scripts` | Yes | Yes | Authenticated session + machine owner | Reads `package.json` scripts only |
| `workspace.run_script` | Yes | Yes | Explicit user click | `npm run <script>` validated against `package.json`; no shell interpolation |
| `app.launch` | Yes | Yes | Explicit user click | Strict allowlist (`VS Code`, `Cursor`, `Terminal`, `Docker Desktop`) |
| Arbitrary remote shell | **Disabled** | **Disabled** | N/A | Explicitly excluded from `MACHINE_CAPABILITIES` |
