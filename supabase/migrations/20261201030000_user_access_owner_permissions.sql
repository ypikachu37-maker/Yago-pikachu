-- User access management, owner bootstrap guardrails and auditable permissions.
alter table public.profiles
  add column if not exists is_active boolean not null default true,
  add column if not exists deactivated_at timestamptz,
  add column if not exists last_seen_at timestamptz;

create table if not exists public.permission_catalog (
  permission_key text primary key,
  label text not null,
  description text not null default '',
  area text not null,
  created_at timestamptz not null default now()
);

insert into public.permission_catalog(permission_key,label,description,area) values
 ('reception.dashboard','Visualizar dashboard operacional','Acessar indicadores operacionais da recepção','reception'),
 ('reception.queue.view','Visualizar fila atual','Consultar a fila e suas posições','reception'),
 ('reception.queue.call','Chamar clientes','Chamar o próximo cliente conforme as regras','reception'),
 ('reception.checkin.confirm','Confirmar chegada por código','Validar código de chegada do agendamento','reception'),
 ('reception.appointment.transfer','Transferir agendamento para fila','Converter chegada confirmada em entrada na fila','reception'),
 ('reception.queue.insert','Inserir cliente na fila presencial','Criar entrada presencial após validação','reception'),
 ('reception.qr.manage','Gerenciar QR Code permanente','Consultar, gerar, substituir ou desativar QR Code','reception'),
 ('reception.service.monitor','Acompanhar atendimento','Ver status e barbeiro responsável','reception'),
 ('reception.schedule.view','Visualizar agenda','Consultar agenda operacional','reception'),
 ('reception.customers.view','Consultar clientes','Consultar dados mínimos de clientes','reception'),
 ('reception.materials.view','Visualizar materiais retirados','Consultar movimentações de materiais','reception'),
 ('reception.history.view','Consultar histórico','Consultar histórico de movimentações','reception'),
 ('reception.queue.reorder','Reorganizar fila','Alterar ordem somente por operações auditadas','reception'),
 ('reception.queue.cancel','Cancelar entradas na fila','Cancelar entradas conforme política','reception'),
 ('reception.reports.view','Consultar relatórios operacionais','Acessar relatórios operacionais não financeiros','reception'),
 ('barber.dashboard','Acessar painel do barbeiro','Acessar indicadores individuais','barber'),
 ('barber.schedule.view','Visualizar própria agenda','Consultar os próprios atendimentos','barber'),
 ('barber.customers.view','Visualizar clientes próprios','Consultar clientes dos próprios atendimentos','barber'),
 ('barber.queue.call','Chamar clientes','Chamar clientes quando autorizado','barber'),
 ('barber.service.manage','Gerenciar próprio atendimento','Iniciar, pausar e finalizar atendimento próprio','barber'),
 ('barber.materials.manage','Registrar materiais utilizados','Registrar retirada e consumo de materiais','barber'),
 ('barber.history.view','Consultar próprio histórico','Consultar serviços e avaliações próprios','barber')
on conflict(permission_key) do update set label=excluded.label, description=excluded.description, area=excluded.area;

insert into public.permission_catalog(permission_key,label,description,area) values
 ('staff.profile.view','Visualizar cadastro da equipe','Consultar dados de cadastro autorizados','staff'),
 ('staff.profile.create','Cadastrar funcionários','Enviar convites para funcionários','staff'),
 ('staff.profile.edit','Editar cadastro da equipe','Alterar dados e função de funcionários','staff'),
 ('staff.profile.block','Bloquear e desbloquear contas','Suspender ou reativar acesso de funcionários','staff'),
 ('staff.profile.delete','Excluir contas permanentemente','Excluir contas após verificação reforçada','staff'),
 ('staff.permissions.manage','Gerenciar permissões individuais','Definir exceções individuais de acesso','staff'),
 ('staff.audit.view','Consultar histórico de acessos','Consultar registros de alterações e segurança','staff'),
 ('finance.dashboard.view','Visualizar painel financeiro','Acessar indicadores financeiros e faturamento','finance'),
 ('finance.revenue.view','Visualizar receitas','Consultar receitas e pagamentos','finance'),
 ('finance.expenses.view','Visualizar despesas','Consultar despesas e custos','finance'),
 ('finance.profit.view','Visualizar lucro','Consultar resultados e margens','finance'),
 ('finance.commissions.view','Visualizar comissões','Consultar comissões e repasses','finance'),
 ('finance.reports.export','Exportar relatórios financeiros','Exportar dados financeiros PDF e Excel','finance'),
 ('finance.records.manage','Gerenciar lançamentos financeiros','Criar, editar e excluir lançamentos financeiros','finance')
