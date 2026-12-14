import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Search, X } from 'lucide-react';
import type { Album, Song } from '@/data/musicData';
import SmartCover from '@/components/shared/SmartCover';
import { cn } from '@/lib/utils';
import type { getLibraryLayout } from '@/lib/libraryLayout';
import AppleStyleSongRow from './AppleStyleSongRow';
import AlbumDetail from './AlbumDetail';
import ReleaseCoverFlow from './ReleaseCoverFlow';

interface Props {
  albums: Album[];
  onSelectSong: (song: Song) => void;
  onClose: () => void;
  isVisible: boolean;
  initialAlbumSlug?: string | null;
  layout: ReturnType<typeof getLibraryLayout>;
  player: React.ReactNode;
  recentSongs: Song[];
}

const RELEASE_TYPES = new Set(['album', 'ep', 'compilation', 'collaboration', 'mixtape']);
const BROWSE_TABS = { projects: 'Projects', singles: 'Singles' } as const;
const FILTERS = { all: 'All singles', collabs: 'Collabs', recent: 'Recently Played' } as const;

function AlbumCard({ album, onOpen }: { album: Album; onOpen: () => void }) {
  return <button type="button" onClick={onOpen}
    className="flex min-w-0 flex-col gap-2 rounded-xl text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-violet-300">
    <SmartCover src={album.coverArt} className="aspect-square w-full rounded-xl object-cover ring-1 ring-white/10" />
    <span className="w-full min-w-0 px-0.5">
      <span className="block truncate text-sm font-semibold">{album.title}</span>
      <span className="block truncate text-xs uppercase tracking-wide text-white/65">
        {album.type || 'album'} · {album.songs.length} {album.songs.length === 1 ? 'track' : 'tracks'}
      </span>
    </span>
  </button>;
}

