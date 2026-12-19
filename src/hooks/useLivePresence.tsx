import { useEffect, useRef, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { getListenerGeo } from '@/lib/listenerGeo';
import { PlaybackStatus, validSeconds, PRESENCE_INTERVAL_MS, PRESENCE_STALE_MS } from '@/lib/livePlayback';

export interface LiveListener {
  id: string;
  joined_at: number;
  updated_at?: number;
  song_id?: string;
  song_title?: string;
  song_artist?: string;
  cover_art?: string;
  country?: string;
  city?: string;
  region?: string;
  device?: string;
  is_playing?: boolean;
  playback_state?: PlaybackStatus;
  position?: number;
  duration?: number;
}

const CHANNEL_NAME = 'listeners-live';
const detectDevice = () => typeof navigator === 'undefined' ? 'unknown' :
  /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ? 'mobile' : 'desktop';
type Geo = { country?: string; city?: string; region?: string };
type Meta = { songId?: string; songTitle?: string; songArtist?: string; coverArt?: string; isPlaying?: boolean; playbackState?: PlaybackStatus; position?: number; duration?: number };

/** Anonymous, short-lived presence. Position is a measured sample, not an estimate. */
export const useLivePresence = (enabled = true, meta?: Meta) => {
  const idRef = useRef<string>(`${Math.random().toString(36).slice(2)}-${Date.now()}`);
  const joinedAt = useRef(Date.now());
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const subscribedRef = useRef(false);
  const geoRef = useRef<Geo>({});
  const metaRef = useRef(meta);
  metaRef.current = meta;

  const trackNow = () => {
    const ch = channelRef.current;
    if (!ch || !subscribedRef.current) return;
    const m = metaRef.current;
    ch.track({
      joined_at: joinedAt.current, updated_at: Date.now(), device: detectDevice(),
      country: geoRef.current.country, city: geoRef.current.city, region: geoRef.current.region,
      song_id: m?.songId, song_title: m?.songTitle, song_artist: m?.songArtist, cover_art: m?.coverArt,
      is_playing: m?.isPlaying, playback_state: m?.playbackState,
      position: validSeconds(m?.position), duration: validSeconds(m?.duration),
    }).catch(() => {});
  };

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    joinedAt.current = Date.now();
    const channel = supabase.channel(CHANNEL_NAME, { config: { presence: { key: idRef.current } } });
    channelRef.current = channel;
    const refreshGeo = async () => {
      const geo = await getListenerGeo();
      if (cancelled) return;
      geoRef.current = geo;
      trackNow();
    };
    channel.subscribe(status => {
      if (cancelled) return;
      subscribedRef.current = status === 'SUBSCRIBED';
      if (subscribedRef.current) {
        trackNow();
        void refreshGeo();
      }
    });
    const heartbeat = window.setInterval(trackNow, PRESENCE_INTERVAL_MS);
    const geoRefresh = window.setInterval(refreshGeo, 5 * 60 * 1000);
    const onVisible = () => { if (!document.hidden) { trackNow(); void refreshGeo(); } };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      subscribedRef.current = false;
      window.clearInterval(heartbeat);
      window.clearInterval(geoRefresh);
      document.removeEventListener('visibilitychange', onVisible);
      void supabase.removeChannel(channel);
      channelRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled]);

  // Metadata and state changes are immediate; ordinary time updates are batched.
  useEffect(() => {
    trackNow();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meta?.songId, meta?.songTitle, meta?.songArtist, meta?.coverArt, meta?.isPlaying, meta?.playbackState, meta?.duration]);
};

export const useLiveListenerCount = () => useLiveListeners().length;

export const useLiveListeners = () => {
  const [listeners, setListeners] = useState<LiveListener[]>([]);
  useEffect(() => {
    const channel = supabase.channel(CHANNEL_NAME);
    let connected = false;
    const sync = () => {
      if (!connected) return;
      const state = channel.presenceState() as Record<string, any[]>;
      const arr: LiveListener[] = [];
      const now = Date.now();
      for (const [key, metas] of Object.entries(state)) {
        const m = [...metas].sort((a, b) => (b.updated_at ?? 0) - (a.updated_at ?? 0))[0] || {};
        // Retain compatibility with visitors on the previous build.
        if (typeof m.updated_at === 'number' && now - m.updated_at > PRESENCE_STALE_MS) continue;
        arr.push({
          id: key, joined_at: m.joined_at ?? now, updated_at: m.updated_at,
          song_id: m.song_id, song_title: m.song_title, song_artist: m.song_artist, cover_art: m.cover_art,
          country: m.country, city: m.city, region: m.region, device: m.device,
          is_playing: m.is_playing, playback_state: m.playback_state,
          position: validSeconds(m.position), duration: validSeconds(m.duration),
        });
      }
      setListeners(arr);
    };
    channel.on('presence', { event: 'sync' }, sync).on('presence', { event: 'join' }, sync)
      .on('presence', { event: 'leave' }, sync).subscribe(status => {
        connected = status === 'SUBSCRIBED';
        if (connected) sync();
        else setListeners([]);
      });
    const timer = window.setInterval(sync, PRESENCE_INTERVAL_MS);
    return () => { window.clearInterval(timer); void supabase.removeChannel(channel); };
  }, []);
  return listeners;
};
