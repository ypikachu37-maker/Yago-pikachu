import test from "node:test";
import assert from "node:assert/strict";
import { completeInvitationAcceptance } from "../src/lib/auth/complete-invitation-acceptance.mjs";

function makeClient({ rpcError = null, profile = { is_active: true }, profileError = null } = {}) {
  const calls = [];
  const client = {
    rpc: async (...args) => {
      calls.push(["rpc", ...args]);
      return { data: { status: "accepted" }, error: rpcError };
    },
    from: (table) => {
      calls.push(["from", table]);
      return {
        select: (columns) => {
          calls.push(["select", columns]);
          return {
            eq: (column, value) => {
              calls.push(["eq", column, value]);
              return {
                maybeSingle: async () => ({ data: profile, error: profileError }),
              };
            },
          };
        },
      };
    },
  };
  return { client, calls };
}

test("accepts an eligible invitation through the authenticated RPC", async () => {
  const { client, calls } = makeClient();
  assert.deepEqual(await completeInvitationAcceptance(client, "user-1"), { status: "active" });
  assert.deepEqual(calls[0], ["rpc", "accept_user_invitation"]);
  assert.deepEqual(calls.slice(1), [
    ["from", "profiles"],
    ["select", "is_active"],
    ["eq", "id", "user-1"],
  ]);
});

test("keeps privileged invitations pending independent approval", async () => {
  const { client } = makeClient({ profile: { is_active: false } });
  assert.deepEqual(await completeInvitationAcceptance(client, "user-2"), { status: "pending_approval" });
});

test("fails closed when the RPC rejects acceptance, including audit failures", async () => {
  const { client, calls } = makeClient({ rpcError: new Error("audit insert failed") });
  assert.deepEqual(await completeInvitationAcceptance(client, "user-3"), {
    status: "error",
    reason: "acceptance_failed",
  });
  assert.equal(calls.length, 1, "profile must not be read after a failed atomic RPC");
});

test("fails closed when the profile read fails", async () => {
  const { client } = makeClient({ profileError: new Error("read failed") });
  assert.deepEqual(await completeInvitationAcceptance(client, "user-4"), {
    status: "error",
    reason: "profile_unavailable",
  });
});

test("fails closed when no profile exists after acceptance", async () => {
  const { client } = makeClient({ profile: null });
  assert.deepEqual(await completeInvitationAcceptance(client, "user-5"), {
    status: "error",
    reason: "profile_unavailable",
  });
});

test("rejects missing authenticated context without calling the RPC", async () => {
  const { client, calls } = makeClient();
  assert.deepEqual(await completeInvitationAcceptance(client, ""), {
    status: "error",
    reason: "invalid_context",
  });
  assert.equal(calls.length, 0);
});
