# Wakeup Machine Gateway

Persistent WebSocket relay connecting Wakeup's Next.js/Vercel web app to each user's local **Wakeup Companion**.

## Environment Variables

- `PORT`: Listening port (default `8080`, Railway sets this automatically).
- `WAKEUP_API_URL`: Base URL of the Wakeup Next.js app (e.g., `https://wakeup.sh`).
- `GATEWAY_INTERNAL_SECRET`: Shared 32+ byte secret matching `GATEWAY_INTERNAL_SECRET` in Wakeup's Next.js environment.

## Security Model

1. **Ed25519 Device Challenge-Response:** On `/ws` connect, the Gateway sends a 32-byte random `nonce`. The companion signs it with its OS-protected private key; the Gateway verifies the signature against the `Machine.publicKey` stored in Wakeup's registry and rejects revoked devices (`4403`).
2. **Internal Auth:** `/internal/*` endpoints require `x-gateway-secret` checked with `crypto.timingSafeEqual`.
3. **Capability Allowlist & TTL:** Only allowlisted capabilities (`machine.snapshot`, `ports.list`, `processes.stop`, etc.) are routed, with explicit `expiresAt` expiration. No cloud-relayed shell or arbitrary command execution is permitted.

## Deploy on Railway

1. Create a new Railway service from `machine-gateway/` (uses `Dockerfile` + `railway.json`).
2. Set `WAKEUP_API_URL` and `GATEWAY_INTERNAL_SECRET`.
3. Set `MACHINE_GATEWAY_URL` and `GATEWAY_INTERNAL_SECRET` in Vercel/Next.js env vars.
