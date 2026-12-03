begin;

create extension if not exists pgtap with schema extensions;
select plan(21);

-- Disposable fixtures: this suite runs only against the local Supabase database.
insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  is_sso_user, is_anonymous
) values
  ('10000000-0000-4000-8000-000000000001','authenticated','authenticated','barber-a@test.invalid','test-hash',now(),'{"provider":"email","providers":["email"]}','{"full_name":"Barbeiro A"}',now(),now(),false,false),
  ('10000000-0000-4000-8000-000000000002','authenticated','authenticated','barber-b@test.invalid','test-hash',now(),'{"provider":"email","providers":["email"]}','{"full_name":"Barbeiro B"}',now(),now(),false,false),
  ('10000000-0000-4000-8000-000000000003','authenticated','authenticated','customer-a@test.invalid','test-hash',now(),'{"provider":"email","providers":["email"]}','{"full_name":"Cliente A"}',now(),now(),false,false),
  ('10000000-0000-4000-8000-000000000004','authenticated','authenticated','customer-b@test.invalid','test-hash',now(),'{"provider":"email","providers":["email"]}','{"full_name":"Cliente B"}',now(),now(),false,false),
  ('10000000-0000-4000-8000-000000000005','authenticated','authenticated','owner-test@test.invalid','test-hash',now(),'{"provider":"email","providers":["email"]}','{"full_name":"Proprietário Teste"}',now(),now(),false,false),
  ('10000000-0000-4000-8000-000000000006','authenticated','authenticated','owner-two@test.invalid','test-hash',now(),'{"provider":"email","providers":["email"]}','{"full_name":"Proprietário Dois"}',now(),now(),false,false),
  ('10000000-0000-4000-8000-000000000007','authenticated','authenticated','owner-three@test.invalid','test-hash',now(),'{"provider":"email","providers":["email"]}','{"full_name":"Proprietário Três"}',now(),now(),false,false),
  ('10000000-0000-4000-8000-000000000008','authenticated','authenticated','admin-test@test.invalid','test-hash',now(),'{"provider":"email","providers":["email"]}','{"full_name":"Administrador Teste"}',now(),now(),false,false);

select set_config('request.jwt.claims','{"role":"service_role","aal":"aal2"}',true);
update public.profiles
set role = case id
  when '10000000-0000-4000-8000-000000000001' then 'barber'::public.app_role
  when '10000000-0000-4000-8000-000000000002' then 'barber'::public.app_role
  when '10000000-0000-4000-8000-000000000005' then 'owner'::public.app_role
  when '10000000-0000-4000-8000-000000000006' then 'owner'::public.app_role
  when '10000000-0000-4000-8000-000000000007' then 'owner'::public.app_role
  when '10000000-0000-4000-8000-000000000008' then 'administrator'::public.app_role
  else 'customer'::public.app_role
end,
is_active = case when id in ('10000000-0000-4000-8000-000000000007','10000000-0000-4000-8000-000000000008') then false else true end,
deactivated_at = case when id in ('10000000-0000-4000-8000-000000000007','10000000-0000-4000-8000-000000000008') then now() else null end
where id in (
  '10000000-0000-4000-8000-000000000001',
  '10000000-0000-4000-8000-000000000002',
  '10000000-0000-4000-8000-000000000003',
  '10000000-0000-4000-8000-000000000004',
  '10000000-0000-4000-8000-000000000005',
  '10000000-0000-4000-8000-000000000006',
  '10000000-0000-4000-8000-000000000007',
  '10000000-0000-4000-8000-000000000008'
);
insert into public.barbers(id,display_name,active,can_call_customers,commission_percent)
values
  ('10000000-0000-4000-8000-000000000001','Barbeiro A',true,true,40),
  ('10000000-0000-4000-8000-000000000002','Barbeiro B',true,true,40);

insert into public.services(id,name,duration_minutes,price_cents,active)
values ('40000000-0000-4000-8000-000000000001','Serviço Teste RLS',40,4000,true);

insert into public.appointments(
  id,customer_id,barber_id,service_id,starts_at,ends_at,status,
  customer_name_snapshot,service_name_snapshot,price_cents_snapshot
)
select
  '20000000-0000-4000-8000-000000000001',
  '10000000-0000-4000-8000-000000000003',
  '10000000-0000-4000-8000-000000000001',
  s.id, now()+interval '1 day', now()+interval '1 day 40 minutes',
  'confirmed','Cliente A',s.name,s.price_cents
from public.services s where s.id='40000000-0000-4000-8000-000000000001';

insert into public.appointments(
  id,customer_id,barber_id,service_id,starts_at,ends_at,status,
  customer_name_snapshot,service_name_snapshot,price_cents_snapshot
)
select
  '20000000-0000-4000-8000-000000000002',
  '10000000-0000-4000-8000-000000000004',
  '10000000-0000-4000-8000-000000000002',
  s.id, now()+interval '2 days', now()+interval '2 days 40 minutes',
  'confirmed','Cliente B',s.name,s.price_cents
from public.services s order by s.created_at limit 1;

insert into public.queue_entries(id,customer_id,barber_id,appointment_id,status,position)
values
  ('30000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','waiting',1),
  ('30000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000004','10000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000002','waiting',1);

-- Barber A must see only A's own schedule and queue.
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal1"}',true);
select is((select count(*)::int from public.appointments),1,'barbeiro A vê somente seu agendamento');
select is((select count(*)::int from public.appointments where barber_id='10000000-0000-4000-8000-000000000002'),0,'barbeiro A não acessa agendamento do barbeiro B');
select is((select count(*)::int from public.queue_entries),1,'barbeiro A vê somente sua fila');
select ok(public.has_app_permission('barber.schedule.view'),'permissão de agenda ativa é reconhecida no PostgreSQL');

