import { useArtistProfile } from '@/hooks/useArtistProfile';

import React from 'react';
import { Song } from '../../data/musicData';
import { Share2 } from 'lucide-react';
import { generateShareLink, copyToClipboard, getMusicShareMessage } from '../../utils/shareUtils';
import { toast } from 'sonner';

interface SongInfoProps {
  currentSong: Song | null;
  playCount: number;
  likesCount: number;
  liked: boolean;
  heartAnimation: boolean;
  onToggleLike: () => void;
  isPlaying: boolean;
  formatTime?: (time: number) => string;
  duration?: number;
}
const SongInfo: React.FC<SongInfoProps> = ({
  currentSong,
  playCount,
  likesCount,
  liked,
  heartAnimation,
  onToggleLike,
  isPlaying,
  formatTime,
  duration
}) => {
  const { profile } = useArtistProfile();
  const handleShare = async () => {
    if (!currentSong) return;
    const shareLink = generateShareLink(currentSong);
    const shareData: ShareData = {
      title: currentSong.title,
      text: getMusicShareMessage(profile?.share_message),
      url: shareLink,
    };
    try {
      if (navigator.share) {
        try {
          await navigator.share(shareData);
          return;
        } catch (error) {
          if (error instanceof DOMException && error.name === 'AbortError') return;
        }
      }
      await copyToClipboard(shareLink);
      toast.success('Link copied!', { description: 'Share with friends', duration: 2000 });
    } catch {
      toast.error('Failed to generate link', { duration: 2000 });
    }
  };
  return <div className="text-center relative player-song-info">
      {currentSong ? <>
          <div className="absolute right-0 top-0 flex items-center">
            <button onClick={handleShare} aria-label="Share song" title="Share song link" className="text-white/70 hover:text-white transition-colors w-11 h-11 inline-flex items-center justify-center rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-white">
              <Share2 size={18} />
            </button>
          </div>
          
          <div className="space-y-0.5">
            <h2 className="font-semibold text-white transition-opacity animate-enter mx-0 text-center px-0 text-3xl">
              {currentSong.title}
            </h2>
            <p className="text-white/80 transition-opacity text-lg">
              {currentSong.artist}
            </p>
          </div>
        </> : <h2 className="text-lg font-semibold text-white transition-opacity animate-enter">
          No song selected
        </h2>}
    </div>;
};
export default SongInfo;
