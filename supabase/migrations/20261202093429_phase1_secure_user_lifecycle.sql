-- Phase 1: atomic invitation lifecycle and serialized owner capacity.
alter table public.user_permissions
  add column if not exists suspended_at timestamptz;

-- All routines are service-role only; application authorization remains in server routes.

create or replace function public.lock_owner_capacity()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(20261202, 1);
end;
$$;
revoke all on function public.lock_owner_capacity() from public, anon, authenticated;

create or replace function public.enforce_owner_account_limits()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner_others integer := 0;
  v_pending_others integer := 0;
  v_active_others integer := 0;
  v_check_capacity boolean := false;
begin
  if tg_op = 'DELETE' then
    if old.role = 'owner'::public.app_role then
      raise exception 'Contas de proprietário não podem ser excluídas; bloqueie o acesso se necessário.';
    end if;
    return old;
  end if;

  if tg_op = 'UPDATE' then
    if old.role = 'owner'::public.app_role
       and new.role is distinct from old.role then
      if old.is_active or not exists (
        select 1 from public.user_invitations i
        where i.auth_user_id = old.id
          and i.intended_role = 'owner'::public.app_role
          and i.status in ('expired', 'revoked')
      ) then
        raise exception 'A função de proprietário não pode ser rebaixada.';
      end if;
    end if;

    if old.role = 'owner'::public.app_role
       and old.is_active
       and not new.is_active then
      perform public.lock_owner_capacity();
      select count(*) into v_active_others
        from public.profiles p
        where p.role = 'owner'::public.app_role
          and p.is_active
          and p.id <> old.id;
      if v_active_others < 1 then
        raise exception 'O único proprietário ativo não pode ser bloqueado.';
      end if;
    end if;

    v_check_capacity := (
      old.role is distinct from new.role
      or (not old.is_active and new.is_active)
    );
  elsif tg_op = 'INSERT' then
    v_check_capacity := true;
  end if;

  if new.role = 'owner'::public.app_role and v_check_capacity then
    perform public.lock_owner_capacity();

    select count(*) into v_owner_others
      from public.profiles p
      where p.role = 'owner'::public.app_role
        and p.id <> new.id;

    select count(*) into v_pending_others
      from public.user_invitations i
      where i.intended_role = 'owner'::public.app_role
        and i.status = 'pending'
        and i.expires_at > now()
        and i.auth_user_id is distinct from new.id;

    if v_owner_others + v_pending_others >= 2 then
      raise exception 'Limite máximo de dois proprietários atingido.';
    end if;
  end if;

  return new;
end;
$$;

create or replace function public.enforce_owner_invitation_capacity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_active_owners integer := 0;
  v_pending_others integer := 0;
begin
  if new.intended_role = 'owner'::public.app_role
     and new.status = 'pending'
     and new.expires_at > now() then
    perform public.lock_owner_capacity();

    select count(*) into v_active_owners
      from public.profiles p
      where p.role = 'owner'::public.app_role;

    select count(*) into v_pending_others
      from public.user_invitations i
      where i.intended_role = 'owner'::public.app_role
        and i.status = 'pending'
        and i.expires_at > now()
        and (tg_op <> 'UPDATE' or i.id <> new.id);

    if v_active_owners + v_pending_others >= 2 then
      raise exception 'Limite máximo de dois proprietários atingido.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists user_invitations_owner_capacity on public.user_invitations;
create trigger user_invitations_owner_capacity
before insert or update on public.user_invitations
for each row execute function public.enforce_owner_invitation_capacity();

