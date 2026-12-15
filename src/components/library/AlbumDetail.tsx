import { useArtistProfile } from '@/hooks/useArtistProfile';
import { Play, Shuffle, Share2 } from 'lucide-react';
import type { Album, Song } from '@/data/musicData';
import AppleStyleSongRow from './AppleStyleSongRow';
import { copyToClipboard, generateAlbumShareLink, getMusicShareMessage } from '@/utils/shareUtils';
import { toast } from 'sonner';
import SmartCover from '@/components/shared/SmartCover';

export default function AlbumDetail({ album, onSelectSong, inline = false }: {
  album: Album;
  onSelectSong: (song: Song) => void;
  inline?: boolean;
}) {
  const { profile } = useArtistProfile();
  const tracks = album.songs || [];
  const share = async () => {
    const url = generateAlbumShareLink(album);
    try {
      if (navigator.share) {
        try {
          await navigator.share({ title: album.title, text: getMusicShareMessage(profile?.share_message), url });
          return;
        } catch (error) {
          if (error instanceof DOMException && error.name === 'AbortError') return;
        }
      }
      await copyToClipboard(url);
      toast.success('Album link copied');
    } catch {
      toast.error('Could not share this album');
    }
  };

  return <article aria-label={album.title} className="space-y-4">
    <div className={inline ? 'text-center' : 'flex items-center gap-4 rounded-2xl border border-white/10 p-3 sm:p-5'}>
      {!inline && <SmartCover src={album.coverArt} priority alt={album.title}
        className="h-24 w-24 shrink-0 rounded-xl object-cover ring-1 ring-white/15 sm:h-36 sm:w-36" />}
      <div aria-live={inline ? 'polite' : undefined} aria-atomic={inline ? true : undefined} className="min-w-0">
        <h2 className="break-words text-[clamp(1.4rem,5vw,2.125rem)] font-bold leading-tight tracking-tight">{album.title}</h2>
        <p className="mt-1 text-sm text-white/65">
          {[album.artist, (album.type || 'album').toUpperCase(), album.year,
            `${tracks.length} ${tracks.length === 1 ? 'track' : 'tracks'}`].filter(Boolean).join(' · ')}
        </p>
        {!inline && album.label && <p className="mt-1 text-xs text-white/60">{album.label}</p>}
      </div>
    </div>
    <div className={`flex flex-wrap items-center gap-2 ${inline ? 'justify-center' : ''}`}>
      <button type="button" className="inline-flex min-h-11 items-center gap-2 rounded-full bg-white px-5 text-sm font-bold text-black hover:bg-white/90 disabled:opacity-40"
        onClick={() => tracks[0] && onSelectSong(tracks[0])} disabled={!tracks.length}>
        <Play size={15} fill="currentColor" /> Play All
      </button>
      <button type="button" aria-label="Shuffle release" title="Shuffle release"
        className="grid size-11 place-items-center rounded-full border border-white/15 bg-white/5 hover:bg-white/10 disabled:opacity-40"
        onClick={() => tracks.length && onSelectSong(tracks[Math.floor(Math.random() * tracks.length)])} disabled={!tracks.length}>
        <Shuffle size={16} />
      </button>
      {album.id !== 'singles-pool' && <button type="button" onClick={() => void share()} aria-label="Share release" title="Share release"
        className="grid size-11 place-items-center rounded-full border border-white/15 bg-white/5 hover:bg-white/10">
        <Share2 size={16} />
      </button>}
    </div>
    {!inline && album.description && <p className="whitespace-pre-line break-words text-sm text-white/70">{album.description}</p>}
    {tracks.length ? (
      <ol aria-label={`${album.title} tracks`} className="divide-y divide-white/10">
        {tracks.map((song, i) => <li key={`${song.id}-${i}`}>
          <AppleStyleSongRow song={song} index={i} onSelect={onSelectSong} />
        </li>)}
      </ol>
    ) : <p className="py-8 text-center text-sm text-white/60">No tracks on this release yet.</p>}
  </article>;
}
