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
     set status = 'checked_in', checked_in_at = now()
   where arrival_code_hash = p_code_hash
     and status in ('pending','confirmed')
     and checked_in_at is null
   returning * into v_appointment;
  if not found then return null; end if;

  insert into public.queue_entries(customer_id,barber_id,appointment_id,status,arrival_code_hash,checked_in_at)
  values(v_appointment.customer_id,v_appointment.barber_id,v_appointment.id,'waiting',p_code_hash,now())
  returning id into v_queue_id;

  with ranked as (
    select q.id, row_number() over (
      order by a.starts_at asc nulls last, q.checked_in_at asc, q.id asc
    )::integer as new_position
    from public.queue_entries q
    left join public.appointments a on a.id=q.appointment_id
    where q.status in ('waiting','called','in_service')
      and q.barber_id=v_appointment.barber_id
  )
  update public.queue_entries q set position=ranked.new_position
  from ranked where q.id=ranked.id;

  select position into v_position from public.queue_entries where id=v_queue_id;
  return jsonb_build_object('queue_entry_id',v_queue_id,'position',v_position);
end;
$$;
revoke all on function public.check_in_appointment(text) from public, anon, authenticated;
grant execute on function public.check_in_appointment(text) to service_role;
