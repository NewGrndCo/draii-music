import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import type { Song } from '@/data/musicData';

export type HomepageMusicMode = 'next_up' | 'instagram';
export const defaultHomepageMusic = { mode: 'next_up' as HomepageMusicMode, songIds: [] as string[], confirmed: false };

export function resolveHomepageSongs(ids: string[], songs: Song[]): Song[] {
  const indexed = new Map<string, Song>();
  for (const song of songs) if (song.audioSrc && !indexed.has(song.id)) indexed.set(song.id, song);
  return [...new Set(ids)].flatMap(id => {
    const song = indexed.get(id);
    return song ? [song] : [];
  });
}

export function useHomepageMusic() {
  const [settings, setSettings] = useState(defaultHomepageMusic);
  useEffect(() => {
    let disposed = false;
    let busy = false;
    let latest = 0;
    const refresh = async () => {
      if (busy || document.hidden || Date.now() - latest < 3000) return;
      busy = true;
      latest = Date.now();
      try {
        const result = await supabase.from('artist_profile')
          .select('id,homepage_music_mode,instagram_song_ids')
          .order('updated_at', { ascending: false }).limit(1).maybeSingle();
        const row = result.data;
        if (!disposed && !result.error && row) {
          const mode = row.homepage_music_mode === 'instagram' ? 'instagram' : 'next_up';
          const songIds = Array.isArray(row.instagram_song_ids) ? row.instagram_song_ids : [];
          setSettings(previous => previous.confirmed && previous.mode === mode && previous.songIds.join(',') === songIds.join(',')
            ? previous : { mode, songIds, confirmed: true });
        }
      } catch { /* Preserve original Next Up or last confirmed settings on failure. */ }
      finally { busy = false; }
    };
    void refresh();
    const timer = window.setInterval(refresh, 60000);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      disposed = true;
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);
  return settings;
}
