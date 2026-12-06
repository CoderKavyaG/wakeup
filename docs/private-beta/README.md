# Wakeup Private Beta, Waitlist & Founder Control Center

Permanent engineering specification, security audit, and release checklist for transforming Wakeup into a controlled private-beta launch system.

## Key Parameters

- **Live Production URL:** `https://wakeup-pi.vercel.app/` (must remain untouched during local development)
- **Initial Administrator:** `codecraftkavya@gmail.com` (Google OAuth verified identity)
- **Creator X:** `@goelsahhab` (`https://x.com/goelsahhab`)
- **Initial Launch Mode:** `PRIVATE_BETA` (fail-closed)

## Document Index

1. [IMPLEMENTATION_CHECKLIST.md](./IMPLEMENTATION_CHECKLIST.md) — Live source-of-truth checklist with verification evidence.
2. [ARCHITECTURE.md](./ARCHITECTURE.md) — Access control, waitlist, email, launch-mode, and admin architecture.
3. [SECURITY_AUDIT.md](./SECURITY_AUDIT.md) — Phase 0 security audit of auth, routes, Machine Gateway, and caches.
4. [ROUTE_ACCESS_MATRIX.md](./ROUTE_ACCESS_MATRIX.md) — Complete inventory of all App Router pages and 65+ API routes.
5. [DATABASE_PLAN.md](./DATABASE_PLAN.md) — Additive Prisma models, indexes, constraints, and migration strategy.
6. [EMAIL_SPECIFICATION.md](./EMAIL_SPECIFICATION.md) — Resend integration, templates, webhooks, and suppression rules.
7. [ADMIN_DASHBOARD_SPECIFICATION.md](./ADMIN_DASHBOARD_SPECIFICATION.md) — `/admin` Founder Control Center requirements.
8. [TEST_MATRIX.md](./TEST_MATRIX.md) — Automated access, waitlist, email, admin, and regression test plan.
9. [PRODUCTION_READINESS.md](./PRODUCTION_READINESS.md) — Env var checklist, Neon migration runbook, rollback plan.
10. [PROGRESS_LOG.md](./PROGRESS_LOG.md) — Chronological engineering log of changes and test results.
11. [DECISIONS.md](./DECISIONS.md) — Architecture decisions and items requiring owner sign-off.
12. [ANALYTICS_ROADMAP.md](./ANALYTICS_ROADMAP.md) — Deferred PostHog specification and first-party metrics.