create or replace function public.register_user_invitation(
  p_auth_user_id uuid,
  p_email text,
  p_full_name text,
  p_role public.app_role,
  p_invited_by uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_invitation_id uuid;
begin
  if p_role not in ('owner'::public.app_role, 'administrator'::public.app_role,
                    'barber'::public.app_role, 'reception'::public.app_role) then
    raise exception 'Função de convite inválida.';
  end if;
  if p_email is null or lower(trim(p_email)) = ''
     or p_full_name is null or char_length(trim(p_full_name)) not between 2 and 120 then
    raise exception 'Nome e e-mail do convite são obrigatórios.';
  end if;

  if not exists (
    select 1 from public.role_availability ra
    where ra.role = p_role and ra.enabled
  ) then
    raise exception 'Esta função está desabilitada pelo proprietário.';
  end if;

  if p_role = 'owner'::public.app_role then
    perform public.lock_owner_capacity();
    if p_invited_by is null then
      if exists (select 1 from public.profiles p where p.role = 'owner'::public.app_role)
         or exists (select 1 from public.user_invitations i
                    where i.intended_role = 'owner'::public.app_role and i.status = 'pending') then
        raise exception 'A configuração inicial do proprietário já foi iniciada.';
      end if;
    elsif not exists (
      select 1 from public.profiles p
      where p.id = p_invited_by and p.role = 'owner'::public.app_role and p.is_active
    ) then
      raise exception 'Somente um proprietário ativo pode convidar outro proprietário.';
    end if;
  elsif p_invited_by is null then
    raise exception 'Convites de equipe exigem um proprietário responsável.';
  elsif not exists (
    select 1 from public.profiles p
    where p.id = p_invited_by and p.role = 'owner'::public.app_role and p.is_active
  ) then
    raise exception 'Somente proprietário ativo pode enviar convites de equipe.';
  end if;

  insert into public.user_invitations(email, intended_role, invited_by, auth_user_id, status)
  values (lower(trim(p_email)), p_role, p_invited_by, p_auth_user_id, 'pending')
  returning id into v_invitation_id;

  update public.profiles
     set full_name = trim(p_full_name),
         role = p_role,
         is_active = false,
         deactivated_at = now()
   where id = p_auth_user_id;

  if not found then
    raise exception 'O perfil do Auth não foi criado; convite cancelado.';
  end if;

  if p_role = 'barber'::public.app_role then
    insert into public.barbers(id, display_name, active, can_call_customers, commission_percent)
    values (p_auth_user_id, trim(p_full_name), false, false, 0)
    on conflict (id) do update
      set display_name = excluded.display_name,
          active = false,
          can_call_customers = false;
  end if;

  insert into public.access_audit_logs(actor_id, target_user_id, action, details)
  values (p_invited_by, p_auth_user_id, 'user.invited',
          jsonb_build_object('email', lower(trim(p_email)), 'role', p_role::text,
                             'invitation_id', v_invitation_id));

  return v_invitation_id;
end;
$$;

create or replace function public.complete_user_invitation(
  p_auth_user_id uuid,
  p_email text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_invitation public.user_invitations%rowtype;
  v_activate boolean := false;
  v_active_owners integer := 0;
begin
  select * into v_invitation
    from public.user_invitations i
    where i.auth_user_id = p_auth_user_id
    order by i.created_at desc
    limit 1
    for update;

  if not found then
    return jsonb_build_object('status', 'no_invitation');
  end if;

  if v_invitation.status <> 'pending' then
    return jsonb_build_object('status', v_invitation.status);
  end if;

  if lower(v_invitation.email) <> lower(coalesce(p_email, '')) then
    update public.user_invitations set status = 'revoked' where id = v_invitation.id;
    update public.profiles set is_active = false, deactivated_at = now()
      where id = p_auth_user_id;
    insert into public.access_audit_logs(actor_id, target_user_id, action, details)
    values (v_invitation.invited_by, p_auth_user_id, 'user.invitation.email_mismatch',
            jsonb_build_object('invitation_id', v_invitation.id, 'expected_email', v_invitation.email));
    return jsonb_build_object('status', 'email_mismatch');
  end if;

  if v_invitation.expires_at <= now() then
    update public.user_invitations set status = 'expired' where id = v_invitation.id;
    update public.profiles set is_active = false, deactivated_at = now()
      where id = p_auth_user_id;
    insert into public.access_audit_logs(actor_id, target_user_id, action, details)
    values (v_invitation.invited_by, p_auth_user_id, 'user.invitation.expired',
            jsonb_build_object('invitation_id', v_invitation.id, 'role', v_invitation.intended_role::text));
    return jsonb_build_object('status', 'expired');
  end if;

  if not exists (
    select 1 from public.role_availability ra
    where ra.role = v_invitation.intended_role and ra.enabled
  ) then
    update public.user_invitations set status = 'revoked' where id = v_invitation.id;
    update public.profiles set is_active = false, deactivated_at = now()
      where id = p_auth_user_id;
    insert into public.access_audit_logs(actor_id, target_user_id, action, details)
    values (v_invitation.invited_by, p_auth_user_id, 'user.invitation.role_disabled',
            jsonb_build_object('invitation_id', v_invitation.id, 'role', v_invitation.intended_role::text));
    return jsonb_build_object('status', 'revoked');
  end if;

  if v_invitation.intended_role in ('barber'::public.app_role, 'reception'::public.app_role) then
    v_activate := true;
  elsif v_invitation.intended_role = 'owner'::public.app_role
        and v_invitation.invited_by is null
        and lower(p_email) = 'ravelray432@gmail.com' then
    perform public.lock_owner_capacity();
    select count(*) into v_active_owners
      from public.profiles p
      where p.role = 'owner'::public.app_role and p.is_active and p.id <> p_auth_user_id;
    v_activate := v_active_owners = 0;
  end if;

  update public.profiles
     set role = v_invitation.intended_role,
         is_active = v_activate,
         deactivated_at = case when v_activate then null else now() end
   where id = p_auth_user_id;

  if not found then
    raise exception 'Perfil do usuário não encontrado durante a ativação.';
  end if;

  update public.user_invitations
     set status = 'accepted', accepted_at = now()
   where id = v_invitation.id;

  insert into public.access_audit_logs(actor_id, target_user_id, action, details)
  values (v_invitation.invited_by, p_auth_user_id,
          case when v_activate then 'user.invitation.accepted'
               else 'user.invitation.accepted_pending_activation' end,
          jsonb_build_object('invitation_id', v_invitation.id,
                             'role', v_invitation.intended_role::text,
                             'active', v_activate));

  return jsonb_build_object('status', 'accepted', 'active', v_activate,
                            'role', v_invitation.intended_role::text);
end;
$$;

create or replace function public.expire_pending_user_invitations()
returns table(invitation_id uuid, auth_user_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_invitation record;
begin
  for v_invitation in
    select i.id, i.auth_user_id, i.invited_by, i.email, i.intended_role
      from public.user_invitations i
      where i.status = 'pending' and i.expires_at <= now()
      for update skip locked
  loop
    update public.user_invitations set status = 'expired' where id = v_invitation.id;
    update public.profiles set is_active = false, deactivated_at = now()
      where id = v_invitation.auth_user_id;
    insert into public.access_audit_logs(actor_id, target_user_id, action, details)
    values (v_invitation.invited_by, v_invitation.auth_user_id, 'user.invitation.expired',
            jsonb_build_object('invitation_id', v_invitation.id,
                               'email', v_invitation.email,
                               'role', v_invitation.intended_role::text));
    invitation_id := v_invitation.id;
    auth_user_id := v_invitation.auth_user_id;
    return next;
  end loop;
end;
$$;

create or replace function public.revoke_pending_user_invitation(
  p_invitation_id uuid,
  p_actor_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_invitation public.user_invitations%rowtype;
begin
  select * into v_invitation
    from public.user_invitations i
    where i.id = p_invitation_id
    for update;
  if not found or v_invitation.status <> 'pending' then
    raise exception 'Convite não está pendente ou já foi processado.';
  end if;
  if not exists (
    select 1 from public.profiles p
    where p.id = p_actor_id and p.role = 'owner'::public.app_role and p.is_active
  ) then
    raise exception 'Responsável pelo cancelamento não é um proprietário ativo.';
  end if;

  update public.user_invitations set status = 'revoked' where id = p_invitation_id;
  update public.profiles set is_active = false, deactivated_at = now()
    where id = v_invitation.auth_user_id;
  insert into public.access_audit_logs(actor_id, target_user_id, action, details)
  values (p_actor_id, v_invitation.auth_user_id, 'user.invitation.revoked',
          jsonb_build_object('invitation_id', p_invitation_id,
                             'email', v_invitation.email,
                             'role', v_invitation.intended_role::text));
  return v_invitation.auth_user_id;
end;
$$;

revoke all on function public.register_user_invitation(uuid,text,text,public.app_role,uuid) from public, anon, authenticated;
revoke all on function public.complete_user_invitation(uuid,text) from public, anon, authenticated;
revoke all on function public.expire_pending_user_invitations() from public, anon, authenticated;
revoke all on function public.revoke_pending_user_invitation(uuid,uuid) from public, anon, authenticated;
grant execute on function public.register_user_invitation(uuid,text,text,public.app_role,uuid) to service_role;
grant execute on function public.complete_user_invitation(uuid,text) to service_role;
grant execute on function public.expire_pending_user_invitations() to service_role;
grant execute on function public.revoke_pending_user_invitation(uuid,uuid) to service_role;

create or replace function public.set_user_permissions(
  p_user_id uuid,
  p_actor_id uuid,
  p_permissions jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_entry record;
  v_count integer;
begin
  if not exists (
    select 1 from public.profiles p
    where p.id = p_actor_id and p.role = 'owner'::public.app_role and p.is_active
  ) then
    raise exception 'Somente proprietário ativo pode alterar permissões.';
  end if;
  if not exists (
    select 1 from public.profiles p
    where p.id = p_user_id and p.role <> 'owner'::public.app_role and p.role <> 'customer'::public.app_role and p.is_active
  ) then
    raise exception 'Conta de destino não permite edição de permissões.';
  end if;
  if jsonb_typeof(p_permissions) <> 'object' then
    raise exception 'Permissões devem ser enviadas como objeto JSON.';
  end if;
  select count(*) into v_count from jsonb_each(p_permissions);
  if v_count > 100 then
    raise exception 'Quantidade de permissões inválida.';
  end if;

  for v_entry in select key, value from jsonb_each(p_permissions)
  loop
    if v_entry.key !~ '^[a-z][a-z0-9._-]{2,100}$' then
      raise exception 'Chave de permissão inválida.';
    end if;
    if not exists (
      select 1 from public.permission_catalog pc where pc.permission_key = v_entry.key
    ) then
      raise exception 'Permissão não encontrada no catálogo: %', v_entry.key;
    end if;

    if v_entry.value = 'null'::jsonb then
      update public.user_permissions
        set suspended_at = coalesce(suspended_at, now()),
            updated_by = p_actor_id,
            updated_at = now()
        where user_id = p_user_id and permission_key = v_entry.key;
    elsif jsonb_typeof(v_entry.value) = 'boolean' then
      insert into public.user_permissions(user_id, permission_key, enabled, updated_by, updated_at, suspended_at)
      values (p_user_id, v_entry.key, (v_entry.value #>> '{}')::boolean, p_actor_id, now(), null)
      on conflict (user_id, permission_key) do update
        set enabled = excluded.enabled, updated_by = excluded.updated_by,
            updated_at = excluded.updated_at, suspended_at = null;
    else
      raise exception 'Valor de permissão inválido.';
    end if;
  end loop;

  insert into public.access_audit_logs(actor_id, target_user_id, action, details)
  values (p_actor_id, p_user_id, 'user.permissions.updated',
          jsonb_build_object('changes', p_permissions));
end;
$$;

revoke all on function public.set_user_permissions(uuid,uuid,jsonb) from public, anon, authenticated;
grant execute on function public.set_user_permissions(uuid,uuid,jsonb) to service_role;

create or replace function public.set_role_availability(
  p_role public.app_role,
  p_enabled boolean,
  p_actor_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_role not in ('administrator'::public.app_role, 'barber'::public.app_role, 'reception'::public.app_role) then
    raise exception 'Esta função não pode ser configurada por esta operação.';
  end if;
  if not exists (
    select 1 from public.profiles p
    where p.id = p_actor_id and p.role = 'owner'::public.app_role and p.is_active
  ) then
    raise exception 'Somente proprietário ativo pode configurar a disponibilidade de funções.';
  end if;

  insert into public.role_availability(role, enabled, updated_by, updated_at)
  values (p_role, p_enabled, p_actor_id, now())
  on conflict (role) do update
    set enabled = excluded.enabled,
        updated_by = excluded.updated_by,
        updated_at = excluded.updated_at;

  insert into public.access_audit_logs(actor_id, action, details)
  values (p_actor_id, 'role.availability.updated',
          jsonb_build_object('role', p_role::text, 'enabled', p_enabled));
end;
$$;

revoke all on function public.set_role_availability(public.app_role,boolean,uuid) from public, anon, authenticated;
grant execute on function public.set_role_availability(public.app_role,boolean,uuid) to service_role;

create or replace function public.protect_profile_access_fields()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_service_role boolean := coalesce((select auth.jwt()->>'role'), '') = 'service_role';
  v_access_changed boolean := new.role is distinct from old.role
    or new.is_active is distinct from old.is_active
    or new.deactivated_at is distinct from old.deactivated_at;
begin
  if v_access_changed and not v_service_role and not public.is_owner_aal2() then
    raise exception 'Alteração de função ou status exige serviço administrativo ou proprietário com MFA.';
  end if;

  if v_access_changed and not v_service_role
     and new.role = 'administrator'::public.app_role
     and (new.role is distinct from old.role or (not old.is_active and new.is_active))
     and not exists (
       select 1 from public.role_availability ra
       where ra.role = 'administrator'::public.app_role and ra.enabled
     ) then
    raise exception 'A função de administrador está desabilitada pelo proprietário.';
  end if;

  if v_access_changed and not v_service_role
     and new.role = 'owner'::public.app_role
     and old.role is distinct from new.role
     and not exists (
       select 1 from public.user_invitations i
       where i.auth_user_id = new.id
         and i.intended_role = 'owner'::public.app_role
         and i.status in ('pending', 'accepted')
     ) then
    raise exception 'A ativação de proprietário exige convite válido e rastreável.';
  end if;

  return new;
end;
$$;

drop policy if exists "Users read own permissions" on public.user_permissions;
create policy "Active users read own permissions" on public.user_permissions
for select to authenticated
using (
  user_id = (select auth.uid())
  and exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.is_active
  )
);

-- Sensitive account and authorization tables are read-only to browser roles.
revoke insert, update, delete, truncate, references, trigger
  on public.permission_catalog, public.role_permissions, public.user_permissions,
     public.role_availability, public.access_audit_logs, public.user_invitations
  from anon, authenticated;

-- Profile self-service is limited to the two safe contact columns.
revoke insert, delete, truncate, references, trigger on public.profiles from anon, authenticated;
revoke update on public.profiles from anon, authenticated;
revoke update (role, is_active, deactivated_at) on public.profiles from authenticated;
grant update (full_name, phone) on public.profiles to authenticated;
revoke update on public.role_availability from anon, authenticated;
revoke update (enabled) on public.role_availability from authenticated;

create or replace function public.has_app_permission(p_permission text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_role public.app_role;
  v_active boolean;
  v_area text;
begin
  select p.role, p.is_active into v_role, v_active
    from public.profiles p
    where p.id = (select auth.uid());
  if not found or not v_active then
    return false;
  end if;
  if v_role = 'owner'::public.app_role then
    return public.is_owner_aal2();
  end if;

  select pc.area into v_area
    from public.permission_catalog pc
    where pc.permission_key = p_permission;
  if v_area is null then return false; end if;

  if v_role = 'barber'::public.app_role and v_area <> 'barber' then return false; end if;
  if v_role = 'reception'::public.app_role and v_area <> 'reception' then return false; end if;
  if v_role = 'administrator'::public.app_role and v_area = 'staff' then return false; end if;
  if v_role = 'customer'::public.app_role then return false; end if;

  if exists (
    select 1 from public.user_permissions up
    where up.user_id = (select auth.uid()) and up.permission_key = p_permission
      and up.suspended_at is null
  ) then
    return (select up.enabled from public.user_permissions up
            where up.user_id = (select auth.uid()) and up.permission_key = p_permission
              and up.suspended_at is null);
  end if;

  return exists (
    select 1 from public.role_permissions rp
    where rp.role = v_role and rp.permission_key = p_permission and rp.enabled
  );
end;
$$;
revoke all on function public.has_app_permission(text) from public, anon;
grant execute on function public.has_app_permission(text) to authenticated, service_role;

create or replace function public.set_user_permissions(
  p_user_id uuid,
  p_actor_id uuid,
  p_permissions jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_entry record;
  v_count integer;
  v_target_role public.app_role;
  v_area text;
begin
  if not exists (
    select 1 from public.profiles p
    where p.id = p_actor_id and p.role = 'owner'::public.app_role and p.is_active
  ) then
    raise exception 'Somente proprietário ativo pode alterar permissões.';
  end if;
  select p.role into v_target_role
    from public.profiles p
    where p.id = p_user_id and p.is_active;
  if not found or v_target_role in ('owner'::public.app_role, 'customer'::public.app_role) then
    raise exception 'Conta de destino não permite edição de permissões.';
  end if;
  if jsonb_typeof(p_permissions) <> 'object' then
    raise exception 'Permissões devem ser enviadas como objeto JSON.';
  end if;
  select count(*) into v_count from jsonb_each(p_permissions);
  if v_count > 100 then
    raise exception 'Quantidade de permissões inválida.';
  end if;

  for v_entry in select key, value from jsonb_each(p_permissions)
  loop
    if v_entry.key !~ '^[a-z][a-z0-9._-]{2,100}$' then
      raise exception 'Chave de permissão inválida.';
    end if;
    select pc.area into v_area
      from public.permission_catalog pc
      where pc.permission_key = v_entry.key;
    if v_area is null then
      raise exception 'Permissão não encontrada no catálogo: %', v_entry.key;
    end if;

    if v_entry.value = 'null'::jsonb then
      update public.user_permissions
        set suspended_at = coalesce(suspended_at, now()),
            updated_by = p_actor_id,
            updated_at = now()
        where user_id = p_user_id and permission_key = v_entry.key;
      continue;
    end if;
    if jsonb_typeof(v_entry.value) <> 'boolean' then
      raise exception 'Valor de permissão inválido.';
    end if;

    if v_target_role = 'barber'::public.app_role and v_area <> 'barber' then
      raise exception 'Barbeiro só pode receber permissões da área barber.';
    end if;
    if v_target_role = 'reception'::public.app_role and v_area <> 'reception' then
      raise exception 'Recepção só pode receber permissões da área reception.';
    end if;
    if v_target_role = 'administrator'::public.app_role and v_area = 'staff' then
      raise exception 'Administrador não pode receber permissões exclusivas de gestão de equipe.';
    end if;

    insert into public.user_permissions(user_id, permission_key, enabled, updated_by, updated_at, suspended_at)
    values (p_user_id, v_entry.key, (v_entry.value #>> '{}')::boolean, p_actor_id, now(), null)
    on conflict (user_id, permission_key) do update
      set enabled = excluded.enabled, updated_by = excluded.updated_by,
          updated_at = excluded.updated_at, suspended_at = null;
  end loop;

  insert into public.access_audit_logs(actor_id, target_user_id, action, details)
  values (p_actor_id, p_user_id, 'user.permissions.updated',
          jsonb_build_object('changes', p_permissions));
end;
$$;
revoke all on function public.set_user_permissions(uuid,uuid,jsonb) from public, anon, authenticated;
grant execute on function public.set_user_permissions(uuid,uuid,jsonb) to service_role;

create or replace function public.suspend_user_permissions_on_role_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_suspended text[];
begin
  if new.role is distinct from old.role then
    with suspended as (
      update public.user_permissions up
      set suspended_at = coalesce(up.suspended_at, now()),
          updated_at = now()
      where up.user_id = new.id and up.suspended_at is null
      returning up.permission_key
    )
    select array_agg(suspended.permission_key) into v_suspended from suspended;

    if v_suspended is not null then
      insert into public.access_audit_logs(actor_id, target_user_id, action, details)
      values ((select auth.uid()), new.id, 'user.permissions.suspended_on_role_change',
              jsonb_build_object(
                'previous_role', old.role::text,
                'new_role', new.role::text,
                'suspended_permissions', to_jsonb(v_suspended)
              ));
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_clear_user_permissions_on_role_change on public.profiles;
drop trigger if exists profiles_suspend_user_permissions_on_role_change on public.profiles;
create trigger profiles_suspend_user_permissions_on_role_change
after update of role on public.profiles
for each row
when (old.role is distinct from new.role)
execute function public.suspend_user_permissions_on_role_change();
