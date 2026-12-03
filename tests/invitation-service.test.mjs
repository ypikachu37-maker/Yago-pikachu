import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  createStaffInvitation,
  InvitationAlreadyPendingError,
} from "../src/lib/auth/invitation-service.mjs";

function mockAdmin({ failAt = null, rollbackFailAt = null } = {}) {
  const state = { reservations: [], profiles: [], barbers: [], audit: [], authUsers: [], calls: [] };
  let nextId = 0;

  function failure(step) {
    return failAt === step ? { message: step + " failed", code: "TEST_FAILURE" } : null;
  }

  const admin = {
    from(table) {
      return {
        insert(payload) {
          const execute = async () => {
            state.calls.push(table + ":insert");
            if (failure(table + ":insert")) return { data: null, error: failure(table + ":insert") };
            if (table === "user_invitations") {
              const email = payload.email.toLowerCase();
              if (state.reservations.some((row) => row.email === email && row.status === "pending")) {
                return { data: null, error: { code: "23505", message: "duplicate pending email" } };
              }
              const row = { ...payload, id: "inv-" + (++nextId) };
              state.reservations.push(row);
              return { data: row, error: null };
            }
            if (table === "access_audit_logs") {
              state.audit.push(payload);
              return { data: payload, error: null };
            }
            return { data: payload, error: null };
          };
          return {
            select() { return { single: execute }; },
            then(resolve, reject) { return execute().then(resolve, reject); },
          };
        },
        update(payload) {
          const filters = [];
          const builder = {
            eq(column, value) { filters.push([column, value]); return builder; },
            is(column, value) { filters.push([column, value]); return builder; },
            select() {
              return {
                maybeSingle: async () => {
                  const step = table + ":update";
                  state.calls.push(step);
                  if (failure(step)) return { data: null, error: failure(step) };
                  const rows = table === "user_invitations" ? state.reservations : state.profiles;
                  const row = rows.find((item) => filters.every(([key, value]) => item[key] === value));
                  if (!row) return { data: null, error: null };
                  Object.assign(row, payload);
                  return { data: { id: row.id ?? row.userId }, error: null };
                },
              };
            },
          };
          return builder;
        },
        upsert(payload) {
          state.calls.push(table + ":upsert");
          const error = failure(table + ":upsert");
          if (error) return Promise.resolve({ error });
          state.barbers.push(payload);
          return Promise.resolve({ error: null });
        },
        delete() {
          const builder = {
            async eq(column, value) {
              const step = "rollback:" + table;
              state.calls.push(step);
              if (rollbackFailAt === table) return { error: { message: table + " rollback failed" } };
              const rows = table === "user_invitations" ? state.reservations
                : table === "barbers" ? state.barbers
                : table === "profiles" ? state.profiles : [];
              for (let i = rows.length - 1; i >= 0; i--) {
                if (rows[i][column] === value) rows.splice(i, 1);
              }
              return { error: null };
            },
          };
          return builder;
        },
      };
    },
    auth: {
      admin: {
        async inviteUserByEmail(email, options) {
          state.calls.push("auth:invite");
          const error = failure("auth:invite");
          if (error) return { data: null, error };
          const user = { id: "auth-" + (state.authUsers.length + 1), email };
          state.authUsers.push(user);
          state.profiles.push({ id: user.id });
          state.lastInviteOptions = options;
          return { data: { user }, error: null };
        },
        async deleteUser(id) {
          state.calls.push("rollback:auth.users");
          if (rollbackFailAt === "auth.users") return { error: { message: "Auth rollback failed" } };
          state.authUsers = state.authUsers.filter((user) => user.id !== id);
          return { error: null };
        },
      },
    },
  };
  return { admin, state };
}

const base = {
  email: " Barber@Test.Invalid ",
  fullName: "Barbeiro de Teste",
  role: "barber",
  invitedBy: "owner-test",
  redirectTo: "http://localhost:3000/auth/callback?next=/admin",
};

test("old barber-settings path and new user API both delegate to the shared compensated flow", async () => {
  const actions = await readFile(new URL("../src/app/admin/configuracoes/actions.ts", import.meta.url), "utf8");
  const route = await readFile(new URL("../src/app/api/admin/users/route.ts", import.meta.url), "utf8");
  assert.match(actions, /createStaffInvitation/);
  assert.match(route, /createStaffInvitation/);
  assert.match(actions, /role:"barber"/);
  assert.match(route, /InvitationAlreadyPendingError/);
});

test("creates one pending invitation, one inactive barber profile and one audit record", async () => {
  const { admin, state } = mockAdmin();
  const result = await createStaffInvitation({ admin, ...base });
  assert.equal(result.userId, "auth-1");
  assert.equal(state.reservations.length, 1);
  assert.equal(state.reservations[0].email, "barber@test.invalid");
  assert.equal(state.reservations[0].auth_user_id, "auth-1");
  assert.equal(state.profiles.length, 1);
  assert.equal(state.profiles[0].role, "barber");
  assert.equal(state.profiles[0].is_active, false);
  assert.equal(state.barbers.length, 1);
  assert.equal(state.audit.length, 1);
  assert.equal(state.authUsers.length, 1);
  assert.match(state.lastInviteOptions.redirectTo, /auth\/callback/);
});

test("new API roles use the same flow without creating barber rows", async () => {
  const { admin, state } = mockAdmin();
  await createStaffInvitation({ admin, ...base, role: "reception" });
  assert.equal(state.reservations.length, 1);
  assert.equal(state.profiles[0].role, "reception");
  assert.equal(state.barbers.length, 0);
});

test("rejects duplicate pending email before creating another Auth identity", async () => {
  const { admin, state } = mockAdmin();
  await createStaffInvitation({ admin, ...base });
  await assert.rejects(
    createStaffInvitation({ admin, ...base, email: "BARBER@test.invalid" }),
    InvitationAlreadyPendingError,
  );
  assert.equal(state.authUsers.length, 1);
  assert.equal(state.reservations.length, 1);
  assert.equal(state.barbers.length, 1);
});

test("concurrent repeated requests for the same email produce exactly one invitation", async () => {
  const { admin, state } = mockAdmin();
  const results = await Promise.allSettled([
    createStaffInvitation({ admin, ...base }),
    createStaffInvitation({ admin, ...base }),
  ]);
  assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
  assert.equal(results.filter((result) => result.status === "rejected").length, 1);
  assert.equal(state.authUsers.length, 1);
  assert.equal(state.reservations.length, 1);
  assert.equal(state.barbers.length, 1);
  assert.equal(state.audit.length, 1);
});

for (const failAt of ["auth:invite", "user_invitations:update", "profiles:update", "barbers:upsert", "access_audit_logs:insert"]) {
  test("compensates all created records after failure at " + failAt, async () => {
    const { admin, state } = mockAdmin({ failAt });
    await assert.rejects(createStaffInvitation({ admin, ...base }), /compensada/);
    assert.equal(state.reservations.length, 0);
    assert.equal(state.profiles.length, 0);
    assert.equal(state.barbers.length, 0);
    assert.equal(state.authUsers.length, 0);
    assert.equal(state.audit.length, 0);
  });
}

test("reports incomplete compensation instead of hiding cleanup failures", async () => {
  const { admin, state } = mockAdmin({ failAt: "access_audit_logs:insert", rollbackFailAt: "auth.users" });
  await assert.rejects(
    createStaffInvitation({ admin, ...base }),
    /compensação ficou incompleta.*auth\.users/i,
  );
  assert.equal(state.authUsers.length, 1);
});

