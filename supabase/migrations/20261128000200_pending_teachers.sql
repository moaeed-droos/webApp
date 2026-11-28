begin;

alter table public.sessions
  drop constraint sessions_teacher_check,
  add constraint sessions_teacher_check check (
    teacher = '' or char_length(btrim(teacher)) between 1 and 100
  );

commit;
