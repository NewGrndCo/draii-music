import React, { createContext, useContext, useCallback, useEffect, useMemo, useRef } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { getListenerGeo } from '@/lib/listenerGeo';
import { captureDashboardQrSource, claimDashboardQrVisit, DASHBOARD_QR_CODE, isDashboardQr } from '@/lib/dashboardQr';
import { resolveHomepageSongs, useHomepageMusic, type HomepageMusicMode } from '@/hooks/useHomepageMusic';
import { trackHomepage } from '@/lib/homepageAnalytics';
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
  homepageMusicMode: HomepageMusicMode;
  homepageMusicConfirmed: boolean;
  instagramSongs: Song[];
  selectHomepageSong: (song: Song, mode: HomepageMusicMode) => void;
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
    currentSong, playerState, audioRef, playSong: rawPlay, requestPlayback: rawRequest,
    seekTo, setVolume, formatTime, toggleRepeat,
    skipForward, skipBackward, setOnEndCallback
  } = useAudio();
  const { ad, listener, onSongEnded, finish, cancelOffer } = useAdBreak();
  // Changing the view must not overwrite a listener's in-flight queue.
  const curatedQueue = useRef<Song[]>([]);
  const selection = useRef<{ songId: string; mode: HomepageMusicMode } | null>(null);
  const startSong = useCallback((song: Song, start = true, mode?: HomepageMusicMode) => {
    if (ad) return;
    if (mode !== 'instagram') curatedQueue.current = [];
    selection.current = mode && start ? { songId: song.id, mode } : null;
    cancelOffer();
    rawPlay(song, start);
  }, [ad, cancelOffer, rawPlay]);
  const playSong = useCallback((song: Song, start = true) => startSong(song, start), [startSong]);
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

  const homepage = useHomepageMusic();
  const instagramSongs = useMemo(() => resolveHomepageSongs(homepage.songIds, albums.flatMap(album => album.songs)), [homepage.songIds, albums]);
  const homepageMusicMode = homepage.mode === 'instagram' && instagramSongs.length > 0 ? 'instagram' : 'next_up';
  const selectHomepageSong = useCallback((song: Song, mode: HomepageMusicMode) => {
    if (homepage.confirmed) trackHomepage({ event: 'selection', mode, songId: song.id });
    if (ad) return;
    if (mode === 'instagram') curatedQueue.current = instagramSongs.slice(instagramSongs.findIndex(entry => entry.id === song.id) + 1);
    startSong(song, true, homepage.confirmed ? mode : undefined);
    playbackHandlers.closeLibrary();
  }, [ad, homepage.confirmed, instagramSongs, startSong, playbackHandlers.closeLibrary]);
  const playNextSong = useCallback(() => {
    if (ad) return;
    const next = curatedQueue.current.shift();
    if (next) startSong(next, true, 'instagram');
    else playbackHandlers.playNextSong();
  }, [ad, startSong, playbackHandlers.playNextSong]);

  const playerEffects = usePlayerEffects();

  const handleVolumeChange = useCallback((value: number[]) => {
    if (value.length > 0) setVolume(value[0]);
  }, [setVolume]);

  // The QR uses the public homepage directly; record its dedicated campaign
  // asynchronously without redirecting or delaying the player.
  useEffect(() => {
    captureDashboardQrSource(window.location.search);
    trackHomepage({ event: 'visit' });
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

  // Report real native playback. The played ranges exclude seek gaps and
  // count distinct seconds of a track rather than counting loops twice.
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !currentSong) return;
    const songId = currentSong.id;
    const mode = selection.current?.songId === songId ? selection.current.mode : undefined;
    let playId: string | undefined;
    let measured = 0;
    let sent = 0;
    const start = () => {
      if (playId) return;
      playId = crypto.randomUUID();
      trackHomepage({ event: 'start', songId, playId, mode });
    };
    const update = () => {
      let total = 0;
      for (let i = 0; i < audio.played.length; i++) total += audio.played.end(i) - audio.played.start(i);
      measured = Math.max(measured, total);
    };
    const flush = () => {
      update();
      const seconds = Math.floor(measured);
      if (!playId || seconds <= sent) return;
      sent = seconds;
      trackHomepage({ event: 'duration', songId, playId, mode, seconds });
    };
    const progress = () => { update(); if (measured - sent >= 15) flush(); };
    audio.addEventListener('playing', start);
    audio.addEventListener('timeupdate', progress);
    audio.addEventListener('pause', flush);
    audio.addEventListener('ended', flush);
    window.addEventListener('pagehide', flush);
    return () => {
      flush();
      audio.removeEventListener('playing', start);
      audio.removeEventListener('timeupdate', progress);
      audio.removeEventListener('pause', flush);
      audio.removeEventListener('ended', flush);
      window.removeEventListener('pagehide', flush);
    };
  }, [audioRef, currentSong, playerState.sourceRevision]);

  useEffect(() => {
    // track-listen already updates play_count; completion only advances the queue.
    setOnEndCallback(fraction => onSongEnded(fraction, playNextSong));
  }, [setOnEndCallback, playNextSong, onSongEnded]);

  const value: PlayerContextValue = {
    currentSong, playerState, albums, loading, catalogError, retryCatalog,
    playSong, togglePlayPause, requestPlayback, seekTo, setVolume,
    toggleRepeat, skipForward, skipBackward, formatTime,
    ...playbackHandlers,
    playNextSong, homepageMusicMode, homepageMusicConfirmed: homepage.confirmed, instagramSongs, selectHomepageSong,
    handleVolumeChange,
    ...playerEffects,
  };

  return (
    <PlayerContext.Provider value={value}>
      {children}
      {ad && listener && <AdOverlay key={ad.id} ad={ad} session={listener} volume={playerState.volume} onFinish={finish} />}
    </PlayerContext.Provider>
  );
};
