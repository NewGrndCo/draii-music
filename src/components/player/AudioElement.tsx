import React, { useEffect, useRef } from 'react';
import type { Song } from '../../data/musicData';

interface AudioElementProps {
  currentSong: Song | null;
  playerState: { isPlaying: boolean };
  seekTo: (time: number) => void;
  requestPlayback: (playing: boolean) => void;
  playNextSong: () => void;
  playPreviousSong: () => void;
}

const AudioElement: React.FC<AudioElementProps> = ({
  currentSong,
  playerState,
  seekTo,
  requestPlayback,
  playNextSong,
  playPreviousSong,
}) => {
  const actions = useRef({ seekTo, requestPlayback, playNextSong, playPreviousSong });
  useEffect(() => {
    actions.current = { seekTo, requestPlayback, playNextSong, playPreviousSong };
  }, [seekTo, requestPlayback, playNextSong, playPreviousSong]);

  const active = !!currentSong;
  useEffect(() => {
    if (!active || !navigator.mediaSession?.setActionHandler) return;
    const session = navigator.mediaSession;
    const set = (action: MediaSessionAction, callback: MediaSessionActionHandler | null) => {
      try { session.setActionHandler(action, callback); } catch { /* Browser does not support this action. */ }
    };

    // iOS may prefer the seconds buttons when both action pairs are offered.
    // Keep timeline scrubbing, but reserve the lock-screen buttons for tracks.
    set('seekbackward', null);
    set('seekforward', null);
    set('previoustrack', () => actions.current.playPreviousSong());
    set('nexttrack', () => actions.current.playNextSong());
    set('play', () => actions.current.requestPlayback(true));
    set('pause', () => actions.current.requestPlayback(false));
    set('seekto', ({ seekTime }) => {
      if (typeof seekTime === 'number' && Number.isFinite(seekTime)) actions.current.seekTo(seekTime);
    });

    return () => {
      for (const name of ['previoustrack', 'nexttrack', 'play', 'pause', 'seekto'] as const) set(name, null);
      session.metadata = null;
      session.playbackState = 'none';
    };
  }, [active]);

  const title = currentSong?.title;
  const artist = currentSong?.artist;
  const album = currentSong?.album;
  const coverArt = currentSong?.coverArt;
  useEffect(() => {
    if (!active || !navigator.mediaSession || typeof MediaMetadata === 'undefined') return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title, artist, album, artwork: coverArt ? [{ src: coverArt, sizes: '512x512' }] : [],
    });
  }, [active, title, artist, album, coverArt]);

  useEffect(() => {
    if (!active || !navigator.mediaSession) return;
    navigator.mediaSession.playbackState = playerState.isPlaying ? 'playing' : 'paused';
  }, [active, playerState.isPlaying]);

  return null;
};

export default React.memo(AudioElement);
