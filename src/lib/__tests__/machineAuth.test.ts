import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  canExecuteMachineCapability,
  filterAuthorizedCapabilities,
  validateEd25519PublicKeyPem,
} from "../machineAuth";

test("canExecuteMachineCapability does NOT expand machine.snapshot to privileged capabilities", () => {
  const readOnlyCaps = ["machine.snapshot", "machine.health", "ports.list"];

  assert.equal(canExecuteMachineCapability(readOnlyCaps, "machine.snapshot"), true);
  assert.equal(canExecuteMachineCapability(readOnlyCaps, "ports.list"), true);
  assert.equal(canExecuteMachineCapability(readOnlyCaps, "processes.stop"), false);
  assert.equal(canExecuteMachineCapability(readOnlyCaps, "workspace.writeContext"), false);
  assert.equal(canExecuteMachineCapability(readOnlyCaps, "workspace.launchScript"), false);
  assert.equal(canExecuteMachineCapability(readOnlyCaps, "workspace.register"), false);
  assert.equal(canExecuteMachineCapability(readOnlyCaps, "terminal.exec"), false);
});

test("filterAuthorizedCapabilities deduplicates and drops unknown capabilities", () => {
  const filtered = filterAuthorizedCapabilities([
    "machine.snapshot",
    "machine.snapshot",
    "terminal.exec",
    "__proto__",
    "ports.list",
  ]);
  assert.deepEqual(filtered, ["machine.snapshot", "ports.list"]);
});

test("validateEd25519PublicKeyPem accepts valid Ed25519 SPKI and rejects fake or RSA keys", () => {
  const ed = crypto.generateKeyPairSync("ed25519", {
    publicKeyEncoding: { type: "spki", format: "pem" },
  });
  const ok = validateEd25519PublicKeyPem(ed.publicKey);
  assert.equal(ok.ok, true);

  const fake = validateEd25519PublicKeyPem("-----BEGIN PUBLIC KEY-----\nnot-valid-base64-key\n-----END PUBLIC KEY-----");
  assert.equal(fake.ok, false);

  const x448 = crypto.generateKeyPairSync("x448", {
    publicKeyEncoding: { type: "spki", format: "pem" },
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
  });
  const nonEd = validateEd25519PublicKeyPem(x448.publicKey);
  assert.equal(nonEd.ok, false);
});

test("Machine route handlers do not contain snapshot capability expansion or silent revoke swallow", () => {
  const commandRoute = fs.readFileSync(
    path.join(process.cwd(), "src/app/api/machines/[id]/command/route.ts"),
    "utf8"
  );
  const verifyRoute = fs.readFileSync(
    path.join(process.cwd(), "src/app/api/machines/internal/verify/route.ts"),
    "utf8"
  );
  const revokeRoute = fs.readFileSync(
    path.join(process.cwd(), "src/app/api/machines/[id]/revoke/route.ts"),
    "utf8"
  );

  assert.equal(commandRoute.includes('.includes("machine.snapshot")'), false);
  assert.equal(verifyRoute.includes('.includes("machine.snapshot")'), false);
  assert.equal(revokeRoute.includes(".catch(() => {})"), false);
  assert.equal(revokeRoute.includes("gateway_revoke_failed"), true);
});
