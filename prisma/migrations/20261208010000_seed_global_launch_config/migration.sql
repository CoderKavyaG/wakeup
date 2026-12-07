-- Idempotent initialization of canonical global LaunchConfig record.
-- Creates the row only when missing; never overwrites an existing admin configuration
-- or emergencyPaused flag, and is safe across concurrent executions.
INSERT INTO "LaunchConfig" ("id", "mode", "emergencyPaused", "updatedAt", "createdAt")
VALUES ('global', 'PRIVATE_BETA', false, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("id") DO NOTHING;
