import { useArtistProfile } from '@/hooks/useArtistProfile';

import React, { useEffect, useRef, useState } from 'react';
import { Song } from '../../data/musicData';
import { Check, Share } from 'lucide-react';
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
  const [copiedSong, setCopiedSong] = useState<string | null>(null);
  const resetTimer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(resetTimer.current), []);
  const copied = !!currentSong && copiedSong === currentSong.id;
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
      clearTimeout(resetTimer.current);
      setCopiedSong(currentSong.id);
      resetTimer.current = setTimeout(() => setCopiedSong(null), 1600);
      toast.success('Link copied!', { description: 'Share with friends', duration: 2000 });
    } catch {
      toast.error('Failed to generate link', { duration: 2000 });
    }
  };
  return <div className="text-center relative player-song-info">
      {currentSong ? <>
          <div className="absolute right-0 top-0 flex items-center">
            <button type="button" onClick={handleShare} aria-label="Share song" title={copied ? "Link copied" : "Share song link"} className="text-white/70 hover:text-white transition-colors w-11 h-11 inline-flex items-center justify-center rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-white">
              {/* Copy-to-check feedback inspired by Xevrion's 21st.dev Share button. */}
              {copied ? <Check size={18} aria-hidden="true" className="player-share-confirmed" /> : <Share size={18} aria-hidden="true" className="player-share-icon" />}
            </button>
          </div>
          
          <div className="space-y-0.5">
            <h2 className="font-semibold text-white transition-opacity animate-enter mx-0 text-center px-11 text-3xl break-words">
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
