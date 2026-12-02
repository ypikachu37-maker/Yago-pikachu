import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const url = process.env.SUPABASE_URL;
const anonKey = process.env.SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !anonKey || !serviceKey) {
  throw new Error("Local Supabase URL, anon key and service-role key are required.");
}

const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
const anonymous = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
const email = `phase1-blocked-${randomUUID()}@test.invalid`;
const password = `LocalOnly-${randomUUID()}-Aa9!`;
let userId;

try {
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: "Phase 1 blocked-account test" },
  });
  if (error) throw error;
  assert.ok(data.user?.id, "local Auth should create the disposable test identity");
  userId = data.user.id;

  const { error: banError } = await admin.auth.admin.updateUserById(userId, { ban_duration: "876000h" });
  if (banError) throw banError;

  const { data: signInData, error: signInError } = await anonymous.auth.signInWithPassword({ email, password });
  assert.ok(signInError, "a banned identity must not obtain a password session");
  assert.match(signInError.message, /ban/i, "Auth should reject the sign-in specifically because the identity is banned");
  assert.equal(signInData.session, null, "a banned identity must not receive a session");

  console.log("PASS: Supabase Auth rejects password sign-in for a banned local test identity.");
} finally {
  if (userId) {
    const { error } = await admin.auth.admin.deleteUser(userId);
    if (error) throw new Error("Could not clean up the disposable local Auth test identity: " + error.message);
  }
}
