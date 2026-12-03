-- Older project snapshots may not define this helper. Keep the hardening
-- migration safe on a clean database while revoking execution whenever it exists.
do $$
begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end;
$$;
