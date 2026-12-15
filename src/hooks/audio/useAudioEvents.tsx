
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { AudioPlayerState } from './useAudioState';

export const useAudioEvents = (
  playerState: AudioPlayerState,
  setPlayerState: (stateFn: (prev: AudioPlayerState) => AudioPlayerState) => void
) => {
  const onEndCallback = useRef<(fraction: number) => void>(() => {});
  const repeatRef = useRef(playerState.repeat);

  useEffect(() => {
    repeatRef.current = playerState.repeat;
  }, [playerState.repeat]);

  const updateProgress = useCallback((audioElement: HTMLAudioElement) => {
    const currentTime = audioElement.currentTime;
    setPlayerState(prev => 
      prev.currentTime !== currentTime 
        ? { ...prev, currentTime }
        : prev
    );
  }, [setPlayerState]);

  const updateDuration = useCallback((audioElement: HTMLAudioElement) => {
    if (audioElement.duration && !isNaN(audioElement.duration)) {
      const duration = audioElement.duration;
      setPlayerState(prev => ({
        ...prev,
        duration
      }));
    }
  }, [setPlayerState]);

  const handleSongEnd = useCallback((fraction: number) => {
    if (repeatRef.current) return;
    
    setPlayerState(prev => ({
      ...prev,
      currentTime: 0,
      isPlaying: false
    }));
    
    onEndCallback.current(fraction);
  }, [setPlayerState]);

  const handlePlaying = useCallback(() => {
    setPlayerState(prev => ({ ...prev, isReady: true, hasStartedPlayback: true }));
  }, [setPlayerState]);

  const handleCanPlay = useCallback(() => {
    setPlayerState(prev => ({ ...prev, isReady: true }));
  }, [setPlayerState]);

  const handleLoadStart = useCallback(() => {
    setPlayerState(prev => ({ ...prev, isReady: false }));

  }, [setPlayerState]);

  const handleError = useCallback(() => {
    setPlayerState(prev => ({ ...prev, playbackError: true, isReady: false, isPlaying: false }));
  }, [setPlayerState]);

  const setOnEndCallback = useCallback((callback: (fraction: number) => void) => {
    onEndCallback.current = callback;
  }, []);

  return useMemo(() => ({
    updateProgress,
    updateDuration,
    handleSongEnd,
    handlePlaying,
    handleCanPlay,
    handleLoadStart,
    handleError,
    setOnEndCallback,

  }), [
    updateProgress,
    updateDuration,
    handleSongEnd,
    handlePlaying,
    handleCanPlay,
    handleLoadStart,
    handleError,
    setOnEndCallback,
  ]);
};
