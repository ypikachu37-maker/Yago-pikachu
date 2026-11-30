-- YP Barber: core schema, customer data, appointments and queue.
-- All exposed tables use RLS. Privileged writes are performed by trusted server code only.
create extension if not exists pgcrypto;

create type public.app_role as enum ('customer', 'barber', 'reception', 'owner');
create type public.appointment_status as enum ('pending', 'confirmed', 'checked_in', 'completed', 'cancelled', 'no_show');
create type public.queue_status as enum ('waiting', 'called', 'in_service', 'completed', 'cancelled');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null check (char_length(full_name) between 2 and 120),
  phone text,
  role public.app_role not null default 'customer',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.barbers (
  id uuid primary key references public.profiles(id) on delete restrict,
  display_name text not null check (char_length(display_name) between 2 and 120),
  bio text,
  avatar_url text,
  active boolean not null default true,
  display_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table public.services (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(name) between 2 and 100),
  description text,
  duration_minutes integer not null check (duration_minutes between 5 and 360),
  price_cents integer not null check (price_cents >= 0),
  active boolean not null default true,
  display_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.profiles(id) on delete restrict,
  barber_id uuid not null references public.barbers(id) on delete restrict,
  service_id uuid not null references public.services(id) on delete restrict,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status public.appointment_status not null default 'pending',
  customer_name_snapshot text not null,
  service_name_snapshot text not null,
  price_cents_snapshot integer not null check (price_cents_snapshot >= 0),
  arrival_code_hash text,
  checked_in_at timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint appointments_valid_interval check (ends_at > starts_at),
  constraint appointments_arrival_hash_format check (arrival_code_hash is null or arrival_code_hash ~ '^[0-9a-f]{64}$')
);

create table public.queue_entries (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.profiles(id) on delete restrict,
  barber_id uuid references public.barbers(id) on delete set null,
  appointment_id uuid unique references public.appointments(id) on delete set null,
  status public.queue_status not null default 'waiting',
  position integer,
  estimated_wait_minutes integer,
  arrival_code_hash text,
  checked_in_at timestamptz not null default now(),
  called_at timestamptz,
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  constraint queue_position_positive check (position is null or position > 0),
  constraint queue_wait_nonnegative check (estimated_wait_minutes is null or estimated_wait_minutes >= 0),
  constraint queue_arrival_hash_format check (arrival_code_hash is null or arrival_code_hash ~ '^[0-9a-f]{64}$')
);

create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.profiles(id) on delete restrict,
  appointment_id uuid not null unique references public.appointments(id) on delete restrict,
  rating smallint not null check (rating between 1 and 5),
  comment text check (comment is null or char_length(comment) <= 1000),
  published boolean not null default false,
  created_at timestamptz not null default now()
);

create index appointments_customer_starts_idx on public.appointments(customer_id, starts_at desc);
create index appointments_barber_starts_idx on public.appointments(barber_id, starts_at);
create index appointments_status_starts_idx on public.appointments(status, starts_at);
create index queue_entries_customer_created_idx on public.queue_entries(customer_id, created_at desc);
create index queue_entries_status_created_idx on public.queue_entries(status, created_at);
create index reviews_published_created_idx on public.reviews(published, created_at desc);

create function public.set_updated_at()
returns trigger language plpgsql set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger profiles_set_updated_at before update on public.profiles
for each row execute function public.set_updated_at();
create trigger appointments_set_updated_at before update on public.appointments
for each row execute function public.set_updated_at();

alter table public.profiles enable row level security;
alter table public.barbers enable row level security;
alter table public.services enable row level security;
alter table public.appointments enable row level security;
alter table public.queue_entries enable row level security;
alter table public.reviews enable row level security;

revoke all on public.profiles, public.barbers, public.services, public.appointments, public.queue_entries, public.reviews from anon, authenticated;
grant select on public.barbers, public.services to anon, authenticated;
grant select on public.profiles, public.appointments, public.queue_entries, public.reviews to authenticated;
grant update (full_name, phone) on public.profiles to authenticated;

create policy "Customers can read their own profile"
on public.profiles for select to authenticated
using ((select auth.uid()) = id);
create policy "Customers can update safe profile fields"
on public.profiles for update to authenticated
using ((select auth.uid()) = id)
with check ((select auth.uid()) = id);
create policy "Active barbers are public"
on public.barbers for select to anon, authenticated using (active = true);
create policy "Active services are public"
on public.services for select to anon, authenticated using (active = true);
create policy "Customers can read their own appointments"
on public.appointments for select to authenticated
using ((select auth.uid()) = customer_id);
create policy "Customers can read their own queue entries"
on public.queue_entries for select to authenticated
using ((select auth.uid()) = customer_id);
create policy "Customers can read published reviews"
on public.reviews for select to anon, authenticated using (published = true);
create policy "Customers can read their own reviews"
on public.reviews for select to authenticated using ((select auth.uid()) = customer_id);

-- No direct client write policies for appointments, queue, staff or reviews.
-- All such operations must pass through validated server endpoints.
alter table public.profiles replica identity full;
alter table public.appointments replica identity full;
alter table public.queue_entries replica identity full;

do $$ begin
  alter publication supabase_realtime add table public.appointments;
exception when duplicate_object then null; end $$;
do $$ begin
  alter publication supabase_realtime add table public.queue_entries;
exception when duplicate_object then null; end $$;

insert into public.services (name, description, duration_minutes, price_cents, display_order)
values
  ('Corte tradicional', 'Corte personalizado e acabamento.', 40, 4000, 1),
  ('Barba', 'Desenho e cuidado completo da barba.', 30, 3000, 2),
  ('Combo corte + barba', 'Corte e barba em uma experiência completa.', 60, 6500, 3)
on conflict (name) do nothing;
