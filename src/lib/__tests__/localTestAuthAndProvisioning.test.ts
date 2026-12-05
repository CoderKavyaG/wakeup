import test from "node:test";
import assert from "node:assert/strict";
import {
  isLocalTestAuthEnabled,
  verifyLocalTestCredentials,
} from "../localTestAuth";

const VALID_DEV_ENV = {
  NODE_ENV: "development",
  WAKEUP_ENABLE_LOCAL_TEST_AUTH: "true",
  WAKEUP_TEST_USER_EMAIL: "coderkavyag@wakeup.test",
  WAKEUP_TEST_USER_PASSWORD: "synthetic-test-password-at-least-16-chars",
  WAKEUP_TEST_USER_LABEL: "coderkavyag",
};

test("isLocalTestAuthEnabled is strictly disabled in production and Vercel Preview", () => {
  assert.equal(
    isLocalTestAuthEnabled({ ...VALID_DEV_ENV, NODE_ENV: "production" }),
    false
  );
  assert.equal(
    isLocalTestAuthEnabled({ ...VALID_DEV_ENV, VERCEL_ENV: "preview" }),
    false
  );
  assert.equal(
    isLocalTestAuthEnabled({ ...VALID_DEV_ENV, VERCEL_ENV: "production" }),
    false
  );
  assert.equal(
    isLocalTestAuthEnabled({ ...VALID_DEV_ENV, VERCEL: "1" }),
    false
  );
  assert.equal(
    isLocalTestAuthEnabled({
      ...VALID_DEV_ENV,
      WAKEUP_ENABLE_LOCAL_TEST_AUTH: "false",
    }),
    false
  );
  assert.equal(
    isLocalTestAuthEnabled({
      ...VALID_DEV_ENV,
      WAKEUP_TEST_USER_PASSWORD: "short",
    }),
    false
  );
  assert.equal(isLocalTestAuthEnabled(VALID_DEV_ENV), true);
});

test("verifyLocalTestCredentials enforces exact match and rejects invalid credentials", () => {
  assert.equal(
    verifyLocalTestCredentials(
      "coderkavyag@wakeup.test",
      "wrong-password",
      VALID_DEV_ENV
    ),
    null
  );
  assert.equal(
    verifyLocalTestCredentials(
      "other@wakeup.test",
      VALID_DEV_ENV.WAKEUP_TEST_USER_PASSWORD,
      VALID_DEV_ENV
    ),
    null
  );

  const ok = verifyLocalTestCredentials(
    "  CoderKavyaG@wakeup.test ",
    VALID_DEV_ENV.WAKEUP_TEST_USER_PASSWORD,
    VALID_DEV_ENV
  );
  assert.ok(ok);
  assert.equal(ok.email, "coderkavyag@wakeup.test");
  assert.equal(ok.label, "coderkavyag");
});
