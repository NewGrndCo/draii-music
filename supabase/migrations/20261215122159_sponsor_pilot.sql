-- Isolated sponsor-pilot schema. No existing catalog, listener or payment data is changed.
create table public.ad_settings (
  id text primary key default 'site' check (id = 'site'),
  enabled boolean not null default false,
  track_interval integer not null default 3 check (track_interval between 1 and 30),
  session_cap integer not null default 3 check (session_cap between 1 and 20),
  cooldown_seconds integer not null default 180 check (cooldown_seconds between 30 and 3600)
);
insert into public.ad_settings default values;

create table public.ad_campaigns (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  sponsor text not null check (length(trim(sponsor)) between 1 and 100),
  title text not null check (length(trim(title)) between 1 and 120),
  format text not null check (format in ('audio','audio_image','image','video')),
  enabled boolean not null default false,
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  duration integer not null check (duration between 3 and 60),
  media_path text,
  image_path text,
  click_url text check (click_url is null or (click_url ~ '^https://' and length(click_url) <= 1000)),
  priority integer not null default 5 check (priority between 1 and 10),
  session_cap integer not null default 2 check (session_cap between 1 and 20),
  check (ends_at is null or ends_at > starts_at),
  check ((format in ('image','audio_image')) = (image_path is not null)),
  check ((format <> 'image') = (media_path is not null))
);
create index ad_campaigns_active_idx on public.ad_campaigns (priority desc, starts_at) where enabled;

create table public.ad_sessions (
  id uuid primary key,
  created_at timestamptz not null default now(),
  last_offer timestamptz,
  offered integer not null default 0
);

create table public.ad_deliveries (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null,
  campaign_id uuid not null references public.ad_campaigns(id) on delete restrict,
  sponsor text not null,
  title text not null,
  format text not null,
  duration integer not null,
  offered_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz,
  outcome text check (outcome in ('complete','dismissed','error')),
  played_ms integer not null default 0,
  qualified_ms integer not null default 0,
  visible_ms integer not null default 0,
  audible_ms integer not null default 0,
  clicked_at timestamptz
);
create index ad_deliveries_session_idx on public.ad_deliveries (session_id, campaign_id);
create index ad_deliveries_report_idx on public.ad_deliveries (offered_at, campaign_id);
alter table public.ad_settings enable row level security;
alter table public.ad_campaigns enable row level security;
alter table public.ad_sessions enable row level security;
alter table public.ad_deliveries enable row level security;
revoke all on public.ad_settings, public.ad_campaigns, public.ad_sessions, public.ad_deliveries from public, anon, authenticated;
grant select, insert, update, delete on public.ad_settings, public.ad_campaigns, public.ad_sessions, public.ad_deliveries to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('sponsor-audio','sponsor-audio',false,10485760,array['audio/mpeg','audio/mp4','audio/wav','audio/x-wav','audio/ogg']),
  ('sponsor-images','sponsor-images',false,5242880,array['image/png','image/jpeg','image/webp']),
  ('sponsor-video','sponsor-video',false,52428800,array['video/mp4','video/webm']);

create function public.ad_reserve(p_session uuid) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare s public.ad_settings; listener public.ad_sessions; c public.ad_campaigns; delivery uuid;
begin
  select * into s from public.ad_settings where id='site';
  if not coalesce(s.enabled,false) then return null; end if;
  if not exists (select 1 from public.ad_campaigns where enabled and starts_at <= now()
    and (ends_at is null or ends_at > now())) then return null; end if;
  insert into public.ad_sessions(id) values (p_session) on conflict do nothing;
  select * into listener from public.ad_sessions where id=p_session for update;
  if listener.created_at < now() - interval '6 hours' or listener.offered >= s.session_cap
    or listener.last_offer > now() - make_interval(secs => s.cooldown_seconds) then return null; end if;
  select * into c from public.ad_campaigns a
  where a.enabled and a.starts_at <= now() and (a.ends_at is null or a.ends_at > now())
    and (select count(*) from public.ad_deliveries d where d.session_id=p_session and d.campaign_id=a.id) < a.session_cap
  order by a.priority desc, random() limit 1;
  if not found then return null; end if;
  insert into public.ad_deliveries (session_id,campaign_id,sponsor,title,format,duration)
  values (p_session,c.id,c.sponsor,c.title,c.format,c.duration) returning id into delivery;
  update public.ad_sessions set offered=offered+1,last_offer=now() where id=p_session;
  return to_jsonb(c) || jsonb_build_object('delivery_id', delivery);