export default function AppleStyleLibrary({ albums, onSelectSong, onClose, isVisible, initialAlbumSlug, layout, player, recentSongs }: Props) {
  const [tab, setTab] = useState<keyof typeof BROWSE_TABS>('projects');
  const [filter, setFilter] = useState<keyof typeof FILTERS>('all');
  const [query, setQuery] = useState('');
  const [flowId, setFlowId] = useState<string | null>(null);
  const [detailId, setDetailId] = useState<string | null>(() => {
    return albums.find(a => a.slug === initialAlbumSlug || a.id === initialAlbumSlug)?.id ?? null;
  });
  const viewport = useRef<HTMLDivElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const savedBrowseScroll = useRef(0);
  const returnFocus = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!isVisible) return;
    const prev = document.body.style.overflow;
    returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    document.body.style.overflow = 'hidden';
    back.current?.focus({ preventScroll: true });
    return () => {
      document.body.style.overflow = prev;
      returnFocus.current?.focus({ preventScroll: true });
    };
  }, [isVisible]);

  const term = query.trim().toLowerCase();
  const releases = useMemo(() => albums.filter(album => album.id !== 'singles-pool' && album.songs.length
    && RELEASE_TYPES.has((album.type || album.songs[0]?.category || '').toLowerCase())
    && (!term || [album.title, album.artist].some(value => value.toLowerCase().includes(term)))), [albums, term]);
  const singles = useMemo(() => {
    const byId = new Map<string, Song>();
    for (const album of albums) {
      for (const song of album.songs) {
        if ((album.type || song.category || '').toLowerCase() === 'single' && !byId.has(song.id)) {
          byId.set(song.id, song);
        }
      }
    }
    const all = [...byId.values()];
    const base = filter === 'recent' ? recentSongs.flatMap(song => {
      const single = byId.get(song.id);
      return single ? [single] : [];
    }) : filter === 'collabs' ? all.filter(song => song.isCollab) : all;
    return term ? base.filter(song => [song.title, song.artist, song.album].some(value => value?.toLowerCase().includes(term))) : base;
  }, [albums, filter, recentSongs, term]);

  const active = Math.max(0, releases.findIndex(a => a.id === flowId));
  const selected = releases[active];
  const detail = albums.find(a => a.id === detailId);
  const shownDetailId = detail?.id;
  useEffect(() => {
    if (viewport.current) viewport.current.scrollTop = shownDetailId ? 0 : savedBrowseScroll.current;
  }, [shownDetailId]);
  const goBack = () => {
    if (detail) setDetailId(null);
    else onClose();
  };
  const resetScroll = () => { if (viewport.current) viewport.current.scrollTop = 0; };
  const changeQuery = (value: string) => { setQuery(value); resetScroll(); };
  const browse = (next: typeof tab) => { setTab(next); resetScroll(); };

  if (!isVisible) return null;
  return <div className="fixed inset-0 z-50 flex justify-center overflow-hidden bg-[#0c0b10] text-white" role="dialog" aria-modal="true"
    aria-label="Music Library" onKeyDown={e => {
      if (e.key === 'Escape') { e.stopPropagation(); goBack(); return; }
      if (e.key !== 'Tab') return;
      const controls = Array.from(e.currentTarget.querySelectorAll<HTMLElement>(
        'button:not(:disabled):not([tabindex="-1"]), input, select, a[href]',
      )).filter(node => node.getClientRects().length > 0);
      const edge = e.shiftKey ? controls[0] : controls.at(-1);
      if (document.activeElement !== edge) return;
      e.preventDefault();
      (e.shiftKey ? controls.at(-1) : controls[0])?.focus();
    }}>
    <div className="flex h-full w-full max-w-5xl min-w-0 flex-col">
      <header className="shrink-0 px-4 pb-2 pt-[max(0.6rem,env(safe-area-inset-top))] sm:px-6">
        <div className="flex items-center gap-2">
          <button ref={back} type="button" onClick={goBack} className="-ml-1 grid size-11 shrink-0 place-items-center rounded-full hover:bg-white/10"
            aria-label={detail ? 'Back to Music Library' : 'Close Music Library'}><ArrowLeft size={22} /></button>
          <h1 className="text-xl font-bold tracking-tight sm:text-2xl">{detail ? 'Library' : 'Music Library'}</h1>
        </div>
        {!detail && <div className="mt-1 flex flex-wrap items-center gap-2.5">
          <div className="relative min-w-0 flex-[1_1_220px]">
            <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-white/55" />
            <input value={query} onChange={e => changeQuery(e.target.value)} aria-label="Search music" placeholder="Search music"
              className="h-10 w-full rounded-xl border border-white/15 bg-white/[0.065] pl-9 pr-9 text-base text-white placeholder:text-white/60 sm:text-sm" />
            {query && <button type="button" onClick={() => changeQuery('')} aria-label="Clear search" className="absolute right-1 top-0 grid size-10 place-items-center text-white/70"><X size={16} /></button>}
          </div>
          <div role="group" aria-label="Browse music" className="flex flex-[1_1_198px] rounded-full border border-white/10 bg-white/[0.065] p-0.5 sm:max-w-[260px]">
            {(Object.keys(BROWSE_TABS) as (keyof typeof BROWSE_TABS)[]).map(key => <button type="button" key={key} onClick={() => browse(key)}
              aria-pressed={tab === key} className={cn('min-h-9 flex-1 rounded-full px-3 text-sm font-semibold capitalize',
                tab === key ? 'bg-violet-300 text-[#171021]' : 'text-white/80 hover:bg-white/10')}>{BROWSE_TABS[key]}</button>)}
          </div>
        </div>}
      </header>
      <div ref={viewport} className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain px-4 pb-5 sm:px-6">
        {detail ? <AlbumDetail album={detail} onSelectSong={onSelectSong} /> : tab === 'singles' ? (
          <>
            <label className="my-2 flex items-center gap-2.5 text-sm text-white/75">
              <span>Filter</span>
              <select value={filter} onChange={event => { setFilter(event.target.value as keyof typeof FILTERS); resetScroll(); }}
                className="min-h-10 rounded-xl border border-white/15 bg-[#1a1821] px-3 text-white">
                {Object.entries(FILTERS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
            {singles.length ? <div className="divide-y divide-white/10">{singles.map(song =>
              <AppleStyleSongRow key={song.id} song={song} onSelect={onSelectSong} />)}</div>
              : <Empty query={query} kind="singles" clear={() => changeQuery('')} />}
          </>
        ) : !selected ? <Empty query={query} kind="projects" clear={() => changeQuery('')} /> : layout === 'grid' ? (
          <div className="grid grid-cols-2 gap-4 pt-3 sm:grid-cols-3 lg:grid-cols-4">
            {releases.map(album => <AlbumCard key={album.id} album={album} onOpen={() => {
              savedBrowseScroll.current = viewport.current?.scrollTop || 0;
              setDetailId(album.id);
            }} />)}
          </div>
        ) : (
          <div className="space-y-3 pt-3">
            <ReleaseCoverFlow albums={releases} active={active} select={index => setFlowId(releases[index].id)} />
            <AlbumDetail inline album={selected} onSelectSong={onSelectSong} />
          </div>
        )}
      </div>
      {player}
    </div>
  </div>;
}

function Empty({ query, kind, clear }: { query: string; kind: string; clear: () => void }) {
  return <div className="px-3 py-12 text-center text-sm text-white/70">
    {query.trim() ? `No matches for “${query.trim()}”` : `No ${kind} available yet`}
    {!!query.trim() && <button type="button" className="mx-auto mt-3 block underline" onClick={clear}>Clear search</button>}
  </div>;
}
