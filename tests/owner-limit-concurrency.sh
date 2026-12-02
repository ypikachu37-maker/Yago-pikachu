#!/usr/bin/env bash
set -euo pipefail

DB_URL="${SUPABASE_DB_URL:-postgresql://postgres:postgres@127.0.0.1:54322/postgres}"

cleanup() {
  psql "$DB_URL" -v ON_ERROR_STOP=1 >/dev/null 2>&1 <<'SQL' || true
drop trigger if exists zz_test_audit_owner_updates on public.profiles;
drop trigger if exists zz_test_delay_owner_updates on public.profiles;
drop function if exists public.test_audit_owner_updates();
drop function if exists public.test_delay_owner_updates();
drop table if exists public.test_owner_activation_audit;
alter table public.profiles disable trigger profiles_owner_limits;
delete from auth.users where email like 'owner-race-%@test.invalid';
alter table public.profiles enable trigger profiles_owner_limits;
SQL
}
trap cleanup EXIT

# Create exactly eleven disposable identities. UUID suffixes are hexadecimal,
# and every later lookup derives the same UUID from the same integer.
psql "$DB_URL" -v ON_ERROR_STOP=1 <<'SQL'
insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  is_sso_user, is_anonymous
)
select
  ('10000000-0000-4000-8000-' || lpad(to_hex(n),12,'0'))::uuid,
  'authenticated','authenticated',
  'owner-race-' || n || '@test.invalid','test-hash',now(),
  '{"provider":"email","providers":["email"]}'::jsonb,
  jsonb_build_object('full_name','Owner race ' || n),
  now(),now(),false,false
from generate_series(100,110) n;

select set_config('request.jwt.claims','{"role":"service_role","aal":"aal2"}',false);

-- Resolve rows through their generated Auth identities, not a mismatched
-- decimal UUID range. Exactly one fixture starts as an active owner.
update public.profiles p
set role = case when u.email='owner-race-100@test.invalid'
                then 'owner'::public.app_role
                else 'barber'::public.app_role end,
    is_active = (u.email='owner-race-100@test.invalid'),
    deactivated_at = case when u.email='owner-race-100@test.invalid'
                          then null else now() end
from auth.users u
where p.id=u.id
  and u.email like 'owner-race-%@test.invalid';

do $$
declare
  fixture_count integer;
  initial_owner_count integer;
begin
  select count(*) into fixture_count
  from public.profiles p join auth.users u on u.id=p.id
  where u.email like 'owner-race-%@test.invalid';

  select count(*) into initial_owner_count
  from public.profiles p join auth.users u on u.id=p.id
  where u.email like 'owner-race-%@test.invalid'
    and p.role='owner'::public.app_role and p.is_active;

  if fixture_count <> 11 then
    raise exception 'Expected 11 fixture profiles, found %', fixture_count;
  end if;
  if initial_owner_count <> 1 then
    raise exception 'Expected exactly 1 initial active owner, found %', initial_owner_count;
  end if;
  raise notice 'Fixture verified: profiles=%, initial_active_owners=%',
    fixture_count, initial_owner_count;
end;
$$;

-- Widen the overlap after the production owner-limit BEFORE trigger has
-- acquired its transaction advisory lock. The audit AFTER trigger records
-- each successful activation's visible active-owner count in that transaction.
create table public.test_owner_activation_audit(owner_count integer not null);

create or replace function public.test_delay_owner_updates()
returns trigger language plpgsql set search_path=''
as $$
begin
  if new.role='owner'::public.app_role and new.is_active then
    perform pg_sleep(1);
  end if;
  return new;
end;
$$;

create or replace function public.test_audit_owner_updates()
returns trigger language plpgsql set search_path=''
as $$
begin
  if new.role='owner'::public.app_role and new.is_active
     and (old.role is distinct from new.role or not old.is_active) then
    insert into public.test_owner_activation_audit(owner_count)
    select count(*)::integer
    from public.profiles
    where role='owner'::public.app_role and is_active;
  end if;
  return new;
end;
$$;

drop trigger if exists zz_test_delay_owner_updates on public.profiles;
create trigger zz_test_delay_owner_updates
before update on public.profiles
for each row execute function public.test_delay_owner_updates();

drop trigger if exists zz_test_audit_owner_updates on public.profiles;
create trigger zz_test_audit_owner_updates
after update on public.profiles
for each row execute function public.test_audit_owner_updates();
SQL

pids=()
for n in $(seq 101 110); do
  suffix="$(printf '%012x' "$n")"
  id="10000000-0000-4000-8000-$suffix"
  psql "$DB_URL" -v ON_ERROR_STOP=1 -c "select set_config('request.jwt.claims','{\"role\":\"service_role\",\"aal\":\"aal2\"}',false); update public.profiles set role='owner',is_active=true,deactivated_at=null where id='$id';" >/dev/null 2>&1 &
  pids+=("$!")
done

successes=0
for pid in "${pids[@]}"; do
  if wait "$pid"; then successes=$((successes+1)); fi
done

active_owners="$(psql "$DB_URL" -Atqc "select count(*) from public.profiles where role='owner' and is_active")"
audit_count="$(psql "$DB_URL" -Atqc "select count(*) from public.test_owner_activation_audit")"
max_observed="$(psql "$DB_URL" -Atqc "select coalesce(max(owner_count),0) from public.test_owner_activation_audit")"

echo "Concurrency evidence: attempts=10 successes=$successes active_owners=$active_owners audited_successes=$audit_count max_observed_active_owners=$max_observed"

if [ "$successes" != "1" ] || [ "$active_owners" != "2" ] || [ "$audit_count" != "1" ] || [ "$max_observed" -gt 2 ]; then
  echo "FAIL: owner concurrency invariant was not demonstrated."
  exit 1
fi

echo "PASS: 10 independent psql processes produced exactly 1 successful activation; active owners never exceeded 2 in the transaction audit."
