import React from 'react';
import { usePlayer } from '../../contexts/PlayerContext';
import PlayerWrapper from './components/PlayerWrapper';
import PlayerContentView from './PlayerContentView';
import Footer from './Footer';
import AudioElement from './AudioElement';

const PlayerCore: React.FC<{ unavailable: boolean }> = ({ unavailable }) => {
  const {
    currentSong, loading, horizontalMode, gradientColor,
    lightPosition, playNextSong, playPreviousSong, openLibrary,
    playerState, togglePlayPause,
    skipForward, skipBackward
  } = usePlayer();

  return (
    <>
      <PlayerWrapper
        currentSong={currentSong}
        loading={loading}
        horizontalMode={horizontalMode}
        gradientColor={gradientColor}
        lightPosition={lightPosition}
        playNextSong={playNextSong}
        playPreviousSong={playPreviousSong}
        openLibrary={openLibrary}
      >
        <PlayerContentView unavailable={unavailable} />
        <Footer />
      </PlayerWrapper>

      <AudioElement
        currentSong={currentSong}
        playerState={playerState}
        togglePlayPause={togglePlayPause}
        skipForward={skipForward}
        skipBackward={skipBackward}
        playNextSong={playNextSong}
        playPreviousSong={playPreviousSong}
      />
    </>
  );
};

export default React.memo(PlayerCore);
