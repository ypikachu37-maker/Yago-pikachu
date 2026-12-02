import test from "node:test";
import assert from "node:assert/strict";
import { rollbackInvitedIdentity } from "../src/lib/auth/rollback-invited-identity.mjs";

function mockAdmin(failAt = null) {
  const calls = [];
  const admin = {
    from(table) {
      return {
        delete() {
          return {
            async eq(column, value) {
              calls.push({ step: table, column, value });
              return { error: failAt === table ? { message: table + " cleanup failed" } : null };
            }
          };
        }
      };
    },
    auth: { admin: { async deleteUser(id) {
      calls.push({ step: "auth.users", value: id });
      return { error: failAt === "auth.users" ? { message: "Auth cleanup failed" } : null };
    } } }
  };
  return { admin, calls };
}

test("compensates all database rows and the Auth identity after a failed staff invitation", async () => {
  const { admin, calls } = mockAdmin();
  const failures = await rollbackInvitedIdentity(admin, "auth-1", { removeBarber: true });
  assert.deepEqual(failures, []);
  assert.deepEqual(calls.map(x => x.step), ["user_invitations", "barbers", "profiles", "auth.users"]);
});

test("continues cleanup and reports failures instead of silently leaving an Auth identity", async () => {
  const { admin, calls } = mockAdmin("profiles");
  const failures = await rollbackInvitedIdentity(admin, "auth-2", { removeBarber: false });
  assert.deepEqual(calls.map(x => x.step), ["user_invitations", "profiles", "auth.users"]);
  assert.deepEqual(failures, [{ step: "profiles", message: "profiles cleanup failed" }]);
});

test("reports an Auth deletion failure explicitly", async () => {
  const { admin } = mockAdmin("auth.users");
  const failures = await rollbackInvitedIdentity(admin, "auth-3");
  assert.deepEqual(failures, [{ step: "auth.users", message: "Auth cleanup failed" }]);
});
