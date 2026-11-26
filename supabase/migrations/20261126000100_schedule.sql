begin;

create table public.schedule_members (
  user_id uuid primary key references auth.users (id) on delete cascade
);

create table public.rooms (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (name = btrim(name) and char_length(name) between 1 and 100)
);

create table public.sessions (
  id text primary key,
  title text not null check (char_length(btrim(title)) between 1 and 100),
  session_date date not null,
  start_time time(0) not null,
  end_time time(0) not null check (end_time > start_time),
  teacher text not null check (char_length(btrim(teacher)) between 1 and 100),
  coordinator text not null default '' check (char_length(coordinator) <= 100),
  room_id uuid references public.rooms (id) on delete set null,
  meeting_url text not null check (meeting_url = '' or meeting_url ~* '^https?://[^[:space:]]+$'),
  demo boolean not null default false
);

create index sessions_room_id_idx on public.sessions (room_id);

alter table public.schedule_members enable row level security;
alter table public.rooms enable row level security;
alter table public.sessions enable row level security;

revoke all on public.schedule_members, public.rooms, public.sessions from public, anon, authenticated;
grant select on public.schedule_members to authenticated;
grant select, insert, update, delete on public.rooms, public.sessions to authenticated;

create policy "Members can see their own access" on public.schedule_members
  for select to authenticated using (user_id = (select auth.uid()));

create function public.is_schedule_member() returns boolean
language sql stable security invoker set search_path = ''
as $$
  select exists (select 1 from public.schedule_members where user_id = (select auth.uid()));
$$;

revoke execute on function public.is_schedule_member() from public, anon;
grant execute on function public.is_schedule_member() to authenticated;

create policy "Members can manage rooms" on public.rooms
  for all to authenticated
  using ((select public.is_schedule_member()))
  with check ((select public.is_schedule_member()));

create policy "Members can read sessions" on public.sessions
  for select to authenticated using ((select public.is_schedule_member()));
create policy "Members can add sessions" on public.sessions
  for insert to authenticated with check ((select public.is_schedule_member()));
create policy "Members can edit sessions" on public.sessions
  for update to authenticated
  using ((select public.is_schedule_member())) with check ((select public.is_schedule_member()));
create policy "Members can delete sessions" on public.sessions
  for delete to authenticated using ((select public.is_schedule_member()));

create function public.get_schedule() returns jsonb
language plpgsql stable security invoker set search_path = ''
as $$
begin
  if not public.is_schedule_member() then
    raise exception 'Schedule access required' using errcode = '42501';
  end if;

  return jsonb_build_object(
    'rooms', coalesce((select jsonb_agg(r order by r.name) from public.rooms as r), '[]'::jsonb),
    'sessions', coalesce((select jsonb_agg(s) from public.sessions as s), '[]'::jsonb)
  );
end;
$$;

create function public.import_schedule(p_rooms text[], p_sessions jsonb) returns void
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

  insert into public.sessions (id, title, session_date, start_time, end_time, teacher, coordinator, room_id, meeting_url, demo)
  select s.id, s.title, s.session_date, s.start_time, s.end_time, s.teacher, s.coordinator,
    r.id, s.meeting_url, s.demo
  from jsonb_to_recordset(p_sessions) as s(
    id text, title text, session_date date, start_time time(0), end_time time(0), teacher text,
    coordinator text, room text, meeting_url text, demo boolean
  )
  left join public.rooms as r on r.name = s.room;
end;
$$;

revoke execute on function public.get_schedule(), public.import_schedule(text[], jsonb) from public, anon;
grant execute on function public.get_schedule(), public.import_schedule(text[], jsonb) to authenticated;

commit;
