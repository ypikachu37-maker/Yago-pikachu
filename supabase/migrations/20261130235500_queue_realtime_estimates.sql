create or replace function private.recalculate_barber_queue(p_barber_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  with ordered as (
    select q.id,
      row_number() over (order by a.starts_at asc nulls last, q.checked_in_at asc, q.id asc)::integer as next_position,
      coalesce(sum(coalesce(s.duration_minutes,30)) over (
        order by a.starts_at asc nulls last, q.checked_in_at asc, q.id asc
        rows between unbounded preceding and 1 preceding
      ),0)::integer as next_wait
    from public.queue_entries q
    left join public.appointments a on a.id=q.appointment_id
    left join public.services s on s.id=a.service_id
    where q.barber_id=p_barber_id and q.status in ('waiting','called','in_service')
  )
  update public.queue_entries q
     set position=ordered.next_position,
         estimated_wait_minutes=ordered.next_wait
    from ordered where q.id=ordered.id;

  update public.queue_entries
     set position=null, estimated_wait_minutes=null
   where barber_id=p_barber_id and status in ('completed','cancelled');
end;
$$;
revoke all on function private.recalculate_barber_queue(uuid) from public, anon, authenticated;

create or replace function private.handle_queue_entry_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op='DELETE' then
    if old.barber_id is not null then perform private.recalculate_barber_queue(old.barber_id); end if;
    return old;
  end if;
  if tg_op='UPDATE' and old.barber_id is distinct from new.barber_id and old.barber_id is not null then
    perform private.recalculate_barber_queue(old.barber_id);
  end if;
  if new.barber_id is not null then perform private.recalculate_barber_queue(new.barber_id); end if;
  return new;
end;
$$;
revoke all on function private.handle_queue_entry_change() from public, anon, authenticated;

drop trigger if exists queue_entries_recalculate_positions on public.queue_entries;
create trigger queue_entries_recalculate_positions
after insert or delete or update of status,checked_in_at,barber_id,appointment_id
on public.queue_entries
for each row execute function private.handle_queue_entry_change();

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
  update public.appointments
     set status='checked_in', checked_in_at=now()
   where arrival_code_hash=p_code_hash
     and status in ('pending','confirmed')
     and checked_in_at is null
   returning * into v_appointment;
  if not found then return null; end if;

  insert into public.queue_entries(customer_id,barber_id,appointment_id,status,arrival_code_hash,checked_in_at)
  values(v_appointment.customer_id,v_appointment.barber_id,v_appointment.id,'waiting',p_code_hash,now())
  returning id into v_queue_id;

  perform private.recalculate_barber_queue(v_appointment.barber_id);
  select position into v_position from public.queue_entries where id=v_queue_id;
  return jsonb_build_object('queue_entry_id',v_queue_id,'position',v_position);
end;
$$;
revoke all on function public.check_in_appointment(text) from public, anon, authenticated;
grant execute on function public.check_in_appointment(text) to service_role;
