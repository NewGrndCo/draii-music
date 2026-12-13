import React from 'react';
import { Square, Heart, ExternalLink } from 'lucide-react';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '../ui/tooltip';
import { usePlayer } from '../../contexts/PlayerContext';
import { useArtistProfile } from '@/hooks/useArtistProfile';

interface VolumeControlProps {
  toggleLayout: () => void;
}

const VolumeControl: React.FC<VolumeControlProps> = ({ toggleLayout }) => {
  const { currentSong } = usePlayer();
  const { profile } = useArtistProfile();
  const supportUrl = (() => {
    try {
      const url = new URL(profile?.stripe_payment_link?.trim() || '');
      return url.protocol === 'https:' && !url.username && !url.password ? url.href : null;
    } catch {
      return null;
    }
  })();
  const supportEnabled = profile?.support_fund_enabled !== false && !!supportUrl;

  return (
    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 px-2 py-2">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        {supportEnabled && (
          <a href={supportUrl} target="_blank" rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-white/20 px-3 text-xs font-medium text-white/90 transition-colors hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white">
            <Heart size={14} aria-hidden="true" className="text-pink-300" /> Support the artist
          </a>
        )}
        {currentSong?.dspLink && (
          <a
            href={currentSong.dspLink}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Available on streaming services"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-2.5 text-xs text-white/75 transition-colors hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
          >
            <ExternalLink size={12} aria-hidden="true" />
            <span>Streaming links</span>
          </a>
        )}
      </div>
      <TooltipProvider>
        <Tooltip>
          <TooltipTrigger asChild>
            <button type="button" onClick={toggleLayout} aria-label="Toggle fullscreen"
              className="ml-auto inline-flex h-11 w-11 shrink-0 touch-manipulation items-center justify-center rounded-full text-white/80 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-white">
              <Square size={16} aria-hidden="true" />
            </button>
          </TooltipTrigger>
          <TooltipContent side="top" className="border-white/10 bg-black/90 text-xs text-white">
            Toggle fullscreen
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>
    </div>
  );
};

export default React.memo(VolumeControl);
