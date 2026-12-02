#!/usr/bin/env bash
set -euo pipefail

DB_URL="${SUPABASE_DB_URL:-postgresql://postgres:postgres@127.0.0.1:54322/postgres}"
cleanup() {
  psql "$DB_URL" -v ON_ERROR_STOP=1 >/dev/null 2>&1 <<'SQL' || true
drop trigger if exists zz_test_delay_owner_updates on public.profiles;
drop function if exists public.test_delay_owner_updates();
alter table public.profiles disable trigger profiles_owner_limits;
delete from auth.users
where id between '10000000-0000-4000-8000-000000000100'::uuid
             and '10000000-0000-4000-8000-00000000010a'::uuid;
alter table public.profiles enable trigger profiles_owner_limits;
SQL
}
trap cleanup EXIT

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
update public.profiles
set role=case when id='10000000-0000-4000-8000-000000000100'::uuid
              then 'owner'::public.app_role else 'barber'::public.app_role end,
    is_active=(id='10000000-0000-4000-8000-000000000100'::uuid),
    deactivated_at=case when id='10000000-0000-4000-8000-000000000100'::uuid then null else now() end
where id between '10000000-0000-4000-8000-000000000100'::uuid
             and '10000000-0000-4000-8000-00000000010a'::uuid;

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
drop trigger if exists zz_test_delay_owner_updates on public.profiles;
create trigger zz_test_delay_owner_updates
before update on public.profiles
for each row execute function public.test_delay_owner_updates();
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
if [ "$active_owners" != "2" ] || [ "$successes" != "1" ]; then
  echo "FAIL: concurrent owner activations: successes=$successes active_owners=$active_owners (expected 1 and 2)"
  exit 1
fi

echo "PASS: 10 concurrent owner activations produced exactly 1 success and exactly 2 active owners."
