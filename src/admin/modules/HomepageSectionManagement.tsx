import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Check, Loader2, Plus, Save, Search, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useMusicLibrary } from '@/hooks/useMusicLibrary';
import type { Song } from '@/data/musicData';
import NextUpSongs from '@/components/player/NextUpSongs';
import { adminUpdate } from '../lib/api';
import { actionStyle, inputStyle, outlineStyle } from '../lib/collection';
import { toast } from 'sonner';

type Mode = 'next_up' | 'instagram';
type Config = { homepage_music_mode: Mode; instagram_song_ids: string[] };
const MAX_SONGS = 100;

function TrackArtwork({ song }: { song: Song }) {
  return <img src={song.coverArt} alt="" width={32} height={32}
    className="h-8 w-8 shrink-0 rounded-md object-cover" loading="lazy" />;
}

export default function HomepageSectionManagement({ profileId, initial, visible }: {
  profileId: string; initial: Config | null; visible: boolean;
}) {
  const [saved, setSaved] = useState<Config | null>(initial);
  const [mode, setMode] = useState<Mode>(initial?.homepage_music_mode === 'instagram' ? 'instagram' : 'next_up');
  const [ids, setIds] = useState<string[]>(initial?.instagram_song_ids ?? []);
  const [search, setSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [previewWide, setPreviewWide] = useState(false);
  const { albums, loading, error, retry } = useMusicLibrary();
  const byId = useMemo(() => {
    const index = new Map<string, Song>();
    for (const album of albums) for (const song of album.songs) {
      if (song.audioSrc && !index.has(song.id)) index.set(song.id, song);
    }
    return index;
  }, [albums]);
  const selected = useMemo(() => new Set(ids), [ids]);
  const publicRows = ids.flatMap(id => {
    const song = byId.get(id);
    return song ? [song] : [];
  });
  const query = search.trim().toLocaleLowerCase();
  const matching = [...byId.values()].filter(song =>
    !query || [song.title, song.artist, song.album].some(value => value?.toLocaleLowerCase().includes(query))
  );
  const pending = !!saved && (saved.homepage_music_mode !== mode ||
    saved.instagram_song_ids.length !== ids.length ||
    saved.instagram_song_ids.some((id, i) => ids[i] !== id));
  const playlistNeedsSong = mode === 'instagram' && !publicRows.length;
  const changesCollection = !!saved && (
    saved.instagram_song_ids.length !== ids.length || saved.instagram_song_ids.some((id, i) => ids[i] !== id)
  );
  const canSave = pending && !saving && !playlistNeedsSong && (!changesCollection || (!loading && !error));

  function move(index: number, delta: -1 | 1) {
    const destination = index + delta;
    if (destination < 0 || destination >= ids.length) return;
    const next = [...ids];
    [next[index], next[destination]] = [next[destination], next[index]];
    setIds(next);
  }

  async function save() {
    if (!canSave || !saved) return;
    setSaving(true);
    setSaveError(false);
    try {
      const fields: Partial<Config> = {};
      if (mode !== saved.homepage_music_mode) fields.homepage_music_mode = mode;
      if (changesCollection) fields.instagram_song_ids = ids;
      const result = await adminUpdate<Config>('artist_profile', profileId, fields);
      setSaved(result);
      setMode(result.homepage_music_mode);
      setIds(result.instagram_song_ids);
      toast.success('Homepage section saved');
    } catch { setSaveError(true); }
    finally { setSaving(false); }
  }

  return <section className="admin-glass min-w-0 space-y-4 rounded-2xl p-4 sm:p-5 lg:col-span-2" aria-labelledby="homepage-music-title">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h3 id="homepage-music-title" className="text-base font-semibold">Homepage Section Management</h3>
        <p className="mt-1 text-sm text-white/65">Choose what appears in the existing Next Up slot. Switching modes keeps both collections intact.</p>
      </div>
      {!!saved && <span role="status" className="pt-1 text-xs text-white/70">{pending ? 'Unsaved section changes' : 'Section settings saved'}</span>}
    </div>
    {!saved ? <p role="status" className="rounded-xl border border-white/10 p-3 text-sm text-white/75">These controls will be available after the homepage section backend update is installed.</p> : <>
      <fieldset disabled={saving} className="min-w-0 space-y-2">
        <legend className="mb-2 text-sm font-medium">Public homepage mode</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {(['next_up', 'instagram'] as const).map(value => <label key={value}
            className={'flex min-h-11 items-start gap-3 rounded-xl border p-3 text-sm ' + (mode === value ? 'border-violet-400/55 bg-violet-500/15' : 'border-white/10 bg-white/5')}>
            <input type="radio" name="homepage-music-mode" value={value} checked={mode === value}
              onChange={() => setMode(value)} className="mt-0.5 h-4 w-4 shrink-0 accent-violet-400" />
            <span className="min-w-0"><span className="block font-medium">{value === 'next_up' ? 'Next Up' : 'Heard on Instagram'}</span>
              <span className="mt-1 block text-xs text-white/65">{value === 'next_up' ? 'Use the original automatic picks.' : 'Show the songs you choose below.'}</span></span>
          </label>)}
        </div>
      </fieldset>
      {!visible && <p className="rounded-xl border border-amber-300/20 bg-amber-300/5 p-3 text-sm text-amber-100">This slot is hidden in Homepage sections. Show it there to display either mode.</p>}
      <div className="grid min-w-0 gap-4 lg:grid-cols-2">
        <div className="min-w-0 space-y-2 rounded-xl border border-white/10 p-3">
          <h4 className="text-sm font-semibold">Browse your public library</h4>
          <Label htmlFor="instagram-song-search" className="sr-only">Search public songs</Label>
          <div className="relative">
            <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/55" />
            <Input id="instagram-song-search" type="search" placeholder="Search songs, artists, or projects" value={search}
              onChange={e => setSearch(e.target.value)} className={inputStyle + ' pl-9'} />
          </div>
          {loading ? <p role="status" className="p-2 text-xs text-white/65">Loading the music library…</p> :
            error ? <div className="flex flex-wrap items-center justify-between gap-2 p-2">
              <p role="alert" className="text-xs text-amber-100">Could not load the music library.</p>
              <Button type="button" size="sm" variant="outline" className={outlineStyle} onClick={retry}>Retry</Button>
            </div> :
            !matching.length ? <p role="status" className="p-2 text-xs text-white/65">{query ? 'No matching songs.' : 'No playable public songs yet.'}</p> :
            <ul aria-label="Public song search results" className="max-h-64 space-y-1 overflow-y-auto pr-1" tabIndex={0}>
              {matching.map(song => <li key={song.id} className="flex min-w-0 items-center gap-2 rounded-lg bg-white/5 p-2">
                <TrackArtwork song={song} />
                <span className="mr-auto min-w-0"><span className="block truncate text-sm font-medium">{song.title}</span>
                  <span className="block truncate text-xs text-white/60">{song.artist}</span></span>
                <Button type="button" size="icon" variant="ghost" className="h-9 w-9 shrink-0" disabled={saving || selected.has(song.id) || ids.length >= MAX_SONGS}
                  aria-label={selected.has(song.id) ? song.title + ' already selected' : 'Add ' + song.title}
                  onClick={() => setIds(current => current.includes(song.id) || current.length >= MAX_SONGS ? current : [...current, song.id])}>
                  {selected.has(song.id) ? <Check aria-hidden className="h-4 w-4 text-violet-300" /> : <Plus aria-hidden className="h-4 w-4" />}
                </Button>
              </li>)}
            </ul>}
        </div>
        <div className="min-w-0 space-y-2 rounded-xl border border-white/10 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-semibold">Heard on Instagram collection</h4>
            <span className="text-xs text-white/60">{ids.length} / {MAX_SONGS} selected</span>
          </div>
          <p className="text-xs text-white/65">The homepage lists the first five playable songs, or six in the wide player. Use the arrows to set the order.</p>
          {ids.length ? <ol aria-label="Selected songs in playback order" className="max-h-64 space-y-1 overflow-y-auto pr-1" tabIndex={0}>
            {ids.map((id, i) => {
              const song = byId.get(id);
              const label = song?.title ?? 'song ' + (i + 1);
              return <li key={id} className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 rounded-lg bg-white/5 p-2">
                <span className="w-4 shrink-0 text-center text-xs text-white/60">{i + 1}</span>
                {song && <TrackArtwork song={song} />}
                <span className="mr-auto min-w-0 flex-[1_1_5rem]"><span className="block truncate text-sm font-medium">
                  {song?.title ?? (loading ? 'Loading song…' : 'Unavailable song')}
                </span><span className="block truncate text-xs text-white/60">{song?.artist ?? 'Not shown on the homepage'}</span></span>
                <span className="inline-flex shrink-0">
                  <Button type="button" size="icon" variant="ghost" className="h-9 w-9" aria-label={'Move ' + label + ' up'} disabled={saving || i === 0} onClick={() => move(i, -1)}><ArrowUp aria-hidden className="h-4 w-4" /></Button>
                  <Button type="button" size="icon" variant="ghost" className="h-9 w-9" aria-label={'Move ' + label + ' down'} disabled={saving || i === ids.length - 1} onClick={() => move(i, 1)}><ArrowDown aria-hidden className="h-4 w-4" /></Button>
                  <Button type="button" size="icon" variant="ghost" className="h-9 w-9" aria-label={'Remove ' + label} disabled={saving} onClick={() => setIds(current => current.filter(key => key !== id))}><X aria-hidden className="h-4 w-4" /></Button>
                </span>
              </li>;
            })}
          </ol> : <p className="p-2 text-xs text-white/65">Add songs from the library to get started.</p>}
        </div>
      </div>
      <details className="rounded-xl border border-white/10 bg-black/20 p-3">
        <summary className="cursor-pointer text-sm font-medium">Preview collection</summary>
        <div className="mt-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-white/65">Preview only. Listeners see the saved version.</p>
            <label className="flex items-center gap-2 text-xs"><input type="checkbox" className="accent-violet-400" checked={previewWide}
              onChange={e => setPreviewWide(e.target.checked)} /> Wide player</label>
          </div>
          {publicRows.length ? <NextUpSongs nextSongs={publicRows.slice(0, previewWide ? 6 : 5)} mode="instagram" previewOnly />
            : <p className="text-xs text-white/65">There are no playable songs in this collection yet.</p>}
        </div>
      </details>
      {saveError && <p role="alert" className="rounded-xl border border-amber-300/20 bg-amber-300/5 p-3 text-sm text-amber-100">Could not save the homepage section. Your draft is still here. Try again.</p>}
      <div className="flex flex-wrap items-center justify-end gap-2">
        {playlistNeedsSong && <p role="status" className="mr-auto text-xs text-amber-100">{loading ? 'Loading playable tracks…' : 'Add a playable song to enable Heard on Instagram.'}</p>}
        {pending && <Button type="button" variant="outline" className={outlineStyle} disabled={saving}
          onClick={() => { setMode(saved.homepage_music_mode); setIds(saved.instagram_song_ids); setSaveError(false); }}>Discard section changes</Button>}
        <Button type="button" className={actionStyle} disabled={!canSave} onClick={() => void save()}>
          {saving ? <Loader2 aria-hidden className="mr-2 h-4 w-4 animate-spin" /> : <Save aria-hidden className="mr-2 h-4 w-4" />}
          Save homepage section
        </Button>
      </div>
    </>}
  </section>;
}
