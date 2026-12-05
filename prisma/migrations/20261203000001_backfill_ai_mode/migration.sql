-- Deterministic, idempotent backfill for users who already had encrypted AI keys
-- prior to the No-AI + BYOK migration. Users without keys remain in 'none' (No-AI).
-- Because baseline + this migration are tracked in _prisma_migrations, it runs at most once.
UPDATE "User"
SET "aiMode" = 'byok'
WHERE "aiMode" = 'none'
  AND ("groqApiKey" IS NOT NULL OR "openrouterApiKey" IS NOT NULL);
