create table public.admin_access_config (
  id boolean primary key default true check (id),
  owner_digest text,
  demo_digest text,
  owner_revision integer not null default 0,
  demo_revision integer not null default 0
);
alter table public.admin_access_config enable row level security;
revoke all on public.admin_access_config from public, anon, authenticated;
grant select, update on public.admin_access_config to service_role;
insert into public.admin_access_config (id) values (true);

create table public.admin_access_attempts (
  attempt_key text primary key,
  window_start timestamptz not null,
  hits integer not null
);
alter table public.admin_access_attempts enable row level security;
revoke all on public.admin_access_attempts from public, anon, authenticated;
grant select, insert, update, delete on public.admin_access_attempts to service_role;
create index admin_access_attempts_window_idx on public.admin_access_attempts (window_start);

create function public.admin_access_take_attempt(p_key text, p_limit integer)
returns boolean
language sql
security invoker
set search_path = ''
as $$
  insert into public.admin_access_attempts as attempt (attempt_key, window_start, hits)
  values (p_key, now(), 1)
  on conflict (attempt_key) do update set
    window_start = case when attempt.window_start <= now() - interval '15 minutes' then now() else attempt.window_start end,
    hits = case when attempt.window_start <= now() - interval '15 minutes' then 1 else least(attempt.hits + 1, p_limit + 1) end
  returning hits <= p_limit;
$$;
revoke all on function public.admin_access_take_attempt(text, integer) from public, anon, authenticated;
grant execute on function public.admin_access_take_attempt(text, integer) to service_role;
