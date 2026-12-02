begin;

create extension if not exists pgtap with schema extensions;
select plan(48);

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
  ('10000000-0000-4000-8000-000000000008','authenticated','authenticated','admin-test@test.invalid','test-hash',now(),'{"provider":"email","providers":["email"]}','{"full_name":"Administrador Teste"}',now(),now(),false,false),
  ('10000000-0000-4000-8000-000000000009','authenticated','authenticated','reception-test@test.invalid','test-hash',now(),'{"provider":"email","providers":["email"]}','{"full_name":"Recepção Teste"}',now(),now(),false,false),
  ('10000000-0000-4000-8000-000000000010','authenticated','authenticated','expired-invite@test.invalid','test-hash',now(),'{"provider":"email","providers":["email"]}','{"full_name":"Convite Expirado"}',now(),now(),false,false),
  ('10000000-0000-4000-8000-000000000011','authenticated','authenticated','revoked-invite@test.invalid','test-hash',now(),'{"provider":"email","providers":["email"]}','{"full_name":"Convite Revogado"}',now(),now(),false,false),
  ('10000000-0000-4000-8000-000000000012','authenticated','authenticated','duplicate-invite@test.invalid','test-hash',now(),'{"provider":"email","providers":["email"]}','{"full_name":"Convite Duplicado"}',now(),now(),false,false),
  ('10000000-0000-4000-8000-000000000013','authenticated','authenticated','missing-profile@test.invalid','test-hash',now(),'{"provider":"email","providers":["email"]}','{"full_name":"Perfil Ausente"}',now(),now(),false,false);

select set_config('request.jwt.claims','{"role":"service_role","aal":"aal2"}',true);
update public.profiles
set role = case id
  when '10000000-0000-4000-8000-000000000001' then 'barber'::public.app_role
  when '10000000-0000-4000-8000-000000000002' then 'barber'::public.app_role
  when '10000000-0000-4000-8000-000000000011' then 'barber'::public.app_role
  when '10000000-0000-4000-8000-000000000005' then 'owner'::public.app_role
  when '10000000-0000-4000-8000-000000000006' then 'owner'::public.app_role
  when '10000000-0000-4000-8000-000000000008' then 'administrator'::public.app_role
  when '10000000-0000-4000-8000-000000000009' then 'reception'::public.app_role
  when '10000000-0000-4000-8000-000000000010' then 'barber'::public.app_role
  else 'customer'::public.app_role
end,
is_active = case when id in ('10000000-0000-4000-8000-000000000006','10000000-0000-4000-8000-000000000007','10000000-0000-4000-8000-000000000008') then false else true end,
deactivated_at = case when id in ('10000000-0000-4000-8000-000000000006','10000000-0000-4000-8000-000000000007','10000000-0000-4000-8000-000000000008') then now() else null end
where id in (
  '10000000-0000-4000-8000-000000000001',
  '10000000-0000-4000-8000-000000000002',
  '10000000-0000-4000-8000-000000000003',
  '10000000-0000-4000-8000-000000000004',
  '10000000-0000-4000-8000-000000000005',
  '10000000-0000-4000-8000-000000000006',
  '10000000-0000-4000-8000-000000000007',
  '10000000-0000-4000-8000-000000000008',
  '10000000-0000-4000-8000-000000000009',
  '10000000-0000-4000-8000-000000000010',
  '10000000-0000-4000-8000-000000000011',
  '10000000-0000-4000-8000-000000000012',
  '10000000-0000-4000-8000-000000000013'
);
insert into public.barbers(id,display_name,active,can_call_customers,commission_percent)
values
  ('10000000-0000-4000-8000-000000000001','Barbeiro A',true,true,40),
  ('10000000-0000-4000-8000-000000000002','Barbeiro B',true,true,40);
insert into public.user_permissions(user_id,permission_key,enabled)
values ('10000000-0000-4000-8000-000000000001','barber.history.view',true);

insert into public.user_invitations(id,email,intended_role,invited_by,auth_user_id,status,expires_at)
values
  ('50000000-0000-4000-8000-000000000010','expired-invite@test.invalid','barber',null,'10000000-0000-4000-8000-000000000010','pending',now()-interval '1 day'),
  ('50000000-0000-4000-8000-000000000011','revoked-invite@test.invalid','barber','10000000-0000-4000-8000-000000000005','10000000-0000-4000-8000-000000000011','pending',now()+interval '7 days'),
  ('50000000-0000-4000-8000-000000000012','duplicate-invite@test.invalid','barber','10000000-0000-4000-8000-000000000005',null,'pending',now()+interval '7 days');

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
select ok(not public.has_app_permission('reception.queue.insert'),'barbeiro não recebe permissão exclusiva da recepção');

