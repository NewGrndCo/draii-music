
import { useCallback } from 'react';
import { Song } from '../../data/musicData';
import { toast } from 'sonner';
import { AudioPlayerState } from './useAudioPlayer';

export const usePlayerControls = (
  currentSong: Song | null,
  playerState: AudioPlayerState,
  audioRef: React.RefObject<HTMLAudioElement>,
  applyPlaybackIntent: (playing: boolean) => void,
  setCurrentSong: (song: Song) => void,
  setPlayerState: (stateFn: (prev: AudioPlayerState) => AudioPlayerState) => void
) => {
  const toggleRepeat = useCallback(() => {
    setPlayerState(prev => {
      const newRepeat = !prev.repeat;
      if (audioRef.current) {
        audioRef.current.loop = newRepeat;
      }
      toast.info(newRepeat ? 'Repeat turned on' : 'Repeat turned off', {
        duration: 2000
      });
      return { ...prev, repeat: newRepeat };
    });
  }, [audioRef, setPlayerState]);
  
  const playSong = useCallback((song: Song, start = true) => {
    setCurrentSong(song);
    setPlayerState(prev => ({
      ...prev, isPlaying: start, hasStartedPlayback: false, currentTime: 0, duration: 0,
      isReady: false, playbackError: false, sourceRevision: prev.sourceRevision + 1
    }));
  }, [setCurrentSong, setPlayerState]);

  const requestPlayback = useCallback((playing: boolean) => {
    if (!currentSong || (playing && document.body.dataset.audioSignupBlocked === 'true')) return;
    if (playing && playerState.playbackError) {
      playSong(currentSong);
      return;
    }
    setPlayerState(prev => ({ ...prev, isPlaying: playing }));
    // Invoke native play() in the actual tap/click, not in a later React effect.
    // Safari can reject a deferred call even when it originated from a button.
    applyPlaybackIntent(playing);
  }, [currentSong, playerState.playbackError, playSong, applyPlaybackIntent, setPlayerState]);

  const togglePlayPause = useCallback(() => {
    requestPlayback(!playerState.isPlaying);
  }, [requestPlayback, playerState.isPlaying]);
  
  const seekTo = useCallback((time: number) => {
    if (audioRef.current && Number.isFinite(time) && audioRef.current.readyState > 0) {
      audioRef.current.currentTime = time;
      setPlayerState(prev => ({
        ...prev,
        currentTime: time
      }));
    }
  }, [audioRef, setPlayerState]);
  
  const setVolume = useCallback((volume: number) => {
    if (audioRef.current) {
      const newVolume = Math.max(0, Math.min(1, volume));
      audioRef.current.volume = newVolume;
      setPlayerState(prev => ({
        ...prev,
        volume: newVolume
      }));
    }
  }, [audioRef, setPlayerState]);

  return {
    toggleRepeat,
    playSong,
    togglePlayPause,
    requestPlayback,
    seekTo,
    setVolume
  };
};
