import test from "node:test";
import assert from "node:assert/strict";
import { readAdminCredentialsFromEnv } from "../lib/admin/ensure-admin.ts";

test("admin credentials come from environment variables", () => {
  const creds = readAdminCredentialsFromEnv({
    ADMIN_EMAIL: "Admin@Example.com",
    ADMIN_PASSWORD: "SafePass1234",
    ADMIN_NAME: "Parent",
  });
  assert.equal(creds.email, "admin@example.com");
  assert.equal(creds.name, "Parent");
  assert.equal(creds.password, "SafePass1234");
});

test("missing admin email or a weak password is rejected", () => {
  assert.throws(
    () => readAdminCredentialsFromEnv({ ADMIN_PASSWORD: "SafePass1234" }),
    /ADMIN_EMAIL/
  );
  assert.throws(
    () =>
      readAdminCredentialsFromEnv({
        ADMIN_EMAIL: "admin@example.com",
        ADMIN_PASSWORD: "short",
      }),
    /ADMIN_PASSWORD/
  );
});

test("credential errors never include the password value", () => {
  try {
    readAdminCredentialsFromEnv({
      ADMIN_EMAIL: "admin@example.com",
      ADMIN_PASSWORD: "noletters",
    });
    assert.fail("expected rejection");
  } catch (error) {
    assert.equal(String(error.message).includes("noletters"), false);
  }
});
