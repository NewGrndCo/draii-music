import React, { lazy, Suspense, useEffect, useRef } from 'react';
import { ChevronUp, Pause, Play, SkipForward } from 'lucide-react';
import SmartCover from '@/components/shared/SmartCover';
import { canWarmLibrary, isLibraryProject } from '@/lib/libraryArtwork';
import { getLibraryLayout } from '@/lib/libraryLayout';
import { usePlayer } from '../../contexts/PlayerContext';

const loadMusicLibrary = () => import('../MusicLibrary');
const MusicLibrary = lazy(loadMusicLibrary);

function LibraryMiniPlayer({ onOpenPlayer }: { onOpenPlayer: () => void }) {
  const { currentSong, playerState, togglePlayPause, playNextSong } = usePlayer();
  if (!currentSong) return null;
  return <section aria-label="Library mini-player"
    className="shrink-0 border-t border-white/10 bg-[#191720] px-3 pb-[env(safe-area-inset-bottom)] sm:px-6">
    <div className="flex min-h-[62px] items-center gap-2.5">
      <button type="button" onClick={onOpenPlayer} aria-label={`Back to main player: ${currentSong.title}`}
        className="-ml-1 flex min-h-12 min-w-0 flex-1 items-center gap-2.5 rounded-lg px-1 text-left hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-violet-300">
        <SmartCover src={currentSong.coverArt} className="size-10 shrink-0 rounded-md object-cover" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold">{currentSong.title}</span>
          <span className="block truncate text-xs text-white/65">{currentSong.artist}</span>
        </span>
        <ChevronUp size={16} aria-hidden="true" className="mr-1 shrink-0 text-white/65" />
      </button>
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
  const returnToPlayer = useRef(false);
  const warmedCover = useRef<HTMLImageElement | null>(null);
  const firstCover = albums.find(isLibraryProject)?.coverArt;
  useEffect(() => {
    if (!firstCover || loading || showLibrary || !canWarmLibrary()) return;
    // Fetch only the first public project cover, after the player has drawn.
    // Keep the app's original URL so the active cover can reuse the request.
    const warm = () => {
      if (document.visibilityState === 'hidden' || warmedCover.current) return;
      void loadMusicLibrary().catch(() => {});
      const image = new Image();
      image.setAttribute('fetchpriority', 'low');
      image.decoding = 'async';
      image.src = firstCover;
      warmedCover.current = image;
    };
    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(warm, { timeout: 1800 });
      return () => window.cancelIdleCallback(id);
    }
    const id = window.setTimeout(warm, 600);
    return () => window.clearTimeout(id);
  }, [firstCover, loading, showLibrary]);
  useEffect(() => {
    if (showLibrary || !returnToPlayer.current) return;
    returnToPlayer.current = false;
    const mainPlayer = document.getElementById('main-music-player');
    mainPlayer?.focus({ preventScroll: true });
    mainPlayer?.scrollIntoView({ block: 'start', behavior: 'instant' });
  }, [showLibrary]);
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
        player={<LibraryMiniPlayer onOpenPlayer={() => { returnToPlayer.current = true; closeLibrary(); }} />}
        recentSongs={recentSongs}
      />
    </Suspense>
  );
};
export default React.memo(DialogsContainer);