-- Reception is limited to reception permissions and cannot use owner-only controls.
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000009',true);
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000009","role":"authenticated","aal":"aal1"}',true);
select ok(public.has_app_permission('reception.queue.view'),'recepção recebe a permissão operacional configurada');
select ok(not public.has_app_permission('staff.permissions.manage'),'recepção não recebe permissão de gestão de equipe');
select ok(not public.is_owner_aal2(),'recepção não recebe acesso exclusivo de proprietário');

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
select is((select count(*)::int from public.user_permissions),0,'usuário bloqueado não consulta suas permissões individuais');

-- Owner access requires both an active owner profile and AAL2.
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000005',true);
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000005","role":"authenticated","aal":"aal1"}',true);
select ok(not public.is_owner_aal2(),'proprietário sem AAL2 não recebe acesso privilegiado');
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000005","role":"authenticated","aal":"aal2"}',true);
select ok(public.is_owner_aal2(),'proprietário ativo com AAL2 recebe acesso privilegiado');

-- Owner limit and owner-controlled administrator activation.
select ok(
  not has_column_privilege('authenticated','public.profiles','role','UPDATE')
  and not has_column_privilege('authenticated','public.profiles','is_active','UPDATE')
  and not has_column_privilege('authenticated','public.profiles','deactivated_at','UPDATE')
  and not has_column_privilege('authenticated','public.role_availability','enabled','UPDATE'),
  'colunas de função, status e disponibilidade só podem ser alteradas pelas APIs administrativas auditadas'
);
reset role;
select set_config('request.jwt.claims','{"role":"service_role","aal":"aal2"}',true);
select throws_ok(
  'update public.profiles set role=''owner'',is_active=true,deactivated_at=null where id=''10000000-0000-4000-8000-000000000007''',
  'P0001',
  'Limite máximo de dois proprietários atingido.',
  'PostgreSQL reserva a segunda vaga mesmo com proprietário inativo'
);
update public.profiles set is_active=true,deactivated_at=null
where id='10000000-0000-4000-8000-000000000006';
select throws_ok(
  'delete from public.profiles where id=''10000000-0000-4000-8000-000000000005''',
  'P0001',
  'Contas de proprietário não podem ser excluídas; bloqueie o acesso se necessário.',
  'PostgreSQL impede excluir uma conta de proprietário'
);
select throws_ok(
  'update public.profiles set role=''administrator'' where id=''10000000-0000-4000-8000-000000000006''',
  'P0001',
  'A função de proprietário não pode ser rebaixada.',
  'PostgreSQL impede rebaixar uma conta de proprietário'
);

set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000008',true);
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000008","role":"authenticated","aal":"aal1"}',true);
select throws_ok(
  'update public.profiles set is_active=true,deactivated_at=null where id=''10000000-0000-4000-8000-000000000008''',
  '42501',
  'permission denied for table profiles',
  'administrador não consegue ativar a própria conta diretamente'
);
reset role;
select is((select is_active from public.profiles where id='10000000-0000-4000-8000-000000000008'),false,'administrador inativo não consegue ativar a própria conta');

set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000005',true);
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000005","role":"authenticated","aal":"aal2"}',true);
select is((select enabled from public.role_availability where role='administrator'),false,'convites de administrador começam desabilitados');
reset role;
select set_config('request.jwt.claims','{"role":"service_role","aal":"aal2"}',true);
set local role service_role;
select public.set_role_availability('administrator','true','10000000-0000-4000-8000-000000000005');
update public.profiles set is_active=true,deactivated_at=null
where id='10000000-0000-4000-8000-000000000008';
reset role;
select is((select is_active from public.profiles where id='10000000-0000-4000-8000-000000000008'),true,'proprietário AAL2 pode liberar e ativar administrador');

