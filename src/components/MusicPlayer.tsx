import React from 'react';
import PlayerContainer from './player/PlayerContainer';
import CoverArtAnimation from './player/CoverArtAnimation';

const MusicPlayer: React.FC = () => {
  return (
    <>
      <PlayerContainer />
      <CoverArtAnimation />
    </>
  );
};

export default React.memo(MusicPlayer);
