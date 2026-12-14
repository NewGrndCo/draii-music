import React from 'react';
import { Play } from 'lucide-react';
import type { Song } from '@/data/musicData';
import SmartCover from '@/components/shared/SmartCover';

interface Props {
  song: Song;
  index?: number;
  onSelect: (song: Song) => void;
}

const AppleStyleSongRow: React.FC<Props> = ({ song, index, onSelect }) => (
  <button type="button" onClick={() => onSelect(song)} aria-label={`Play ${song.title}`}
    className="flex w-full min-w-0 items-center gap-2.5 rounded-lg px-1.5 py-2 text-left hover:bg-white/[0.06] focus-visible:outline focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-violet-300 sm:px-2">
    {index !== undefined && <span className="w-5 shrink-0 text-center text-xs tabular-nums text-white/55">{index + 1}</span>}
    <SmartCover src={song.coverArt} className="size-10 shrink-0 rounded-md object-cover" iconClassName="h-4 w-4" />
    <span className="min-w-0 flex-1">
      <span className="block truncate text-sm font-medium text-white">{song.title}</span>
      <span className="block truncate text-xs text-white/60">{song.artist}</span>
    </span>
    <span className="grid size-8 shrink-0 place-items-center rounded-full bg-white/[0.08]" aria-hidden="true"><Play size={13} fill="currentColor" /></span>
  </button>
);
export default React.memo(AppleStyleSongRow);
