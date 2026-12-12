begin;

create extension if not exists pg_cron;
create extension if not exists pg_net;

create table public.telegram_daily_delivery (
  day date primary key,
  status text not null default 'pending' check (status in ('pending','sending','sent','empty')),
  parts text[],
  next_part integer not null default 0
);
alter table public.telegram_daily_delivery enable row level security;
revoke all on public.telegram_daily_delivery from public, anon, authenticated;
grant select, insert, update on public.telegram_daily_delivery to service_role;

-- Evaluate local civil time in Postgres so DST changes (including a skipped midnight) are handled.
create function public.dispatch_daily_telegram() returns void
language plpgsql security invoker set search_path = ''
as $$
declare
  today date := (now() at time zone 'Africa/Cairo')::date;
  endpoint text;
  secret text;
begin
  if today = ((now() - interval '1 hour') at time zone 'Africa/Cairo')::date then return; end if;
  select decrypted_secret into endpoint from vault.decrypted_secrets where name = 'telegram_function_url';
  select decrypted_secret into secret from vault.decrypted_secrets where name = 'telegram_cron_secret';
  if endpoint is null or secret is null then return; end if;

  insert into public.telegram_daily_delivery(day) values (today) on conflict do nothing;
  if exists (select 1 from public.telegram_daily_delivery where day = today and status = 'pending') then
    perform net.http_post(url := endpoint,
      headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer ' || secret),
      body := jsonb_build_object('day', today), timeout_milliseconds := 60000);
  end if;
end;
$$;
revoke all on function public.dispatch_daily_telegram() from public, anon, authenticated;
select cron.schedule('daily-telegram-cairo', '* * * * *', 'select public.dispatch_daily_telegram()');
commit;