-- Owner-defined administrator permissions are applied atomically; staff roles cannot cross areas.
set local role service_role;
select public.set_user_permissions(
  '10000000-0000-4000-8000-000000000008',
  '10000000-0000-4000-8000-000000000005',
  '{"reception.dashboard":false,"finance.dashboard.view":true}'::jsonb
);
select throws_ok(
  'select public.set_user_permissions(''10000000-0000-4000-8000-000000000002'',''10000000-0000-4000-8000-000000000005'',''{"reception.queue.insert":true}''::jsonb)',
  'P0001',
  'Barbeiro só pode receber permissões da área barber.',
  'proprietário não consegue conceder permissão da recepção a barbeiro'
);
select throws_ok(
  'select public.set_user_permissions(''10000000-0000-4000-8000-000000000009'',''10000000-0000-4000-8000-000000000005'',''{"finance.dashboard.view":true}''::jsonb)',
  'P0001',
  'Recepção só pode receber permissões da área reception.',
  'proprietário não consegue conceder permissão financeira à recepção'
);
reset role;

-- Administrators receive only the owner-defined overrides and never owner-only access.
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000008',true);
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000008","role":"authenticated","aal":"aal1"}',true);
select ok(not public.has_app_permission('reception.dashboard'),'override do proprietário pode retirar acesso operacional do administrador');
select ok(public.has_app_permission('finance.dashboard.view'),'override do proprietário pode liberar financeiro ao administrador');
select ok(not public.has_app_permission('staff.permissions.manage'),'administrador não pode receber permissões exclusivas de gestão de equipe');
select ok(not public.is_owner_aal2(),'administrador não recebe acesso exclusivo de proprietário');

-- Resetting an override suspends it without deleting its audit/history row.
reset role;
set local role service_role;
select public.set_user_permissions(
  '10000000-0000-4000-8000-000000000008',
  '10000000-0000-4000-8000-000000000005',
  '{"reception.dashboard":null}'::jsonb
);
reset role;
select is(
  (select count(*)::int from public.user_permissions
   where user_id='10000000-0000-4000-8000-000000000008'
     and permission_key='reception.dashboard' and suspended_at is not null),
  1,
  'restaurar permissão herdada suspende o override e preserva o registro'
);

-- Changing a role suspends previous permission overrides without deleting records.
reset role;
select set_config('request.jwt.claims','{"role":"service_role","aal":"aal2"}',true);
set local role service_role;
update public.profiles set role='barber' where id='10000000-0000-4000-8000-000000000008';
reset role;
select is(
  (select count(*)::int from public.user_permissions
   where user_id='10000000-0000-4000-8000-000000000008' and suspended_at is null),
  0,
  'mudança de função suspende todas as permissões individuais antigas'
);
select is(
  (select count(*)::int from public.user_permissions where user_id='10000000-0000-4000-8000-000000000008'),
  2,
  'mudança de função preserva os registros históricos de permissões'
);
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000008',true);
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000008","role":"authenticated","aal":"aal1"}',true);
select ok(not public.has_app_permission('finance.dashboard.view'),'permissão financeira antiga não sobrevive à mudança para barbeiro');

-- A customer cannot promote their own profile to administrator.
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000003',true);
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000003","role":"authenticated","aal":"aal1"}',true);
select throws_ok(
  'update public.profiles set role=''administrator'' where id=''10000000-0000-4000-8000-000000000003''',
  '42501',
  'permission denied for table profiles',
  'cliente não consegue promover a própria conta a administrador'
);
select throws_ok(
  'insert into public.user_permissions(user_id,permission_key,enabled) values (''10000000-0000-4000-8000-000000000003'',''staff.permissions.manage'',true)',
  '42501',
  'permission denied for table user_permissions',
  'usuário não consegue conceder permissões a si mesmo diretamente'
);
select ok(
  not has_function_privilege('authenticated','public.register_user_invitation(uuid,text,text,public.app_role,uuid)','EXECUTE')
  and not has_function_privilege('authenticated','public.set_user_permissions(uuid,uuid,jsonb)','EXECUTE')
  and not has_function_privilege('authenticated','public.set_role_availability(public.app_role,boolean,uuid)','EXECUTE'),
  'funções administrativas de convite, permissões e disponibilidade não são executáveis por usuários autenticados'
);
select ok(
  has_function_privilege('service_role','public.register_user_invitation(uuid,text,text,public.app_role,uuid)','EXECUTE')
  and has_function_privilege('service_role','public.set_user_permissions(uuid,uuid,jsonb)','EXECUTE')
  and has_function_privilege('service_role','public.set_role_availability(public.app_role,boolean,uuid)','EXECUTE'),
  'funções administrativas são acessíveis ao serviço do servidor'
);
reset role;
select set_config('request.jwt.claims','{"role":"service_role","aal":"aal2"}',true);
set local role service_role;

