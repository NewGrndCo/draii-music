
import { useCallback, useEffect, useRef } from 'react';
import { Song } from '../../data/musicData';
import { AudioPlayerState } from './useAudioState';
import { useAudioEvents } from './useAudioEvents';

const LEGACY_PUBLIC_BASE = 'https://iextgszxpxeurbpncapv.supabase.co';

const getAudioSourceCandidates = (audioSrc: string): string[] => {
  if (!audioSrc) return [];
  if (/^https?:\/\//i.test(audioSrc)) return [audioSrc];

  const currentBase = import.meta.env.VITE_SUPABASE_URL;
  const cleanPath = audioSrc.replace(/^\/+/, '');
  const objectPath = cleanPath.replace(/^(song-audio|songs)\//, '');
  const isBucketQualified = cleanPath !== objectPath;

  return Array.from(new Set([
    isBucketQualified && `${currentBase}/storage/v1/object/public/${cleanPath}`,
    `${LEGACY_PUBLIC_BASE}/storage/v1/object/public/songs/${objectPath}`,
    `${currentBase}/storage/v1/object/public/song-audio/${objectPath}`,
    `${currentBase}/storage/v1/object/public/songs/${objectPath}`,
  ].filter(Boolean) as string[]));
};

export const useAudioElement = (
  currentSong: Song | null,
  playerState: AudioPlayerState,
  setPlayerState: (stateFn: (prev: AudioPlayerState) => AudioPlayerState) => void,
  events: ReturnType<typeof useAudioEvents>
) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const intent = useRef(false);
  const request = useRef(0);
  const appliedIntent = useRef<{ audio: HTMLAudioElement; playing: boolean } | null>(null);
  const play = useCallback((audio: HTMLAudioElement) => {
    const id = ++request.current;
    if (!intent.current || audio !== audioRef.current) return;
    if (document.body.dataset.audioSignupBlocked === 'true') {
      setPlayerState(prev => ({ ...prev, isPlaying: false }));
      return;
    }
    audio.play().catch((error: DOMException) => {
      if (request.current !== id || audio !== audioRef.current || error.name === 'AbortError') return;
      if (error.name === 'NotAllowedError') {
        setPlayerState(prev => ({ ...prev, isPlaying: false }));
      } else if (error.name !== 'NotSupportedError') {
        events.handleError();
      }
      // Media source errors advance the existing storage candidates via the error event.
    });
  }, [events, setPlayerState]);

  const applyPlaybackIntent = useCallback((playing: boolean) => {
    intent.current = playing;
    const audio = audioRef.current;
    if (!audio || (appliedIntent.current?.audio === audio && appliedIntent.current.playing === playing)) return;
    appliedIntent.current = { audio, playing };
    if (playing) {
      audio.preload = 'auto';
      play(audio);
    } else {
      request.current++;
      audio.pause();
    }
  }, [play]);

  useEffect(() => {
    if (!currentSong) return;
    const audio = new Audio();
    audioRef.current = audio;
    const candidates = getAudioSourceCandidates(currentSong.audioSrc);
    let source = 0;
    let timer: number | undefined;
    let retries = 0;
    let resumeAt = 0;
    const clearTimer = () => { window.clearTimeout(timer); timer = undefined; };
    const subscriptions = new AbortController();
    const on = (name: string, callback: () => void) => audio.addEventListener(name, callback, { signal: subscriptions.signal });
    on('timeupdate', () => {
      events.updateProgress(audio);
      if (!audio.paused && audio.readyState >= 3) { retries = 0; clearTimer(); }
    });
    on('loadedmetadata', () => {
      events.updateDuration(audio);
      if (resumeAt && Number.isFinite(audio.duration)) audio.currentTime = Math.min(resumeAt, audio.duration);
      resumeAt = 0;
    });
    on('loadstart', events.handleLoadStart);
    on('canplay', events.handleCanPlay);
    on('playing', () => { clearTimer(); events.handlePlaying(); });
    on('ended', () => {
      let covered = 0;
      for (let i = 0; i < audio.played.length; i++) covered += audio.played.end(i) - audio.played.start(i);
      events.handleSongEnd(Number.isFinite(audio.duration) && audio.duration > 0 ? covered / audio.duration : 0);
    });
    const stalled = () => {
      if (!intent.current || timer !== undefined) return;
      events.handleLoadStart();
      timer = window.setTimeout(() => {
        clearTimer();
        if (!intent.current || audio !== audioRef.current || audio.readyState >= 3) return;
        if (retries >= 2) { events.handleError(); return; }
        retries++;
        resumeAt = audio.currentTime || resumeAt;
        audio.load();
        play(audio);
        stalled();
      }, 4000);
    };
    on('waiting', stalled);
    on('stalled', stalled);
    on('error', () => {
      clearTimer();
      if (++source >= candidates.length) { events.handleError(); return; }
      audio.src = candidates[source];
      audio.load();
      if (intent.current) play(audio);
    });
    audio.preload = 'metadata';
    if (candidates.length) { audio.src = candidates[0]; audio.load(); }
    else events.handleError();
    document.dispatchEvent(new CustomEvent('song-color-change', { detail: { coverArt: currentSong.coverArt } }));
    return () => {
      clearTimer();
      subscriptions.abort();
      request.current++;
      audioRef.current = null;
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
    };
  }, [currentSong, playerState.sourceRevision, events, play]);

  useEffect(() => {
    const audio = audioRef.current;
    if (audio) { audio.volume = playerState.volume; audio.loop = playerState.repeat; }
  }, [currentSong, playerState.sourceRevision, playerState.volume, playerState.repeat]);

  useEffect(() => {
    applyPlaybackIntent(playerState.isPlaying);
  }, [currentSong, playerState.sourceRevision, playerState.isPlaying, applyPlaybackIntent]);

  useEffect(() => {
    const gate = () => {
      if (document.body.dataset.audioSignupBlocked !== 'true') return;
      applyPlaybackIntent(false);
      setPlayerState(prev => ({ ...prev, isPlaying: false }));
    };
    document.addEventListener('audio-signup-gate-change', gate);
    return () => document.removeEventListener('audio-signup-gate-change', gate);
  }, [applyPlaybackIntent, setPlayerState]);
  return { audioRef, applyPlaybackIntent };
};
