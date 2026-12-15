import React from 'react';
import { Heart, AudioLines } from 'lucide-react';
import { cn } from '@/lib/utils';
import './song-like-pulse.css';

export interface ActionButtonsProps {
  liked: boolean;
  heartAnimation: boolean;
  playCount: number;
  likesCount: number;
  toggleLike: () => void;
}

const ActionButtons: React.FC<ActionButtonsProps> = ({
  liked,
  heartAnimation,
  playCount,
  likesCount,
  toggleLike,
}) => {
  const formatCount = (count: number) => {
    if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1)}M`;
    if (count >= 1_000) return `${(count / 1_000).toFixed(1)}k`;
    return count.toString();
  };

  return (
    <div className="flex items-center justify-center space-x-6 mt-2 py-2 player-engagement">
      <div className="flex items-center space-x-1.5 text-white/70">
        <AudioLines size={18} />
        <span className="text-sm">{formatCount(playCount)}</span>
      </div>

      <div className="flex items-center space-x-1.5" data-swipe-action="like">
        <button
          type="button"
          onClick={toggleLike}
          aria-pressed={liked}
          className={cn(
            'song-like-button relative inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pink-300',
            liked && heartAnimation && 'song-like-button--celebrate',
            liked ? 'text-pink-400' : 'text-white/70 hover:text-white'
          )}
          title={liked ? 'Unlike' : 'Like'}
        >
          <Heart
            size={18}
            aria-hidden="true"
            fill={liked ? 'currentColor' : 'none'}
            className="song-like-heart relative z-10"
          />
        </button>
        <span className="text-sm text-white/70">{formatCount(likesCount)}</span>
      </div>
    </div>
  );
};

export default ActionButtons;
