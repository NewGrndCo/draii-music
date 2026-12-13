import React, { createContext, useContext, useCallback, useEffect, useRef } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAudio } from '../hooks/useAudio';
import { useMusicLibrary } from '../hooks/useMusicLibrary';
import { usePlaybackHandlers } from '../components/player/hooks/usePlaybackHandlers';
import { usePlayerEffects } from '../components/player/hooks/usePlayerEffects';
import { Album, Song } from '../data/musicData';
import { AudioPlayerState } from '../hooks/audio/useAudioState';

interface PlayerContextValue {
  currentSong: Song | null;
  playerState: AudioPlayerState;
  albums: Album[];
  loading: boolean;
  catalogError: string | null;
  retryCatalog: () => void;

  playSong: (song: Song, start?: boolean) => void;
  togglePlayPause: () => void;
  requestPlayback: (playing: boolean) => void;
  seekTo: (time: number) => void;
  setVolume: (volume: number) => void;
  toggleRepeat: () => void;
  skipForward: () => void;
  skipBackward: () => void;
  formatTime: (time: number) => string;
  setOnEndCallback: (callback: () => void) => void;

  nextSongs: Song[];
  recentSongs: Song[];
  liked: boolean;
  horizontalMode: boolean;
  playCount: number;
  likesCount: number;
  gradientColor: string;
  showLibrary: boolean;
  libraryAlbumSlug: string | null;
  heartAnimation: boolean;
  playNextSong: () => void;
  playPreviousSong: () => void;
  toggleLike: () => void;
  handleSelectSong: (song: Song) => void;
  toggleLayout: () => void;
  openLibrary: (showAllCovers: boolean, albumSlug?: string) => void;
  closeLibrary: () => void;
  handleVolumeChange: (values: number[]) => void;

  lightPosition: { x: number; y: number };
}

const PlayerContext = createContext<PlayerContextValue | null>(null);

export const usePlayer = (): PlayerContextValue => {
  const ctx = useContext(PlayerContext);
  if (!ctx) throw new Error('usePlayer must be used within PlayerProvider');
  return ctx;
};

export const PlayerProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    currentSong, playerState, playSong, togglePlayPause, requestPlayback,
    seekTo, setVolume, formatTime, toggleRepeat,
    skipForward, skipBackward, setOnEndCallback
  } = useAudio();

  const { albums, loading, error: catalogError, retry: retryCatalog } = useMusicLibrary();

  const playbackHandlers = usePlaybackHandlers(
    currentSong, albums, playSong, seekTo, skipForward, skipBackward
  );

  const playerEffects = usePlayerEffects();

  const handleVolumeChange = useCallback((value: number[]) => {
    if (value.length > 0) setVolume(value[0]);
  }, [setVolume]);

  // Only report an actual playback start, not a track merely loaded into the player.
  const lastTrackedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!currentSong || !playerState.hasStartedPlayback || lastTrackedRef.current === currentSong.id) return;
    lastTrackedRef.current = currentSong.id;
    const source = document.referrer ? new URL(document.referrer).hostname : 'direct';
    const trackedSongId = currentSong.id;
    (async () => {
      let geo: any = {};
      try { const c = sessionStorage.getItem('live-presence-geo-v1'); if (c) geo = JSON.parse(c); } catch {}
      // Fetch real geo once per session (with lat/lng) if not cached
      if (geo.latitude == null || geo.longitude == null) {
        try {
          const r = await fetch('https://ipapi.co/json/');
          if (r.ok) {
            const j = await r.json();
            geo = {
              country: j.country_name || j.country || geo.country,
              region: j.region || geo.region,
              city: j.city || geo.city,
              latitude: typeof j.latitude === 'number' ? j.latitude : geo.latitude,
              longitude: typeof j.longitude === 'number' ? j.longitude : geo.longitude,
            };
            try { sessionStorage.setItem('live-presence-geo-v1', JSON.stringify(geo)); } catch {}
          }
        } catch {}
      }
      supabase.functions.invoke('track-listen', {
        body: {
          songId: trackedSongId, source,
          country: geo.country, region: geo.region, city: geo.city,
          latitude: geo.latitude, longitude: geo.longitude,
        },
      }).catch(() => {});
    })();
  }, [currentSong, playerState.hasStartedPlayback]);

  useEffect(() => {
    // track-listen already updates play_count; completion only advances the queue.
    setOnEndCallback(playbackHandlers.playNextSong);
  }, [setOnEndCallback, playbackHandlers.playNextSong]);

  const value: PlayerContextValue = {
    currentSong, playerState, albums, loading, catalogError, retryCatalog,
    playSong, togglePlayPause, requestPlayback, seekTo, setVolume,
    toggleRepeat, skipForward, skipBackward, formatTime, setOnEndCallback,
    ...playbackHandlers,
    handleVolumeChange,
    ...playerEffects,
  };

  return (
    <PlayerContext.Provider value={value}>
      {children}
    </PlayerContext.Provider>
  );
};
