create extension if not exists btree_gist;

alter table public.appointments
  add constraint appointments_no_barber_overlap
  exclude using gist (
    barber_id with =,
    tstzrange(starts_at, ends_at, '[)') with &&
  )
  where (status in ('pending', 'confirmed', 'checked_in'));

create unique index appointments_one_active_per_customer_day
  on public.appointments (
    customer_id,
    ((starts_at at time zone 'America/Fortaleza')::date)
  )
  where (status in ('pending', 'confirmed', 'checked_in'));

create schema if not exists private;

create or replace function private.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  supplied_name text;
begin
  supplied_name := nullif(trim(coalesce(new.raw_user_meta_data ->> 'full_name', '')), '');
  if supplied_name is null or char_length(supplied_name) < 2 then
    supplied_name := 'Cliente YP';
  end if;

  insert into public.profiles (id, full_name, role)
  values (new.id, left(supplied_name, 120), 'customer')
  on conflict (id) do nothing;

  return new;
end;
$$;

revoke all on function private.handle_new_auth_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created_yp_profile on auth.users;
create trigger on_auth_user_created_yp_profile
  after insert on auth.users
  for each row execute function private.handle_new_auth_user();