-- Invitation registration is atomic: duplicate email failure leaves the profile untouched.
select throws_ok(
  'select public.register_user_invitation(''10000000-0000-4000-8000-000000000012'',''duplicate-invite@test.invalid'',''Convite Duplicado'',''barber''::public.app_role,''10000000-0000-4000-8000-000000000005'')',
  '23505',
  null,
  'registro de convite duplicado falha'
);
select is(
  (select role::text from public.profiles where id='10000000-0000-4000-8000-000000000012'),
  'customer',
  'falha no convite não altera parcialmente a função do perfil'
);
select throws_ok(
  'select public.register_user_invitation(''10000000-0000-4000-8000-000000000012'',''duplicate-invite@test.invalid'',''Convite Duplicado'',''barber''::public.app_role,''10000000-0000-4000-8000-000000000002'')',
  'P0001',
  'Somente proprietário ativo pode enviar convites de equipe.',
  'barbeiro não consegue criar convites de equipe'
);
select public.set_role_availability('administrator'::public.app_role,false,'10000000-0000-4000-8000-000000000005');
select throws_ok(
  'select public.register_user_invitation(''10000000-0000-4000-8000-000000000012'',''disabled-admin@test.invalid'',''Convite Admin Desabilitado'',''administrator''::public.app_role,''10000000-0000-4000-8000-000000000005'')',
  'P0001',
  'Esta função está desabilitada pelo proprietário.',
  'administrador não pode ser convidado enquanto o proprietário não habilitar a função'
);
select is(
  (select count(*)::int from public.user_invitations where auth_user_id='10000000-0000-4000-8000-000000000012'),
  0,
  'tentativa de convite de administrador desabilitado não cria convite'
);

-- A failure after the invitation insert rolls back all database writes.
set local role service_role;
delete from public.profiles where id='10000000-0000-4000-8000-000000000013';
select throws_ok(
  'select public.register_user_invitation(''10000000-0000-4000-8000-000000000013'',''missing-profile@test.invalid'',''Perfil Ausente'',''barber''::public.app_role,''10000000-0000-4000-8000-000000000005'')',
  'P0001',
  'O perfil do Auth não foi criado; convite cancelado.',
  'falha após inserir convite reverte a transação'
);
select is(
  (select count(*)::int from public.user_invitations where auth_user_id='10000000-0000-4000-8000-000000000013'),
  0,
  'falha de registro não deixa convite órfão'
);
reset role;

-- Expired and revoked invitations cannot activate accounts.
reset role;
select set_config('request.jwt.claims','{"role":"service_role","aal":"aal2"}',true);
set local role service_role;
select is(
  (select count(*)::int from public.expire_pending_user_invitations()
   where auth_user_id='10000000-0000-4000-8000-000000000010'),
  1,
  'rotina de expiração identifica e processa convites vencidos'
);
reset role;
select is(
  public.complete_user_invitation('10000000-0000-4000-8000-000000000010','expired-invite@test.invalid')->>'status',
  'expired',
  'convite expirado é recusado'
);
select is(
  (select is_active from public.profiles where id='10000000-0000-4000-8000-000000000010'),
  false,
  'convite expirado não ativa o perfil'
);
set local role service_role;
select is(
  public.revoke_pending_user_invitation(
    (select id from public.user_invitations where auth_user_id='10000000-0000-4000-8000-000000000011'),
    '10000000-0000-4000-8000-000000000005'
  ),
  '10000000-0000-4000-8000-000000000011'::uuid,
  'proprietário pode revogar convite pendente e invalidar a identidade'
);
reset role;
select is(
  public.complete_user_invitation('10000000-0000-4000-8000-000000000011','revoked-invite@test.invalid')->>'status',
  'revoked',
  'convite revogado é recusado'
);
select is(
  (select is_active from public.profiles where id='10000000-0000-4000-8000-000000000011'),
  false,
  'convite revogado não ativa o perfil'
);

select * from finish();
rollback;
