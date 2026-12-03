#!/usr/bin/env bash
set -euo pipefail

DB_URL="${SUPABASE_DB_URL:-postgresql://postgres:postgres@127.0.0.1:54322/postgres}"
EMAIL="invite-race-$(date +%s%N)@test.invalid"
FIRST_LOG="$(mktemp)"
SECOND_LOG="$(mktemp)"

cleanup() {
  psql "$DB_URL" -v ON_ERROR_STOP=1 -c "delete from public.user_invitations where lower(email)=lower('$EMAIL');" >/dev/null 2>&1 || true
  rm -f "$FIRST_LOG" "$SECOND_LOG"
}
trap cleanup EXIT

# Keep the first insert uncommitted so the second independent PostgreSQL
# connection overlaps on the same partial unique index.
psql "$DB_URL" -v ON_ERROR_STOP=1 -c "
  begin;
  insert into public.user_invitations(email,intended_role,invited_by,auth_user_id,status)
  values ('$EMAIL','barber'::public.app_role,null,null,'pending');
  select pg_sleep(1);
  commit;
" >"$FIRST_LOG" 2>&1 &
first_pid=$!

sleep 0.15
if psql "$DB_URL" -v ON_ERROR_STOP=1 -c "
  insert into public.user_invitations(email,intended_role,invited_by,auth_user_id,status)
  values ('$EMAIL','barber'::public.app_role,null,null,'pending');
" >"$SECOND_LOG" 2>&1; then
  second_success=1
else
  second_success=0
fi

if wait "$first_pid"; then
  first_success=1
else
  first_success=0
fi

pending_count="$(psql "$DB_URL" -Atqc "select count(*) from public.user_invitations where lower(email)=lower('$EMAIL') and status='pending'")"
echo "Invitation concurrency evidence: attempts=2 successes=$((first_success + second_success)) pending_rows=$pending_count"

if [[ "$first_success" != "1" || "$second_success" != "0" || "$pending_count" != "1" ]]; then
  echo "FAIL: concurrent invitation reservation did not enforce uniqueness."
  cat "$FIRST_LOG" "$SECOND_LOG"
  exit 1
fi

if ! grep -q 'user_invitations_one_pending_email' "$SECOND_LOG"; then
  echo "FAIL: second request failed for an unexpected reason."
  cat "$SECOND_LOG"
  exit 1
fi

echo "PASS: concurrent PostgreSQL inserts for the same email produced exactly one pending invitation."
