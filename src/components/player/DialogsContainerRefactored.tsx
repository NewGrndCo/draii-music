import React, { lazy, Suspense } from 'react';
import { usePlayer } from '../../contexts/PlayerContext';

const MusicLibrary = lazy(() => import('../MusicLibrary'));

const DialogsContainer: React.FC = () => {
  const { albums, loading, showLibrary, closeLibrary, handleSelectSong, libraryAlbumSlug } = usePlayer();
  if (!showLibrary) return <></>;

  return (
    <Suspense fallback={null}>
      <MusicLibrary
        albums={albums}
        onSelectSong={handleSelectSong}
        onClose={closeLibrary}
        isVisible={showLibrary}
        isLoading={loading}
        darkMode={false}
        onToggleDarkMode={() => {}}
        initialAlbumSlug={libraryAlbumSlug}
      />
    </Suspense>
  );
};

export default React.memo(DialogsContainer);
