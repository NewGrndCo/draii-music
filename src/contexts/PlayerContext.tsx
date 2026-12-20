import React, { createContext, useContext, useCallback, useEffect, useRef } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { getListenerGeo } from '@/lib/listenerGeo';
import { captureDashboardQrSource, claimDashboardQrVisit, DASHBOARD_QR_CODE, isDashboardQr } from '@/lib/dashboardQr';
import { SITE_URL } from '@/lib/siteUrl';
import { useAudio } from '../hooks/useAudio';
import { useMusicLibrary } from '../hooks/useMusicLibrary';
import { usePlaybackHandlers } from '../components/player/hooks/usePlaybackHandlers';
import { usePlayerEffects } from '../components/player/hooks/usePlayerEffects';
import { Album, Song } from '../data/musicData';
import { useAdBreak } from '@/ads/useAdBreak';
import AdOverlay from '@/ads/AdOverlay';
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

export const PlayerAdActiveContext = createContext(false);

const PlayerContext = createContext<PlayerContextValue | null>(null);

export const usePlayer = (): PlayerContextValue => {
  const ctx = useContext(PlayerContext);
  if (!ctx) throw new Error('usePlayer must be used within PlayerProvider');
  return ctx;
};

export const PlayerProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    currentSong, playerState, playSong: rawPlay, requestPlayback: rawRequest,
    seekTo, setVolume, formatTime, toggleRepeat,
    skipForward, skipBackward, setOnEndCallback
  } = useAudio();
  const { ad, listener, onSongEnded, finish, cancelOffer } = useAdBreak();
  const playSong = useCallback((song: Song, start = true) => {
    if (ad) return;
    cancelOffer();
    rawPlay(song, start);
  }, [ad, cancelOffer, rawPlay]);
  const requestPlayback = useCallback((playing: boolean) => {
    if (ad) return;
    cancelOffer();
    rawRequest(playing);
  }, [ad, cancelOffer, rawRequest]);
  const togglePlayPause = useCallback(() => requestPlayback(!playerState.isPlaying), [requestPlayback, playerState.isPlaying]);

  const { albums, loading, error: catalogError, retry: retryCatalog } = useMusicLibrary();

  const playbackHandlers = usePlaybackHandlers(
    currentSong, albums, playSong, seekTo, skipForward, skipBackward
  );

  const playerEffects = usePlayerEffects();

  const handleVolumeChange = useCallback((value: number[]) => {
    if (value.length > 0) setVolume(value[0]);
  }, [setVolume]);

  // The QR uses the public homepage directly; record its dedicated campaign
  // asynchronously without redirecting or delaying the player.
  useEffect(() => {
    captureDashboardQrSource(window.location.search);
    if (window.location.origin !== SITE_URL || !isDashboardQr(window.location.search)) return;
    const sessionId = claimDashboardQrVisit();
    if (!sessionId) return;
    void supabase.functions.invoke('campaign-track', {
      body: { code: DASHBOARD_QR_CODE, session_id: sessionId, referrer: document.referrer, site_origin: SITE_URL },
    }).catch(() => {});
  }, []);

  // Only report an actual playback start, not a track merely loaded into the player.
  const lastTrackedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!currentSong || !playerState.hasStartedPlayback || lastTrackedRef.current === currentSong.id) return;
    lastTrackedRef.current = currentSong.id;
    let source = 'direct';
    try { if (document.referrer) source = new URL(document.referrer).hostname || source; } catch { /* no usable referrer */ }
    source = captureDashboardQrSource(window.location.search) ?? source;
    const trackedSongId = currentSong.id;
    (async () => {
      const geo = await getListenerGeo();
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
    setOnEndCallback(fraction => onSongEnded(fraction, playbackHandlers.playNextSong));
  }, [setOnEndCallback, playbackHandlers.playNextSong, onSongEnded]);

  const value: PlayerContextValue = {
    currentSong, playerState, albums, loading, catalogError, retryCatalog,
    playSong, togglePlayPause, requestPlayback, seekTo, setVolume,
    toggleRepeat, skipForward, skipBackward, formatTime,
    ...playbackHandlers,
    handleVolumeChange,
    ...playerEffects,
  };

  return (
    <PlayerContext.Provider value={value}>
      <PlayerAdActiveContext.Provider value={!!ad}>{children}</PlayerAdActiveContext.Provider>
      {ad && listener && <AdOverlay key={ad.id} ad={ad} session={listener} volume={playerState.volume} onFinish={finish} />}
    </PlayerContext.Provider>
  );
};