end $$;

create function public.ad_measure(
  p_session uuid, p_delivery uuid, p_event text, p_played integer,
  p_qualified integer, p_visible integer, p_audible integer
) returns boolean language plpgsql security invoker set search_path = '' as $$
declare d public.ad_deliveries; bound integer;
begin
  select * into d from public.ad_deliveries where id=p_delivery and session_id=p_session for update;
  if not found or d.offered_at < now()-interval '5 minutes' or d.finished_at is not null then return false; end if;
  if p_event = 'start' then
    update public.ad_deliveries set started_at=coalesce(started_at,now()) where id=d.id;
    return true;
  end if;
  if p_event in ('dismissed','error') and d.started_at is null then
    update public.ad_deliveries set finished_at=now(), outcome=p_event where id=d.id;
    return true;
  end if;
  if d.started_at is null or p_event not in ('progress','complete','dismissed','error','click') then return false; end if;
  bound := least(d.duration*1000, greatest(0, (extract(epoch from now()-d.started_at)*1000)::integer + 500));
  if p_event = 'complete' and (p_played < d.duration*1000-1000 or bound < d.duration*1000-1000) then return false; end if;
  if p_event = 'click' and not exists (select 1 from public.ad_campaigns where id=d.campaign_id and click_url is not null) then return false; end if;
  update public.ad_deliveries set
    played_ms=greatest(played_ms,least(p_played,bound)),
    qualified_ms=greatest(qualified_ms,least(p_qualified,p_played,bound,
      case when d.format='image' then p_visible when d.format='video' then p_visible else p_audible end)),
    visible_ms=greatest(visible_ms,least(p_visible,p_played,bound)),
    audible_ms=greatest(audible_ms,least(p_audible,p_played,bound)),
    clicked_at=case when p_event='click' then coalesce(clicked_at,now()) else clicked_at end,
    outcome=case when p_event in ('complete','dismissed','error') then p_event else outcome end,
    finished_at=case when p_event in ('complete','dismissed','error') then now() else finished_at end
  where id=d.id;
  return true;
end $$;

create function public.ad_report(p_from timestamptz, p_to timestamptz)
returns table (campaign_id uuid, sponsor text, title text, format text, offers bigint, starts bigint, qualified bigint,
  completions bigint, q25 bigint, q50 bigint, q75 bigint, clicks bigint, sessions bigint, errors bigint,
  dismissed bigint, seconds numeric, visible_impressions bigint, audible_impressions bigint)
language sql stable security invoker set search_path = '' as $$
  select d.campaign_id,d.sponsor,d.title,d.format,count(*),
    count(*) filter(where d.started_at is not null),
    count(*) filter(where d.qualified_ms>=2000),
    count(*) filter(where d.outcome='complete'),
    count(*) filter(where d.qualified_ms>=d.duration*250),
    count(*) filter(where d.qualified_ms>=d.duration*500),
    count(*) filter(where d.qualified_ms>=d.duration*750),
    count(*) filter(where d.clicked_at is not null),
    count(distinct d.session_id) filter(where d.qualified_ms>=2000),
    count(*) filter(where d.outcome='error'),
    count(*) filter(where d.outcome='dismissed'),
    round(coalesce(sum(d.qualified_ms),0)::numeric/1000,2),
    count(*) filter(where d.visible_ms>=2000),
    count(*) filter(where d.audible_ms>=2000)
  from public.ad_deliveries d where d.offered_at>=p_from and d.offered_at<p_to
  group by d.campaign_id,d.sponsor,d.title,d.format
  order by 7 desc,2,3,1
$$;
revoke all on function public.ad_reserve(uuid), public.ad_measure(uuid,uuid,text,integer,integer,integer,integer),
  public.ad_report(timestamptz,timestamptz) from public, anon, authenticated;
grant execute on function public.ad_reserve(uuid), public.ad_measure(uuid,uuid,text,integer,integer,integer,integer),
  public.ad_report(timestamptz,timestamptz) to service_role;
