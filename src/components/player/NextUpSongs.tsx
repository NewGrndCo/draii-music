
import React, { memo, useEffect, useRef } from 'react';
import { Song } from '../../data/musicData';
import { Heart, AudioLines, Instagram } from 'lucide-react';
import type { HomepageMusicMode } from '@/hooks/useHomepageMusic';
import { cn } from '@/lib/utils';

interface NextUpSongsProps {
  nextSongs: Song[];
  onSelectSong?: (song: Song) => void;
  mode?: HomepageMusicMode;
  onImpression?: (mode: HomepageMusicMode) => void;
  previewOnly?: boolean;
  horizontalMode?: boolean;
  openLibrary?: () => void;  // Prop to open library
}

export const MusicLibraryButton = ({ onOpen }: { onOpen: () => void }) => (
  <button type="button" onClick={onOpen} className="player-library-button inline-flex min-h-11 shrink-0 items-center rounded-lg">
    <span className="inline-flex h-8 items-center rounded-lg px-2.5 text-xs">Music Library</span>
  </button>
);

const NextUpSongs: React.FC<NextUpSongsProps> = ({ 
  nextSongs,
  mode = 'next_up',
  onImpression,
  previewOnly = false,
  onSelectSong, 
  horizontalMode = false,
  openLibrary
}) => {
  const displaySongs = openLibrary ? nextSongs.slice(0, horizontalMode ? 6 : 5) : nextSongs;
  const heading = useRef<HTMLHeadingElement>(null);
  const Row = previewOnly ? 'div' : 'button';
  useEffect(() => {
    const element = heading.current;
    if (!element || !onImpression || !displaySongs.length || !('IntersectionObserver' in window)) return;
    let observed = false;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.intersectionRatio < 0.5 || document.hidden) return;
      observed = true;
      observer.disconnect();
      onImpression(mode);
    }, { threshold: 0.5 });
    const refresh = () => { if (!document.hidden && !observed) { observer.unobserve(element); observer.observe(element); } };
    observer.observe(element);
    document.addEventListener('visibilitychange', refresh);
    return () => { observer.disconnect(); document.removeEventListener('visibilitychange', refresh); };
  }, [mode, onImpression, displaySongs.length]);
  
  // Format numbers for display with k/M suffix
  const formatCount = (count: number) => {
    if (count >= 1_000_000) {
      return `${(count / 1_000_000).toFixed(1)}M`;
    } else if (count >= 1_000) {
      return `${(count / 1_000).toFixed(1)}k`;
    } else {
      return count.toString();
    }
  };

  if (displaySongs.length === 0 && !openLibrary) return null;

  return (
    <div className={cn("mt-2 mb-4")}>
      <div className="flex items-center justify-between mb-2">
        <h3 ref={heading} className="flex min-w-0 items-center gap-1.5 text-xs uppercase text-white font-medium">
          {mode === 'instagram' && <Instagram aria-hidden="true" size={14} className="shrink-0" />}
          {mode === 'instagram' ? 'Heard on Instagram' : 'Next Up'}
        </h3>
        {openLibrary && <MusicLibraryButton onOpen={openLibrary} />}
      </div>
      {/* List layout for normal mode with glass effect */}
      <div className="space-y-1">
        {displaySongs.map((song) => (
          <Row {...(!previewOnly && { type: 'button', onClick: () => onSelectSong?.(song) })}
            key={song.id}
            className="flex w-full text-left items-center space-x-2 p-2 rounded-lg bg-white/5 backdrop-blur-sm cursor-pointer hover:bg-white/10 transition-colors border border-white/5"
          >
            <div className="relative">
              <img 
                src={song.coverArt} 
                alt={song.title} 
                className="w-8 h-8 rounded-md"
                loading="lazy" 
              />
              <div className="absolute inset-0 bg-gradient-to-br from-transparent to-black/40 rounded-md"></div>
            </div>
            <div className="flex-1 overflow-hidden">
              <p className="text-xs text-white font-medium truncate">{song.title}</p>
              <p className="text-xs text-white/80 truncate">{song.artist}</p>
            </div>
            <div className="flex items-center gap-2 text-xs text-white/70">
              <div className="flex items-center gap-1">
                <AudioLines size={12} />
                <span>{formatCount(song.playCount || 0)}</span>
              </div>
              <div className="flex items-center gap-1">
                <Heart size={12} className={cn(song.likesCount > 0 ? "text-red-500" : "")} fill={song.likesCount > 0 ? "currentColor" : "none"} />
                <span>{formatCount(song.likesCount || 0)}</span>
              </div>
            </div>
          </Row>
        ))}
      </div>
    </div>
  );
};

// Memoize the component to prevent unnecessary re-renders
export default memo(NextUpSongs);
