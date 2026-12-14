import React, { lazy, Suspense } from 'react';
import { Pause, Play, SkipForward } from 'lucide-react';
import SmartCover from '@/components/shared/SmartCover';
import { getLibraryLayout } from '@/lib/libraryLayout';
import { usePlayer } from '../../contexts/PlayerContext';

const MusicLibrary = lazy(() => import('../MusicLibrary'));

function LibraryMiniPlayer() {
  const { currentSong, playerState, togglePlayPause, playNextSong } = usePlayer();
  if (!currentSong) return null;
  return <section aria-label="Library mini-player"
    className="shrink-0 border-t border-white/10 bg-[#191720] px-3 pb-[env(safe-area-inset-bottom)] sm:px-6">
    <div className="flex min-h-[62px] items-center gap-2.5">
      <SmartCover src={currentSong.coverArt} className="size-10 shrink-0 rounded-md object-cover" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold">{currentSong.title}</p>
        <p className="truncate text-xs text-white/65">{currentSong.artist}</p>
      </div>
      <button type="button" aria-label={playerState.isPlaying ? 'Pause current song' : 'Resume current song'}
        onClick={togglePlayPause} className="grid size-11 shrink-0 place-items-center rounded-full border border-white/20 hover:bg-white/10">
        {playerState.isPlaying ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" />}
      </button>
      <button type="button" aria-label="Next song" className="grid size-11 shrink-0 place-items-center rounded-full hover:bg-white/10"
        onClick={playNextSong}><SkipForward size={18} fill="currentColor" /></button>
    </div>
  </section>;
}

const DialogsContainer: React.FC<{ sections?: string[] }> = ({ sections }) => {
  const { albums, loading, showLibrary, closeLibrary, playSong, libraryAlbumSlug, recentSongs } = usePlayer();
  if (!showLibrary) return null;
  return (
    <Suspense fallback={null}>
      <MusicLibrary
        albums={albums}
        onSelectSong={playSong}
        onClose={closeLibrary}
        isVisible={showLibrary}
        isLoading={loading}
        initialAlbumSlug={libraryAlbumSlug}
        layout={getLibraryLayout(sections)}
        player={<LibraryMiniPlayer />}
        recentSongs={recentSongs}
      />
    </Suspense>
  );
};
export default React.memo(DialogsContainer);