-- A blocked barber must lose data access even while a JWT still exists.
reset role;
select set_config('request.jwt.claims','{"role":"service_role","aal":"aal2"}',true);
update public.profiles set is_active=false,deactivated_at=now()
where id='10000000-0000-4000-8000-000000000001';

set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal1"}',true);
select is((select count(*)::int from public.appointments),0,'barbeiro bloqueado não lê agendamentos');
select ok(not public.has_app_permission('barber.schedule.view'),'barbeiro bloqueado perde permissões no PostgreSQL');

-- Owner access requires both an active owner profile and AAL2.
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000005',true);
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000005","role":"authenticated","aal":"aal1"}',true);
select ok(not public.is_owner_aal2(),'proprietário sem AAL2 não recebe acesso privilegiado');
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000005","role":"authenticated","aal":"aal2"}',true);
select ok(public.is_owner_aal2(),'proprietário ativo com AAL2 recebe acesso privilegiado');

-- Owner limit and owner-controlled administrator activation.
select ok(
  has_column_privilege('authenticated','public.profiles','is_active','UPDATE'),
  'authenticated pode emitir UPDATE na coluna protegida, mas o RLS e o trigger decidem quem pode alterar'
);

select ok(
  not has_table_privilege('authenticated','public.profiles','UPDATE'),
  'authenticated não possui UPDATE irrestrito na tabela profiles'
);
select ok(
  position('pg_advisory_xact_lock' in pg_get_functiondef('public.enforce_owner_account_limits()'::regprocedure)) > 0,
  'limite global de proprietários usa bloqueio transacional para serializar concorrência'
);

-- A barber has column-level UPDATE grants but must never change protected access fields.
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',true);
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal1"}',true);
select throws_ok(
  'update public.profiles set role=''administrator'' where id=''10000000-0000-4000-8000-000000000002''',
  'P0001',
  'Alteração de função ou status exige serviço administrativo ou proprietário com MFA.',
  'barbeiro não consegue se promover a administrador'
);
select throws_ok(
  'update public.profiles set role=''owner'' where id=''10000000-0000-4000-8000-000000000002''',
  'P0001',
  'Alteração de função ou status exige serviço administrativo ou proprietário com MFA.',
  'barbeiro não consegue se promover a proprietário'
);
select throws_ok(
  'update public.profiles set is_active=false,deactivated_at=now() where id=''10000000-0000-4000-8000-000000000002''',
  'P0001',
  'Alteração de função ou status exige serviço administrativo ou proprietário com MFA.',
  'barbeiro não consegue alterar o próprio status de acesso'
);
select is(
  (select count(*)::int from public.profiles where id='10000000-0000-4000-8000-000000000001'),
  0,
  'barbeiro não consegue consultar o perfil de outro usuário'
);
reset role;
reset role;
select set_config('request.jwt.claims','{"role":"service_role","aal":"aal2"}',true);
update public.profiles set role='owner',is_active=true,deactivated_at=null
where id='10000000-0000-4000-8000-000000000006';
select throws_ok(
  'update public.profiles set role=''owner'',is_active=true,deactivated_at=null where id=''10000000-0000-4000-8000-000000000007''',
  'P0001',
  'Limite máximo de dois proprietários ativos atingido.',
  'PostgreSQL impede ativar um terceiro proprietário'
);

set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000008',true);
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000008","role":"authenticated","aal":"aal1"}',true);
update public.profiles set is_active=true,deactivated_at=null
where id='10000000-0000-4000-8000-000000000008';
reset role;
select is((select is_active from public.profiles where id='10000000-0000-4000-8000-000000000008'),false,'administrador inativo não consegue ativar a própria conta');

set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000005',true);
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000005","role":"authenticated","aal":"aal2"}',true);
select is((select enabled from public.role_availability where role='administrator'),false,'convites de administrador começam desabilitados');
update public.role_availability set enabled=true where role='administrator';
update public.profiles set is_active=true,deactivated_at=null
where id='10000000-0000-4000-8000-000000000008';
reset role;
select is((select is_active from public.profiles where id='10000000-0000-4000-8000-000000000008'),true,'proprietário AAL2 pode liberar e ativar administrador');


-- The reservation relies on the case-insensitive unique index so retries and
-- simultaneous requests cannot create two pending invitations for one email.
insert into public.user_invitations(email,intended_role,invited_by,auth_user_id,status)
values ('Invite-Unique@Test.Invalid','barber'::public.app_role,
        '10000000-0000-4000-8000-000000000005',null,'pending');
select throws_ok(
  $insert into public.user_invitations(email,intended_role,invited_by,auth_user_id,status)
    values ('invite-unique@test.invalid','barber'::public.app_role,
            '10000000-0000-4000-8000-000000000005',null,'pending')$,
  '23505',
  'duplicate key value violates unique constraint "user_invitations_one_pending_email"',
  'PostgreSQL rejects a duplicate pending invitation regardless of email casing'
);
update public.user_invitations set status='revoked'
where lower(email)='invite-unique@test.invalid' and status='pending';
insert into public.user_invitations(email,intended_role,invited_by,auth_user_id,status)
values ('invite-unique@test.invalid','barber'::public.app_role,
        '10000000-0000-4000-8000-000000000005',null,'pending');
select is(
  (select count(*)::int from public.user_invitations
   where lower(email)='invite-unique@test.invalid' and status='pending'),
  1,
  'a new invitation is allowed after the previous pending invitation is revoked'
);

select * from finish();
rollback;
