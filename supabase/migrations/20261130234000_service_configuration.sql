-- Configuracoes sem seed de profissionais ou servicos.
alter table public.barbers add column if not exists can_call_customers boolean not null default false;
alter table public.barbers add column if not exists commission_percent numeric(5,2) not null default 0 check (commission_percent between 0 and 100);
create table if not exists public.barber_working_hours (
 id uuid primary key default gen_random_uuid(), barber_id uuid not null references public.barbers(id) on delete cascade,
 weekday smallint not null check (weekday between 0 and 6), opens_at time not null, closes_at time not null,
 break_starts_at time, break_ends_at time, active boolean not null default true, created_at timestamptz not null default now(),
 check (closes_at > opens_at),
 check ((break_starts_at is null and break_ends_at is null) or (break_starts_at is not null and break_ends_at is not null and break_starts_at >= opens_at and break_ends_at > break_starts_at and break_ends_at <= closes_at)),
 unique(barber_id, weekday)
);
create table if not exists public.barber_time_off (
 id uuid primary key default gen_random_uuid(), barber_id uuid not null references public.barbers(id) on delete cascade,
 starts_at timestamptz not null, ends_at timestamptz not null, reason text check (reason is null or char_length(reason) <= 300),
 created_at timestamptz not null default now(), check (ends_at > starts_at)
);
create index if not exists barber_hours_active_idx on public.barber_working_hours(barber_id,weekday) where active;
create index if not exists barber_time_off_range_idx on public.barber_time_off(barber_id,starts_at,ends_at);
alter table public.barber_working_hours enable row level security;
alter table public.barber_time_off enable row level security;
revoke select on public.barbers from anon, authenticated;
grant select (id,display_name,bio,avatar_url,active,display_order,created_at) on public.barbers to anon,authenticated;
drop policy if exists "Active barbers are public" on public.barbers;
create policy "Active barbers are public" on public.barbers for select to anon,authenticated using (active);
create policy "Owner MFA manages barbers" on public.barbers for all to authenticated
 using (exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='owner') and (select auth.jwt()->>'aal')='aal2')
 with check (exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='owner') and (select auth.jwt()->>'aal')='aal2');
grant select on public.barber_working_hours to anon,authenticated;
create policy "Working hours readable for availability" on public.barber_working_hours for select to anon,authenticated using (active);
create policy "Owner MFA manages working hours" on public.barber_working_hours for all to authenticated
 using (exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='owner') and (select auth.jwt()->>'aal')='aal2')
 with check (exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='owner') and (select auth.jwt()->>'aal')='aal2');
grant select,insert,update,delete on public.barber_time_off to authenticated;
create policy "Owner MFA manages barber time off" on public.barber_time_off for all to authenticated
 using (exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='owner') and (select auth.jwt()->>'aal')='aal2')
 with check (exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='owner') and (select auth.jwt()->>'aal')='aal2');
drop policy if exists "Active services are public" on public.services;
create policy "Active services are public" on public.services for select to anon,authenticated using (active);
create policy "Owner MFA manages services" on public.services for all to authenticated
 using (exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='owner') and (select auth.jwt()->>'aal')='aal2')
 with check (exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='owner') and (select auth.jwt()->>'aal')='aal2');
delete from public.services s where s.name in ('Corte tradicional','Barba','Combo corte + barba')
 and not exists(select 1 from public.appointments a where a.service_id=s.id);
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('barber-photos','barber-photos',true,5242880,array['image/jpeg','image/png','image/webp'])
 on conflict(id) do update set public=true,file_size_limit=5242880,allowed_mime_types=array['image/jpeg','image/png','image/webp'];
create policy "Public can view barber photos" on storage.objects for select to anon,authenticated using(bucket_id='barber-photos');
create policy "Owner MFA uploads barber photos" on storage.objects for insert to authenticated with check(bucket_id='barber-photos' and exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='owner') and (select auth.jwt()->>'aal')='aal2');
create policy "Owner MFA updates barber photos" on storage.objects for update to authenticated using(bucket_id='barber-photos' and exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='owner') and (select auth.jwt()->>'aal')='aal2') with check(bucket_id='barber-photos' and exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='owner') and (select auth.jwt()->>'aal')='aal2');
create policy "Owner MFA deletes barber photos" on storage.objects for delete to authenticated using(bucket_id='barber-photos' and exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='owner') and (select auth.jwt()->>'aal')='aal2');