on conflict(permission_key) do update set label=excluded.label, description=excluded.description, area=excluded.area;

create table if not exists public.role_permissions (
  role public.app_role not null,
  permission_key text not null references public.permission_catalog(permission_key) on delete cascade,
  enabled boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key(role,permission_key)
);

create table if not exists public.user_permissions (
  user_id uuid not null references public.profiles(id) on delete cascade,
  permission_key text not null references public.permission_catalog(permission_key) on delete cascade,
  enabled boolean not null default true,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key(user_id,permission_key)
);

create table if not exists public.role_availability (
  role public.app_role primary key,
  enabled boolean not null default true,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);
insert into public.role_permissions(role,permission_key,enabled)
select 'reception'::public.app_role, permission_key, true from public.permission_catalog where area='reception'
on conflict(role,permission_key) do update set enabled=excluded.enabled;
insert into public.role_permissions(role,permission_key,enabled)
select 'barber'::public.app_role, permission_key, true from public.permission_catalog where area='barber'
on conflict(role,permission_key) do update set enabled=excluded.enabled;
insert into public.role_permissions(role,permission_key,enabled)
select 'administrator'::public.app_role, permission_key, true from public.permission_catalog where area not in ('finance','staff')
on conflict(role,permission_key) do update set enabled=excluded.enabled;

insert into public.role_availability(role,enabled) values
 ('owner',true),('administrator',false),('barber',true),('reception',true),('customer',true)
on conflict(role) do nothing;

create table if not exists public.access_audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid references public.profiles(id) on delete set null,
  target_user_id uuid,
  action text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists access_audit_logs_created_at_idx on public.access_audit_logs(created_at desc);
create index if not exists access_audit_logs_target_idx on public.access_audit_logs(target_user_id,created_at desc);

