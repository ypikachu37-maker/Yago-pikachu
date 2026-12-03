-- Allow authenticated sessions to issue only the narrowly scoped updates
-- already protected by RLS and protect_profile_access_fields().
-- No row data is changed by this migration.
grant update (role, is_active, deactivated_at)
  on table public.profiles to authenticated;

-- Owner AAL2 is enforced by the existing "Owners manage role availability"
-- RLS policy. Only the enabled flag is writable by authenticated sessions.
grant update (enabled)
  on table public.role_availability to authenticated;
