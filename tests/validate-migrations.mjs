/**
 * Isolated Two-Scenario Prisma Migration Validator
 *
 * Refuses to execute unless:
 *   ISOLATED_TEST_DATABASE_URL is explicitly set
 *   ISOLATED_TEST_DB_CONFIRM=<host>/<dbname> matches the parsed URL
 *   Host is NOT a known production endpoint (blocks ep-bitter-star unless explicitly staging)
 *
 * Scenarios:
 *   A — Fresh empty database: applies all 3 migrations in order, verifies tables/FKs/indexes.
 *   B — Pre-security schema upgrade: applies baseline + ai_mode, seeds multi-tenant users,
 *       projects, orphaned Task.projectId, SavedTrend, and Commit, applies security migration,
 *       and verifies orphan cleanup, composite uniqueness, and FK enforcement.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import pg from "pg";

const DB_URL = process.env.ISOLATED_TEST_DATABASE_URL?.trim();
const DB_CONFIRM = process.env.ISOLATED_TEST_DB_CONFIRM?.trim();

function validateIsolatedDatabaseUrl() {
  if (!DB_URL) return null;
  const parsed = new URL(DB_URL);
  const dbName = parsed.pathname.replace(/^\//, "");
  const expectedConfirm = `${parsed.hostname}/${dbName}`;
  if (parsed.hostname.includes("ep-bitter-star")) {
    throw new Error("Refusing to run migration validation against production Neon host.");
  }
  if (!DB_CONFIRM || DB_CONFIRM !== expectedConfirm) {
    throw new Error(
      `ISOLATED_TEST_DB_CONFIRM (${DB_CONFIRM || "unset"}) must match ${expectedConfirm}.`
    );
  }
  return DB_URL;
}

const VALIDATED_DB_URL = validateIsolatedDatabaseUrl();
const MIGRATIONS_DIR = path.resolve(process.cwd(), "prisma/migrations");
const M1_BASELINE = fs.readFileSync(
  path.join(MIGRATIONS_DIR, "20261203000000_baseline/migration.sql"),
  "utf8"
);
const M2_AI_BACKFILL = fs.readFileSync(
  path.join(MIGRATIONS_DIR, "20261203000001_backfill_ai_mode/migration.sql"),
  "utf8"
);
const M3_SECURITY = fs.readFileSync(
  path.join(MIGRATIONS_DIR, "20261204000001_security_and_multitenant_integrity/migration.sql"),
  "utf8"
);

async function resetIsolatedPublicSchema(client) {
  await client.query("DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;");
}

test("Static migration chain integrity check (always runs)", () => {
  assert.ok(M1_BASELINE.includes('CREATE TABLE "Project"'));
  assert.ok(M1_BASELINE.includes('CREATE TABLE "Task"'));
  assert.ok(M2_AI_BACKFILL.includes(`SET "aiMode" = 'byok'`));
  assert.ok(M3_SECURITY.includes('CREATE TABLE "TelegramLinkToken"'));
  assert.ok(M3_SECURITY.includes('CREATE UNIQUE INDEX "SavedTrend_userId_url_key" ON "SavedTrend"("userId", "url")'));
  assert.ok(M3_SECURITY.includes('CREATE UNIQUE INDEX "Commit_projectId_sha_key" ON "Commit"("projectId", "sha")'));
  assert.ok(M3_SECURITY.includes('ADD CONSTRAINT "Task_projectId_fkey"'));
});

test("Scenario A — Fresh empty PostgreSQL database applies full migration chain", {
  skip: !VALIDATED_DB_URL,
}, async () => {
  const client = new pg.Client({ connectionString: VALIDATED_DB_URL });
  await client.connect();
  try {
    await resetIsolatedPublicSchema(client);
    await client.query(M1_BASELINE);
    await client.query(M2_AI_BACKFILL);
    await client.query(M3_SECURITY);

    const tables = await client.query(
      `SELECT tablename FROM pg_tables WHERE schemaname = 'public'`
    );
    const names = new Set(tables.rows.map((r) => r.tablename));
    for (const t of ["User", "Project", "Task", "Commit", "SavedTrend", "TelegramLinkToken"]) {
      assert.ok(names.has(t), `Missing table ${t}`);
    }

    const constraints = await client.query(
      `SELECT conname FROM pg_constraint WHERE conname IN ('Task_projectId_fkey', 'TelegramLinkToken_userId_fkey')`
    );
    assert.equal(constraints.rowCount, 2);
  } finally {
    await client.end();
  }
});

test("Scenario B — Existing pre-security schema upgrades cleanly with orphans and multi-tenant data", {
  skip: !VALIDATED_DB_URL,
}, async () => {
  const client = new pg.Client({ connectionString: VALIDATED_DB_URL });
  await client.connect();
  try {
    await resetIsolatedPublicSchema(client);
    await client.query(M1_BASELINE);
    await client.query(M2_AI_BACKFILL);

    // Seed pre-security multi-tenant rows + orphaned Task.projectId (permitted before FK)
    await client.query(`
      INSERT INTO "User" ("id", "email", "aiMode") VALUES
        ('u1', 'u1@example.test', 'none'),
        ('u2', 'u2@example.test', 'none');
      INSERT INTO "Project" ("id", "name", "userId", "updatedAt") VALUES
        ('p1', 'Repo Alpha', 'u1', NOW()),
        ('p2', 'Repo Alpha Copy', 'u2', NOW());
      INSERT INTO "Task" ("id", "title", "projectId", "userId", "updatedAt") VALUES
        ('t_valid', 'Valid Task', 'p1', 'u1', NOW()),
        ('t_orphan', 'Orphan Task', 'deleted-proj-999', 'u1', NOW());
      INSERT INTO "SavedTrend" ("userId", "title", "url", "source") VALUES
        ('u1', 'Trend', 'https://example.test/post/1', 'devto');
      INSERT INTO "Commit" ("id", "repoName", "sha", "message", "date", "projectId") VALUES
        ('c1', 'org/repo', 'abc123sha', 'init', NOW(), 'p1');
    `);

    await client.query("BEGIN");
    await client.query(M3_SECURITY);
    await client.query("COMMIT");

    // Verify orphan nullified while valid task preserved
    const tasks = await client.query(`SELECT id, "projectId" FROM "Task" ORDER BY id`);
    const taskMap = Object.fromEntries(tasks.rows.map((r) => [r.id, r.projectId]));
    assert.equal(taskMap.t_orphan, null);
    assert.equal(taskMap.t_valid, "p1");

    // Verify composite uniqueness allows same URL for u2 & same SHA for p2
    await client.query(`
      INSERT INTO "SavedTrend" ("userId", "title", "url", "source")
      VALUES ('u2', 'Trend', 'https://example.test/post/1', 'devto');
      INSERT INTO "Commit" ("id", "repoName", "sha", "message", "date", "projectId")
      VALUES ('c2', 'org/repo', 'abc123sha', 'init', NOW(), 'p2');
    `);

    // Verify FK rejects new invalid Task.projectId after migration
    await assert.rejects(
      () =>
        client.query(`
          INSERT INTO "Task" ("id", "title", "projectId", "userId", "updatedAt")
          VALUES ('t_bad', 'Bad FK', 'nonexistent', 'u1', NOW())
        `),
      (err) => err.code === "23503"
    );
  } finally {
    await client.end();
  }
});
