
import { useState } from 'react';
import { Song } from '../../data/musicData';

export interface AudioPlayerState {
  isPlaying: boolean;
  hasStartedPlayback: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  repeat: boolean;
  isReady: boolean;
  playbackError: boolean;
  sourceRevision: number;
}

export const useAudioState = () => {
  const [currentSong, setCurrentSong] = useState<Song | null>(null);
  const [playerState, setPlayerState] = useState<AudioPlayerState>({
    isPlaying: false,
    hasStartedPlayback: false,
    currentTime: 0,
    duration: 0,
    volume: 1.0,
    repeat: false,
    isReady: false,
    playbackError: false,
    sourceRevision: 0,
  });

  return {
    currentSong,
    setCurrentSong,
    playerState,
    setPlayerState
  };
};
