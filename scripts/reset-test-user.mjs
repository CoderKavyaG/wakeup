#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import dotenv from "dotenv";
import pg from "pg";

const envLocalPath = path.resolve(process.cwd(), ".env.local");
if (fs.existsSync(envLocalPath)) {
  dotenv.config({ path: envLocalPath, override: true });
}
dotenv.config({ override: false });

const args = new Set(process.argv.slice(2));

if (!args.has("--confirm")) {
  console.error(
    "Refusing to run: pass --confirm to reset the isolated local test user."
  );
  process.exit(1);
}

if (
  process.env.NODE_ENV === "production" ||
  process.env.VERCEL === "1" ||
  process.env.VERCEL_ENV === "production" ||
  process.env.VERCEL_ENV === "preview"
) {
  console.error(
    "Refusing to run: test-user:reset is strictly forbidden in production or Vercel environments."
  );
  process.exit(1);
}

const dbUrl = process.env.DATABASE_URL?.trim();
if (!dbUrl) {
  console.error("Refusing to run: DATABASE_URL is not configured.");
  process.exit(1);
}

let parsedUrl;
try {
  parsedUrl = new URL(dbUrl);
} catch {
  console.error("Refusing to run: DATABASE_URL is not a valid URL.");
  process.exit(1);
}

const allowedHosts = new Set(["127.0.0.1", "localhost"]);
if (
  !allowedHosts.has(parsedUrl.hostname) ||
  parsedUrl.hostname.includes("ep-bitter-star")
) {
  console.error(
    `Refusing to run against non-local database host (${parsedUrl.hostname}). Only 127.0.0.1 or localhost is permitted.`
  );
  process.exit(1);
}

const testEmail = process.env.WAKEUP_TEST_USER_EMAIL?.trim().toLowerCase();
const testLabel = process.env.WAKEUP_TEST_USER_LABEL?.trim() || "coderkavyag";
if (!testEmail || (!testEmail.endsWith(".test") && !testEmail.endsWith(".local"))) {
  console.error(
    "Refusing to run: WAKEUP_TEST_USER_EMAIL must be set and end with .test or .local."
  );
  process.exit(1);
}

const seedFixtures = args.has("--seed");

async function main() {
  const client = new pg.Client({ connectionString: dbUrl });
  await client.connect();

  try {
    await client.query("BEGIN");

    const existing = await client.query(
      'SELECT id, email FROM "User" WHERE email = $1',
      [testEmail]
    );

    let deletedUsers = 0;
    let deletedPairingTokens = 0;

    if (existing.rows.length > 0) {
      const oldUserId = existing.rows[0].id;
      const tokenRes = await client.query(
        'DELETE FROM "MachinePairingToken" WHERE "ownerUserId" = $1',
        [oldUserId]
      );
      deletedPairingTokens = tokenRes.rowCount || 0;

      const userDelRes = await client.query('DELETE FROM "User" WHERE id = $1', [
        oldUserId,
      ]);
      deletedUsers = userDelRes.rowCount || 0;
    }

    const newUserId = `test_${crypto.randomBytes(12).toString("hex")}`;
    await client.query(
      `INSERT INTO "LaunchConfig" (id, mode, "emergencyPaused", "updatedAt")
       VALUES ('global', 'PRIVATE_BETA', false, NOW())
       ON CONFLICT (id) DO NOTHING`
    );

    await client.query(
      `INSERT INTO "User" (
        id, email, name, avatar, role, "accessStatus", "approvedAt", "aiMode", "aiProviderPreference", "aiAllowWorkspaceCode"
      ) VALUES ($1, $2, $3, $4, 'user', 'ACTIVE', NOW(), 'none', 'auto', false)`,
      [newUserId, testEmail, testLabel, ""]
    );

    let seededProjects = 0;
    let seededTasks = 0;
    let seededNotes = 0;

    if (seedFixtures) {
      const projectId = crypto.randomUUID();
      await client.query(
        `INSERT INTO "Project" (id, name, description, status, workspace, type, priority, "userId", "updatedAt")
         VALUES ($1, $2, $3, 'active', 'main', 'code', 'medium', $4, NOW())`,
        [
          projectId,
          "Synthetic Test Project",
          "Deterministic fixture created by test-user:reset --seed",
          newUserId,
        ]
      );
      seededProjects = 1;

      const taskId = crypto.randomUUID();
      await client.query(
        `INSERT INTO "Task" (id, title, completed, priority, "projectId", "userId", source, "updatedAt")
         VALUES ($1, $2, false, 'medium', $3, $4, 'manual', NOW())`,
        [taskId, "Verify isolated test workspace", projectId, newUserId]
      );
      seededTasks = 1;

      const noteId = crypto.randomUUID();
      await client.query(
        `INSERT INTO "Note" (id, content, "projectId", "userId", source)
         VALUES ($1, $2, $3, $4, 'manual')`,
        [noteId, "Synthetic capture note for isolated test user", projectId, newUserId]
      );
      seededNotes = 1;
    }

    await client.query("COMMIT");

    console.log(
      JSON.stringify(
        {
          ok: true,
          databaseHost: parsedUrl.hostname,
          databaseName: parsedUrl.pathname.replace(/^\//, ""),
          testEmail,
          deletedUsers,
          deletedPairingTokens,
          createdUserId: newUserId,
          defaults: {
            aiMode: "none",
            aiProviderPreference: "auto",
            aiAllowWorkspaceCode: false,
          },
          seeded: {
            projects: seededProjects,
            tasks: seededTasks,
            notes: seededNotes,
          },
        },
        null,
        2
      )
    );
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error("test-user:reset failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
