begin;

grant select on public.rooms, public.sessions to anon;

create policy "Anyone can read rooms" on public.rooms
  for select to anon, authenticated using (true);

drop policy "Members can read sessions" on public.sessions;
create policy "Anyone can read sessions" on public.sessions
  for select to anon, authenticated using (true);

create or replace function public.get_schedule() returns jsonb
language sql stable security invoker set search_path = ''
as $$
  select jsonb_build_object(
    'rooms', coalesce((select jsonb_agg(r order by r.name) from public.rooms as r), '[]'::jsonb),
    'sessions', coalesce((select jsonb_agg(s) from public.sessions as s), '[]'::jsonb)
  );
$$;

grant execute on function public.get_schedule() to anon, authenticated;

commit;
