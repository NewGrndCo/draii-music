-- First-touch browser sessions and section events. No IP, UA, location or full referrer.
create table public.homepage_analytics_sessions (
  id uuid primary key,
  source text not null check (source in ('instagram_referrer','instagram_tag','dashboard_qr','unattributed')),
  first_seen_at timestamptz not null default now()
);
create index homepage_analytics_sessions_recent on public.homepage_analytics_sessions(first_seen_at);

create table public.homepage_analytics_events (
  session_id uuid not null references public.homepage_analytics_sessions(id) on delete cascade,
  event_key text not null,
  kind text not null check (kind in ('impression','selection','start')),
  mode text check (mode in ('next_up','instagram')),
  song_id uuid,
  seconds integer not null default 0 check (seconds >= 0 and seconds <= 86400),
  created_at timestamptz not null default now(),
  primary key (session_id, event_key)
);

alter table public.homepage_analytics_sessions enable row level security;
alter table public.homepage_analytics_events enable row level security;
revoke all on public.homepage_analytics_sessions, public.homepage_analytics_events from public, anon, authenticated;
grant select, insert on public.homepage_analytics_sessions to service_role;
grant select, insert, update on public.homepage_analytics_events to service_role;

-- Server-only ingest. Recording a duration is evidence of the same playback
-- start, not an extra start. Duplicate/reordered checkpoints keep the maximum.
create function public.record_homepage_analytics(
  p_session uuid, p_source text, p_kind text, p_event_key text,
  p_mode text, p_song uuid, p_seconds integer
) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  if p_song is not null and not exists (
    select 1 from public.songs where id = p_song and not hidden and nullif(file_path,'') is not null
  ) then
    return;
  end if;

  insert into public.homepage_analytics_sessions (id, source)
    values (p_session, p_source) on conflict (id) do nothing;

  if p_kind = 'visit' then return; end if;

  insert into public.homepage_analytics_events (session_id, event_key, kind, mode, song_id, seconds)
    values (p_session, p_event_key, p_kind, p_mode, p_song, p_seconds)
  on conflict (session_id, event_key) do update set seconds = greatest(
    public.homepage_analytics_events.seconds, excluded.seconds
  ) where public.homepage_analytics_events.kind = 'start' and excluded.kind = 'start'
    and public.homepage_analytics_events.song_id = excluded.song_id
    and public.homepage_analytics_events.mode is not distinct from excluded.mode;
end;
$$;
revoke all on function public.record_homepage_analytics(uuid,text,text,text,text,uuid,integer) from public, anon, authenticated;
grant execute on function public.record_homepage_analytics(uuid,text,text,text,text,uuid,integer) to service_role;

-- Cohort uses sessions whose first observed event falls within the window.
create function public.homepage_analytics_report(p_from timestamptz) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with cohort as (
    select id, source from public.homepage_analytics_sessions where first_seen_at >= p_from
  ), events as (
    select e.*, c.source from public.homepage_analytics_events e join cohort c on c.id=e.session_id
  ), modes(mode) as (values ('next_up'::text), ('instagram'::text))
  select jsonb_build_object(
    'sessions', (select count(*) from cohort),
    'listenerSessions', (select count(distinct session_id) from events where kind = 'start'),
    'instagramSessions', (select count(*) from cohort where source in ('instagram_referrer','instagram_tag')),
    'instagramReferrers', (select count(*) from cohort where source = 'instagram_referrer'),
    'instagramTagged', (select count(*) from cohort where source = 'instagram_tag'),
    'instagramListenerSessions', (select count(distinct session_id) from events
      where kind = 'start' and source in ('instagram_referrer','instagram_tag')),
    'modes', (select jsonb_object_agg(m.mode, jsonb_build_object(
      'impressions', coalesce(r.impressions,0), 'selections', coalesce(r.selections,0),
      'starts', coalesce(r.starts,0), 'seconds', coalesce(r.seconds,0)
    )) from modes m left join (
      select mode, count(*) filter(where kind = 'impression') as impressions,
        count(*) filter(where kind = 'selection') as selections,
        count(*) filter(where kind = 'start') as starts,
        sum(seconds) filter(where kind = 'start') as seconds
      from events where mode is not null group by mode
    ) r on r.mode=m.mode)
  );
$$;
revoke all on function public.homepage_analytics_report(timestamptz) from public, anon, authenticated;
grant execute on function public.homepage_analytics_report(timestamptz) to service_role;
