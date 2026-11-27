begin;

alter table public.sessions
  drop constraint sessions_color_check,
  add constraint sessions_color_check
    check (color in ('rose', 'lilac', 'sage', 'sky', 'gold', 'coral', 'teal', 'peach', 'indigo', 'stone'));

commit;
