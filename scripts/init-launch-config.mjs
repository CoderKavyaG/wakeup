#!/usr/bin/env node
/**
 * Safe, Idempotent Global LaunchConfig Initializer CLI
 *
 * Requires explicit confirmation of target database:
 *   LAUNCH_INIT_DB_CONFIRM=<host>/<dbname>
 *   optional: --dry-run (checks state only, performs no writes)
 *
 * Never overwrites an existing 'global' LaunchConfig row or resets emergencyPaused.
 */
import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";
import pg from "pg";

const envLocalPath = path.resolve(process.cwd(), ".env.local");
if (fs.existsSync(envLocalPath)) {
  dotenv.config({ path: envLocalPath, override: false });
}
dotenv.config({ override: false });

const DRY_RUN = process.argv.includes("--dry-run");
const DB_URL = process.env.DATABASE_URL?.trim();
if (!DB_URL) {
  console.error("DATABASE_URL is required.");
  process.exit(1);
}

const parsed = new URL(DB_URL);
const dbName = parsed.pathname.replace(/^\//, "");
const targetId = `${parsed.hostname}/${dbName}`;
const confirm = process.env.LAUNCH_INIT_DB_CONFIRM?.trim();

if (confirm !== targetId) {
  console.error(
    `Refusing to run: set LAUNCH_INIT_DB_CONFIRM="${targetId}" to confirm target database.`
  );
  process.exit(1);
}

async function main() {
  const client = new pg.Client({ connectionString: DB_URL });
  await client.connect();
  try {
    const countRes = await client.query('SELECT COUNT(*)::int AS cnt FROM "LaunchConfig"');
    const existingRes = await client.query(
      'SELECT id, mode, "emergencyPaused", "updatedAt" FROM "LaunchConfig" ORDER BY id'
    );
    console.log("Target:", targetId);
    console.log("Existing row count:", countRes.rows[0].cnt);
    console.log("Existing rows:", JSON.stringify(existingRes.rows));

    if (countRes.rows[0].cnt > 1) {
      throw new Error("Unexpected multiple LaunchConfig rows detected; inspect manually before continuing.");
    }

    if (DRY_RUN) {
      console.log("Dry-run complete. No changes written.");
      return;
    }

    await client.query("BEGIN");
    const insertRes = await client.query(
      `INSERT INTO "LaunchConfig" ("id", "mode", "emergencyPaused", "updatedAt", "createdAt")
       VALUES ('global', 'PRIVATE_BETA', false, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
       ON CONFLICT ("id") DO NOTHING
       RETURNING id, mode, "emergencyPaused", "updatedAt"`
    );

    const created = insertRes.rows.length === 1;
    if (created) {
      await client.query(
        `INSERT INTO "AdminAuditLog" ("id", "actorUserId", "actorEmail", "action", "targetType", "targetId", "summary", "metadata", "createdAt")
         VALUES ($1, 'system-cli', 'ops@wakeup.local', 'LAUNCH_CONFIG_INITIALIZED', 'LaunchConfig', 'global', 'Initialized global LaunchConfig (mode=PRIVATE_BETA, emergencyPaused=false)', $2::jsonb, CURRENT_TIMESTAMP)`,
        [
          `lcfg_${Date.now()}`,
          JSON.stringify({ next: insertRes.rows[0] }),
        ]
      );
    }
    await client.query("COMMIT");

    const verifyRes = await client.query(
      'SELECT id, mode, "emergencyPaused", "updatedAt" FROM "LaunchConfig" WHERE id = \'global\''
    );
    console.log("Created new row:", created);
    console.log("Verified persisted row:", JSON.stringify(verifyRes.rows));
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error("LaunchConfig init failed:", err.message);
  process.exit(1);
});
