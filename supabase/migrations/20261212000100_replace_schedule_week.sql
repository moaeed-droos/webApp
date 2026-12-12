begin;

create function public.replace_schedule_week(p_source date, p_target date, p_expected_ids text[])
returns void language plpgsql security invoker set search_path = ''
as $$
begin
  if not public.is_schedule_member() then
    raise exception 'Schedule access required' using errcode = '42501';
  end if;
  if p_source is null or p_target is null or p_target <= p_source
     or extract(dow from p_source) <> 6 or extract(dow from p_target) <> 6 then
    raise exception 'Select a later schedule week' using errcode = '22023';
  end if;

  lock table public.sessions in share row exclusive mode;
  if not exists (select 1 from public.sessions where session_date between p_source and p_source + 6)
     or array(select id from public.sessions where session_date between p_target and p_target + 6 order by id)
        <> array(select id from unnest(p_expected_ids) as expected(id) order by id) then
    raise exception 'Week changed since preview' using errcode = '40001';
  end if;

  delete from public.sessions where session_date between p_target and p_target + 6;
  insert into public.sessions
    (id, title, session_date, start_time, end_time, ends_next_day, teacher, coordinator, room_id, meeting_url, demo, color)
  select gen_random_uuid()::text, title, p_target + (session_date - p_source), start_time, end_time,
    ends_next_day, teacher, coordinator, room_id, meeting_url, false, color
  from public.sessions where session_date between p_source and p_source + 6;
end;
$$;

revoke all on function public.replace_schedule_week(date,date,text[]) from public, anon;
grant execute on function public.replace_schedule_week(date,date,text[]) to authenticated;

commit;
