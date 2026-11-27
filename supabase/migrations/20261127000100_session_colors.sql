begin;

alter table public.sessions
  add column color text not null default 'rose'
  constraint sessions_color_check check (color in ('rose', 'lilac', 'sage', 'sky', 'gold'));

create or replace function public.import_schedule(p_rooms text[], p_sessions jsonb) returns void
language plpgsql security invoker set search_path = ''
as $$
begin
  if not public.is_schedule_member() then
    raise exception 'Schedule access required' using errcode = '42501';
  end if;

  lock table public.rooms, public.sessions in share row exclusive mode;
  if exists (select 1 from public.rooms) or exists (select 1 from public.sessions) then
    raise exception 'Import requires an empty schedule' using errcode = 'P0001';
  end if;

  insert into public.rooms (name)
  select distinct name from unnest(p_rooms) as room(name);

  insert into public.sessions (id, title, session_date, start_time, end_time, teacher, coordinator, room_id, meeting_url, demo, color)
  select s.id, s.title, s.session_date, s.start_time, s.end_time, s.teacher, s.coordinator,
    r.id, s.meeting_url, s.demo, coalesce(s.color, 'rose')
  from jsonb_to_recordset(p_sessions) as s(
    id text, title text, session_date date, start_time time(0), end_time time(0), teacher text,
    coordinator text, room text, meeting_url text, demo boolean, color text
  )
  left join public.rooms as r on r.name = s.room;
end;
$$;

commit;
