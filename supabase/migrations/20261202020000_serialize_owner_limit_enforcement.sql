-- Serialize profile mutations before enforcing the global active-owner limit.
-- Transaction-scoped advisory lock prevents two concurrent transactions from
-- both observing a free owner slot and exceeding the maximum of two owners.
create or replace function public.enforce_owner_account_limits()
returns trigger language plpgsql security definer set search_path=''
as $$
declare v_count integer;
begin
  perform pg_advisory_xact_lock(20261202, 1);

  if tg_op='DELETE' then
    if old.role='owner'::public.app_role and old.is_active then
      select count(*) into v_count from public.profiles p
      where p.role='owner'::public.app_role and p.is_active and p.id<>old.id;
      if v_count<1 then raise exception 'O único proprietário ativo não pode ser excluído.'; end if;
    end if;
    return old;
  elsif tg_op='INSERT' then
    if new.role='owner'::public.app_role then
      select count(*) into v_count from public.profiles p
      where p.role='owner'::public.app_role and p.is_active;
      if new.is_active and v_count>=2 then
        raise exception 'Limite máximo de dois proprietários ativos atingido.';
      end if;
    end if;
    return new;
  end if;

  if new.role='owner'::public.app_role
     and (old.role is distinct from new.role or (not old.is_active and new.is_active)) then
    select count(*) into v_count from public.profiles p
    where p.role='owner'::public.app_role and p.is_active and p.id<>new.id;
    if new.is_active and v_count>=2 then
      raise exception 'Limite máximo de dois proprietários ativos atingido.';
    end if;
  end if;

  if old.role='owner'::public.app_role and old.is_active
     and (new.role is distinct from old.role or not new.is_active) then
    select count(*) into v_count from public.profiles p
    where p.role='owner'::public.app_role and p.is_active and p.id<>old.id;
    if v_count<1 then
      raise exception 'O único proprietário ativo não pode ser desativado ou removido.';
    end if;
  end if;
  return new;
end;
$$;
