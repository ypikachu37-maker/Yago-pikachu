import test from "node:test";
import assert from "node:assert/strict";
import { isInvitationEligible } from "../src/lib/auth/invitation-eligibility.mjs";

const now = new Date("2026-12-02T12:00:00.000Z");
const user = { id: "auth-123", email: "staff@example.test" };
const invitation = {
  id: "invite-123",
  auth_user_id: "auth-123",
  email: "Staff@Example.Test",
  status: "pending",
  expires_at: "2026-12-09T12:00:00.000Z",
};

test("accepts a pending, unexpired invitation for the same Auth identity and email", () => {
  assert.equal(isInvitationEligible({ invitation, user, now }), true);
});

test("rejects expired invitations", () => {
  assert.equal(isInvitationEligible({
    invitation: { ...invitation, expires_at: "2026-12-02T11:59:59.000Z" }, user, now
  }), false);
});

test("rejects revoked or cancelled invitations", () => {
  assert.equal(isInvitationEligible({
    invitation: { ...invitation, status: "revoked" }, user, now
  }), false);
});

test("rejects invitations belonging to a different email", () => {
  assert.equal(isInvitationEligible({
    invitation: { ...invitation, email: "attacker@example.test" }, user, now
  }), false);
});

test("rejects invitations bound to a different Auth identity", () => {
  assert.equal(isInvitationEligible({
    invitation: { ...invitation, auth_user_id: "another-auth-id" }, user, now
  }), false);
});
