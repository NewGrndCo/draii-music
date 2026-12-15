create or replace function public.ad_measure(
  p_session uuid, p_delivery uuid, p_event text, p_played integer,
  p_qualified integer, p_visible integer, p_audible integer
) returns boolean language plpgsql security invoker set search_path = '' as $$
declare d public.ad_deliveries; bound integer;
begin
  select * into d from public.ad_deliveries where id=p_delivery and session_id=p_session for update;
  if not found or d.offered_at < now()-interval '5 minutes' or d.finished_at is not null then return false; end if;
  -- A listener can visit the sponsor before the audio starts. This is not a playback start.
  if p_event = 'click' then
    if not exists (select 1 from public.ad_campaigns where id=d.campaign_id and click_url is not null) then return false; end if;
    update public.ad_deliveries set clicked_at=coalesce(clicked_at,now()) where id=d.id;
    return true;
  end if;
  if p_event = 'start' then
    update public.ad_deliveries set started_at=coalesce(started_at,now()) where id=d.id;
    return true;
  end if;
  if p_event in ('dismissed','error') and d.started_at is null then
    update public.ad_deliveries set finished_at=now(), outcome=p_event where id=d.id;
    return true;
  end if;
  if d.started_at is null or p_event not in ('progress','complete','dismissed','error') then return false; end if;
  bound := least(d.duration*1000, greatest(0, (extract(epoch from now()-d.started_at)*1000)::integer + 500));
  if p_event = 'complete' and (p_played < d.duration*1000-1000 or bound < d.duration*1000-1000) then return false; end if;
  update public.ad_deliveries set
    played_ms=greatest(played_ms,least(p_played,bound)),
    qualified_ms=greatest(qualified_ms,least(p_qualified,p_played,bound,
      case when d.format='image' then p_visible when d.format='video' then p_visible else p_audible end)),
    visible_ms=greatest(visible_ms,least(p_visible,p_played,bound)),
    audible_ms=greatest(audible_ms,least(p_audible,p_played,bound)),
    outcome=case when p_event in ('complete','dismissed','error') then p_event else outcome end,
    finished_at=case when p_event in ('complete','dismissed','error') then now() else finished_at end
  where id=d.id;
  return true;
end $$;
