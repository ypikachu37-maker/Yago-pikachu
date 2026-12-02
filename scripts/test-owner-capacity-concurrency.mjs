import { spawn } from "node:child_process";
import { promisify } from "node:util";

const databaseUrl = process.env.TEST_DATABASE_URL;
if (!databaseUrl) {
  console.error("TEST_DATABASE_URL is required; this test only targets the disposable local Supabase database.");
  process.exit(1);
}
const parsed = new URL(databaseUrl);
if (!["localhost", "127.0.0.1", "::1"].includes(parsed.hostname) || parsed.port !== "54322") {
  throw new Error("Refusing to run owner concurrency fixtures outside local Supabase at 127.0.0.1:54322.");
}

const ids = {
  owner: "61000000-0000-4000-8000-000000000001",
  inviteA: "61000000-0000-4000-8000-000000000002",
  inviteB: "61000000-0000-4000-8000-000000000003",
};

function psql(sql) {
  return new Promise((resolve, reject) => {
    const child = spawn("psql", [databaseUrl, "-X", "-qAt", "-v", "ON_ERROR_STOP=1", "-c", sql], {
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8").on("data", chunk => { stdout += chunk; });
    child.stderr.setEncoding("utf8").on("data", chunk => { stderr += chunk; });
    child.on("error", reject);
    child.on("close", code => resolve({ code, stdout: stdout.trim(), stderr: stderr.trim() }));
  });
}

const setup = `
insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  is_sso_user, is_anonymous
) values
  ('${ids.owner}','authenticated','authenticated','owner-concurrency@test.invalid','test-hash',now(),'{"provider":"email","providers":["email"]}','{"full_name":"Owner concurrency"}',now(),now(),false,false),
  ('${ids.inviteA}','authenticated','authenticated','owner-race-a@test.invalid','test-hash',now(),'{"provider":"email","providers":["email"]}','{"full_name":"Owner race A"}',now(),now(),false,false),
  ('${ids.inviteB}','authenticated','authenticated','owner-race-b@test.invalid','test-hash',now(),'{"provider":"email","providers":["email"]}','{"full_name":"Owner race B"}',now(),now(),false,false);
set role service_role;
select set_config('request.jwt.claims','{"role":"service_role","aal":"aal2"}',false);
update public.profiles set role='owner', is_active=true, deactivated_at=null where id='${ids.owner}';
`;
const prepared = await psql(setup);
if (prepared.code !== 0) throw new Error("Could not prepare local owner fixtures: " + prepared.stderr);

function invitationSql(userId, email) {
  return `
    set role service_role;
    select set_config('request.jwt.claims','{"role":"service_role","aal":"aal2"}',false);
    insert into public.user_invitations(email,intended_role,invited_by,auth_user_id,status,expires_at)
    values ('${email}','owner','${ids.owner}','${userId}','pending',now()+interval '1 day');
  `;
}

const attempts = await Promise.all([
  psql(invitationSql(ids.inviteA, "owner-race-a@test.invalid")),
  psql(invitationSql(ids.inviteB, "owner-race-b@test.invalid")),
]);
const successes = attempts.filter(item => item.code === 0).length;
const failures = attempts.filter(item => item.code !== 0).length;
if (successes !== 1 || failures !== 1) {
  throw new Error("Expected exactly one of two concurrent owner invitations to succeed. Results: " +
    JSON.stringify(attempts));
}
if (!attempts.some(item => item.stderr.includes("Limite máximo de dois proprietários"))) {
  throw new Error("The rejected concurrent invitation did not fail due to the owner capacity guard.");
}

const counts = await psql(`
  select
    (select count(*) from public.profiles where role='owner' and is_active)::text || ':' ||
    (select count(*) from public.user_invitations where intended_role='owner' and status='pending' and expires_at>now())::text;
`);
if (counts.code !== 0 || counts.stdout !== "1:1") {
  throw new Error("Owner capacity invariant failed after concurrent attempts. Expected active:pending=1:1; got " + counts.stdout);
}

console.log("PASS: two concurrent owner invitations were serialized; exactly one reservation was accepted.");
console.log("PASS: active owners plus pending owner invitations remained at the limit of two.");
