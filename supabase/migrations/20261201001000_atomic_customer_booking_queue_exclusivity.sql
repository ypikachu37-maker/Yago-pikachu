-- Atomic customer exclusivity across appointments and walk-in queue entries.
-- This migration is additive and preserves existing rows.
begin;

do $$
begin
  if exists (
    select 1 from public.appointments
    where status in ('pending','confirmed','checked_in')
    group by customer_id having count(*) > 1
  ) then
    raise exception 'Cannot add active appointment uniqueness: duplicate active customer appointments exist.';
  end if;
  if exists (
    select 1 from public.queue_entries
    where status in ('waiting','called','in_service')
    group by customer_id having count(*) > 1
  ) then
    raise exception 'Cannot add active queue uniqueness: duplicate active customer queue entries exist.';
  end if;
end $$;

create unique index if not exists appointments_one_active_per_customer
  on public.appointments(customer_id)
  where status in ('pending','confirmed','checked_in');

create unique index if not exists queue_entries_one_active_per_customer
  on public.queue_entries(customer_id)
  where status in ('waiting','called','in_service');

create or replace function private.enforce_customer_service_exclusivity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_customer_id uuid;
begin
  v_customer_id := new.customer_id;

  -- Serialize every booking/queue transition for the same customer.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_customer_id::text, 731942)
  );

  if tg_table_name = 'appointments' then
    if new.status in ('pending','confirmed','checked_in') then
      if exists (
        select 1
          from public.queue_entries q
         where q.customer_id = v_customer_id
           and q.status in ('waiting','called','in_service')
           and (new.id is null or q.appointment_id is distinct from new.id)
      ) then
        raise exception using
          errcode = '23505',
          message = 'CUSTOMER_ALREADY_IN_QUEUE';
      end if;
    end if;
  elsif tg_table_name = 'queue_entries' then
    if new.status in ('waiting','called','in_service') then
      if exists (
        select 1
          from public.appointments a
         where a.customer_id = v_customer_id
           and a.status in ('pending','confirmed','checked_in')
           and (new.appointment_id is null or a.id is distinct from new.appointment_id)
      ) then
        raise exception using
          errcode = '23505',
          message = 'CUSTOMER_HAS_ACTIVE_APPOINTMENT';
      end if;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists appointments_customer_exclusivity on public.appointments;
create trigger appointments_customer_exclusivity
before insert or update of customer_id, status on public.appointments
for each row execute function private.enforce_customer_service_exclusivity();

drop trigger if exists queue_entries_customer_exclusivity on public.queue_entries;
create trigger queue_entries_customer_exclusivity
before insert or update of customer_id, status, appointment_id on public.queue_entries
for each row execute function private.enforce_customer_service_exclusivity();

create or replace function public.check_in_appointment(p_code_hash text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_appointment public.appointments%rowtype;
  v_queue_id uuid;
  v_position integer;
begin
  if p_code_hash is null or p_code_hash !~ '^[0-9a-f]{64}$' then
    return null;
  end if;

  select * into v_appointment
    from public.appointments
   where arrival_code_hash = p_code_hash
   limit 1;

  if not found then
    return null;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_appointment.customer_id::text, 731942)
  );

  select * into v_appointment
    from public.appointments
   where id = v_appointment.id
   for update;

  if v_appointment.status = 'checked_in' then
    select q.id, q.position into v_queue_id, v_position
      from public.queue_entries q
     where q.appointment_id = v_appointment.id
     limit 1;

    if v_queue_id is not null then
      return jsonb_build_object(
        'queue_entry_id', v_queue_id,
        'position', v_position,
        'already_checked_in', true
      );
    end if;
  end if;

  if v_appointment.status not in ('pending','confirmed') or v_appointment.checked_in_at is not null then
    return null;
  end if;

  update public.appointments
     set status = 'checked_in',
         checked_in_at = pg_catalog.now()
   where id = v_appointment.id;

  insert into public.queue_entries(
    customer_id, barber_id, appointment_id, status,
    arrival_code_hash, checked_in_at
  )
  values (
    v_appointment.customer_id, v_appointment.barber_id, v_appointment.id,
    'waiting', p_code_hash, pg_catalog.now()
  )
  on conflict (appointment_id) do nothing;

  select q.id, q.position into v_queue_id, v_position
    from public.queue_entries q
   where q.appointment_id = v_appointment.id
   limit 1;

  perform private.recalculate_barber_queue(v_appointment.barber_id);

  select q.position into v_position
    from public.queue_entries q
   where q.id = v_queue_id;

  return jsonb_build_object(
    'queue_entry_id', v_queue_id,
    'position', v_position,
    'already_checked_in', false
  );
end;
$$;

revoke all on function public.check_in_appointment(text) from public, anon, authenticated;
grant execute on function public.check_in_appointment(text) to service_role;

revoke all on function private.enforce_customer_service_exclusivity() from public, anon, authenticated;

commit;