create table if not exists public.user_invitations (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  intended_role public.app_role not null,
  invited_by uuid references public.profiles(id) on delete set null,
  auth_user_id uuid references auth.users(id) on delete set null,
  status text not null default 'pending' check(status in ('pending','accepted','revoked','expired')),
  expires_at timestamptz not null default (now()+interval '7 days'),
  accepted_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists user_invitations_one_pending_email
  on public.user_invitations(lower(email)) where status='pending';

create or replace function public.is_owner_aal2()
returns boolean language sql stable security definer set search_path=''
as $$
  select exists(select 1 from public.profiles p
    where p.id=(select auth.uid()) and p.role='owner'::public.app_role and p.is_active)
    and coalesce((select auth.jwt()->>'aal'),'')='aal2';
$$;
revoke all on function public.is_owner_aal2() from public, anon;
grant execute on function public.is_owner_aal2() to authenticated, service_role;

create or replace function public.has_app_permission(p_permission text)
returns boolean language plpgsql stable security definer set search_path=''
as $$
declare v_role public.app_role; v_active boolean;
begin
  select p.role,p.is_active into v_role,v_active from public.profiles p where p.id=(select auth.uid());
  if not found or not v_active then return false; end if;
  if v_role='owner'::public.app_role then return public.is_owner_aal2(); end if;
  if exists(select 1 from public.user_permissions up where up.user_id=(select auth.uid()) and up.permission_key=p_permission) then
    return (select up.enabled from public.user_permissions up where up.user_id=(select auth.uid()) and up.permission_key=p_permission);
  end if;
  return exists(select 1 from public.role_permissions rp where rp.role=v_role and rp.permission_key=p_permission and rp.enabled);
end;
$$;
revoke all on function public.has_app_permission(text) from public, anon;
grant execute on function public.has_app_permission(text) to authenticated, service_role;

create or replace function public.enforce_owner_account_limits()
returns trigger language plpgsql security definer set search_path=''
as $$
declare v_count integer;
begin
  if tg_op='DELETE' then
    if old.role='owner'::public.app_role and old.is_active then
      select count(*) into v_count from public.profiles p where p.role='owner'::public.app_role and p.is_active and p.id<>old.id;
      if v_count<1 then raise exception 'O único proprietário ativo não pode ser excluído.'; end if;
    end if;
    return old;
  elsif tg_op='INSERT' then
    if new.role='owner'::public.app_role then
      select count(*) into v_count from public.profiles p where p.role='owner'::public.app_role and p.is_active;
      if new.is_active and v_count>=2 then raise exception 'Limite máximo de dois proprietários ativos atingido.'; end if;
    end if;
    return new;
  end if;
  if new.role='owner'::public.app_role and (old.role is distinct from new.role or (not old.is_active and new.is_active)) then
    select count(*) into v_count from public.profiles p where p.role='owner'::public.app_role and p.is_active and p.id<>new.id;
    if new.is_active and v_count>=2 then raise exception 'Limite máximo de dois proprietários ativos atingido.'; end if;
  end if;
  if old.role='owner'::public.app_role and old.is_active and (new.role is distinct from old.role or not new.is_active) then
    select count(*) into v_count from public.profiles p where p.role='owner'::public.app_role and p.is_active and p.id<>old.id;
    if v_count<1 then raise exception 'O único proprietário ativo não pode ser desativado ou removido.'; end if;
  end if;
  return new;
end;
$$;
drop trigger if exists profiles_owner_limits on public.profiles;
create trigger profiles_owner_limits before insert or update or delete on public.profiles
for each row execute function public.enforce_owner_account_limits();

create or replace function public.protect_profile_access_fields()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
  if (new.role is distinct from old.role
      or new.is_active is distinct from old.is_active
      or new.deactivated_at is distinct from old.deactivated_at)
     and coalesce((select auth.jwt()->>'role'),'') <> 'service_role'
     and not public.is_owner_aal2() then
    raise exception 'Alteração de função ou status exige serviço administrativo ou proprietário com MFA.';
  end if;
  return new;
end;
$$;
-- PostgreSQL orders same-kind triggers alphabetically. Run authorization
-- before owner-count enforcement so unauthorized role changes are rejected
-- by the access guard, not masked by the owner limit.
drop trigger if exists profiles_protect_access_fields on public.profiles;
drop trigger if exists profiles_00_protect_access_fields on public.profiles;
create trigger profiles_00_protect_access_fields before update on public.profiles
for each row execute function public.protect_profile_access_fields();

alter table public.permission_catalog enable row level security;
alter table public.role_permissions enable row level security;
alter table public.user_permissions enable row level security;
alter table public.role_availability enable row level security;
alter table public.access_audit_logs enable row level security;
alter table public.user_invitations enable row level security;

drop policy if exists "Owners manage permission catalog" on public.permission_catalog;
create policy "Owners manage permission catalog" on public.permission_catalog for all to authenticated
using (public.is_owner_aal2()) with check (public.is_owner_aal2());
drop policy if exists "Owners manage role permissions" on public.role_permissions;
create policy "Owners manage role permissions" on public.role_permissions for all to authenticated
using (public.is_owner_aal2()) with check (public.is_owner_aal2());
drop policy if exists "Users read own permissions" on public.user_permissions;
create policy "Users read own permissions" on public.user_permissions for select to authenticated
using (user_id=(select auth.uid()));
drop policy if exists "Owners manage user permissions" on public.user_permissions;
create policy "Owners manage user permissions" on public.user_permissions for all to authenticated
using (public.is_owner_aal2()) with check (public.is_owner_aal2());
drop policy if exists "Owners manage role availability" on public.role_availability;
create policy "Owners manage role availability" on public.role_availability for all to authenticated
using (public.is_owner_aal2()) with check (public.is_owner_aal2());
drop policy if exists "Owners read access audit logs" on public.access_audit_logs;
create policy "Owners read access audit logs" on public.access_audit_logs for select to authenticated
using (public.is_owner_aal2());
drop policy if exists "Owners manage invitations" on public.user_invitations;
create policy "Owners manage invitations" on public.user_invitations for all to authenticated
using (public.is_owner_aal2()) with check (public.is_owner_aal2());

drop policy if exists "Profiles owner manage" on public.profiles;
create policy "Profiles owner manage" on public.profiles for all to authenticated
using (public.is_owner_aal2()) with check (public.is_owner_aal2());
drop policy if exists "Profiles active users own row" on public.profiles;
create policy "Profiles active users own row" on public.profiles for select to authenticated
using (id=(select auth.uid()) and is_active);

grant select on public.permission_catalog, public.role_permissions, public.user_permissions, public.role_availability to authenticated;
grant select on public.access_audit_logs, public.user_invitations to authenticated;
grant all on public.permission_catalog, public.role_permissions, public.user_permissions, public.role_availability, public.access_audit_logs, public.user_invitations to service_role;


-- Enforce active status and permission-aware, row-scoped access in PostgreSQL.
-- Owners retain access only with AAL2; staff access is limited by role permission
-- and the barber_id/customer_id relationship, not by UI visibility.
drop policy if exists "Barbers read own appointments" on public.appointments;
create policy "Barbers read own appointments" on public.appointments
for select to authenticated
using (
  barber_id = (select auth.uid())
  and public.has_app_permission('barber.schedule.view')
);
drop policy if exists "Reception reads appointments" on public.appointments;
create policy "Reception reads appointments" on public.appointments
for select to authenticated
using (
  public.has_app_permission('reception.schedule.view')
);
drop policy if exists "Owners read appointments with MFA" on public.appointments;
create policy "Owners read appointments with MFA" on public.appointments
for select to authenticated
using (public.is_owner_aal2());

drop policy if exists "Barbers read own queue entries" on public.queue_entries;
create policy "Barbers read own queue entries" on public.queue_entries
for select to authenticated
using (
  barber_id = (select auth.uid())
  and public.has_app_permission('barber.dashboard')
);
drop policy if exists "Reception reads queue entries" on public.queue_entries;
create policy "Reception reads queue entries" on public.queue_entries
for select to authenticated
using (public.has_app_permission('reception.queue.view'));
drop policy if exists "Owners read queue entries with MFA" on public.queue_entries;
create policy "Owners read queue entries with MFA" on public.queue_entries
for select to authenticated
using (public.is_owner_aal2());

drop policy if exists "Barbers read reviews for own appointments" on public.reviews;
create policy "Barbers read reviews for own appointments" on public.reviews
for select to authenticated
using (
  exists (
    select 1 from public.appointments a
    where a.id = reviews.appointment_id
      and a.barber_id = (select auth.uid())
  )
  and public.has_app_permission('barber.history.view')
);
drop policy if exists "Owners read reviews with MFA" on public.reviews;
create policy "Owners read reviews with MFA" on public.reviews
for select to authenticated
using (public.is_owner_aal2());

-- The profile guard rejects inactive sessions on protected server-rendered routes.
-- Keep permission tables inaccessible to anonymous clients.


-- Replace legacy permissive policies so inactive sessions cannot keep access
-- through an older policy. PostgreSQL combines permissive policies with OR.
drop policy if exists "Owner MFA manages barber time off" on public.barber_time_off;
create policy "Owner MFA manages barber time off" on public.barber_time_off
for all to authenticated using (public.is_owner_aal2()) with check (public.is_owner_aal2());

drop policy if exists "Owner MFA manages working hours" on public.barber_working_hours;
create policy "Owner MFA manages working hours" on public.barber_working_hours
for all to authenticated using (public.is_owner_aal2()) with check (public.is_owner_aal2());

drop policy if exists "Owner MFA manages barbers" on public.barbers;
create policy "Owner MFA manages barbers" on public.barbers
for all to authenticated using (public.is_owner_aal2()) with check (public.is_owner_aal2());

drop policy if exists "Owner MFA manages services" on public.services;
create policy "Owner MFA manages services" on public.services
for all to authenticated using (public.is_owner_aal2()) with check (public.is_owner_aal2());

drop policy if exists "Customers can read their own profile" on public.profiles;
create policy "Customers can read their own profile" on public.profiles
for select to authenticated
using (id = (select auth.uid()) and is_active);

drop policy if exists "Customers can update safe profile fields" on public.profiles;
create policy "Customers can update safe profile fields" on public.profiles
for update to authenticated
using (id = (select auth.uid()) and is_active)
with check (id = (select auth.uid()) and is_active);

drop policy if exists "Customers can read their own appointments" on public.appointments;
create policy "Customers can read their own appointments" on public.appointments
for select to authenticated
using (
  customer_id = (select auth.uid())
  and exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.is_active
  )
);

drop policy if exists "Customers can read their own queue entries" on public.queue_entries;
create policy "Customers can read their own queue entries" on public.queue_entries
for select to authenticated
using (
  customer_id = (select auth.uid())
  and exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.is_active
  )
);

drop policy if exists "Reviews visible when published or owned" on public.reviews;
create policy "Reviews visible when published or owned" on public.reviews
for select to anon, authenticated
using (
  published = true
  or (
    customer_id = (select auth.uid())
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.is_active
    )
  )
);

-- Client SQL privileges remain narrower than the RLS policy surface.
-- Only owners with AAL2 may change account roles or activation status;
-- protect_profile_access_fields() enforces this at the database boundary.
grant update (role, is_active, deactivated_at) on public.profiles to authenticated;
grant update (enabled) on public.role_availability to authenticated;
