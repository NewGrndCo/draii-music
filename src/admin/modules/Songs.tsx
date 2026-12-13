import React, { useEffect, useMemo, useState } from 'react';
import { Loader2, Search, Pencil, Trash2, EyeOff, Eye, Upload, AudioLines } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { toast } from 'sonner';
import { listTable, updateRow, deleteRow, coverUrl, audioUrl } from '../lib/musicApi';
import { adminUploadFile } from '../lib/api';
import BulkUploader from '../components/BulkUploader';
import { invalidateMusicLibraryCache } from '@/hooks/useMusicLibrary';
import { useArtistProfile } from '@/hooks/useArtistProfile';
import SmartCover from '@/components/shared/SmartCover';

interface SongRow {
  id: string;
  title: string | null;
  artist: string | null;
  slug: string | null;
  duration: number | null;
  bpm: number | null;
  isrc: string | null;
  explicit: boolean;
  composer: string | null;
  producer: string | null;
  lyrics: string | null;
  genre: string | null;
  file_path: string | null;
  thumbnail_path: string | null;
  play_count: number | null;
  likes_count: number | null;
  hidden: boolean;
  dsp_link: string | null;
}

const Songs: React.FC<{ active: boolean }> = ({ active }) => {
  const { profile } = useArtistProfile();
  const defaultCover = profile?.default_cover_url || null;
  const [songs, setSongs] = useState<SongRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<'all' | 'visible' | 'hidden' | 'no-audio'>('all');
  const [sort, setSort] = useState('latest');
  const [changing, setChanging] = useState<string[]>([]);
  const [edit, setEdit] = useState<SongRow | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);

  const [revision, setRevision] = useState(0);
  const refresh = () => setRevision((value) => value + 1);
  useEffect(() => {
    if (!active) return;
    let current = true;
    listTable<SongRow>('songs')
      .then((rows) => {
        if (!current) return;
        setSongs(rows);
        setLoadFailed(false);
      })
      .catch(() => { if (current) setLoadFailed(true); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [active, revision]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const result = songs.filter(song => {
      if (filter === 'visible' && (song.hidden || !song.file_path)) return false;
      if (filter === 'hidden' && !song.hidden) return false;
      if (filter === 'no-audio' && song.file_path) return false;
      return !needle || [song.title, song.artist, song.isrc, song.genre, song.producer, song.composer]
        .some(value => value?.toLowerCase().includes(needle));
    });
    if (sort === 'title') result.sort((a, b) => (a.title || '').localeCompare(b.title || ''));
    if (sort === 'plays') result.sort((a, b) => (b.play_count ?? 0) - (a.play_count ?? 0));
    return result;
  }, [songs, q, filter, sort]);

  const audioCount = songs.reduce((count, song) => count + (song.file_path ? 1 : 0), 0);

  const remove = async (id: string) => {
    if (!confirm('Delete this song? It will be removed from all releases.')) return;
    setChanging(previous => [...previous, id]);
    try {
      await deleteRow('songs', id);
      setSongs(previous => previous.filter(song => song.id !== id));
      invalidateMusicLibraryCache();
      toast.success('Song removed');
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Could not delete song'); }
    finally { setChanging(previous => previous.filter(entry => entry !== id)); }
  };

  const toggleHidden = async (song: SongRow) => {
    if (song.hidden && !confirm('Show this recording in the catalog? It may appear as a standalone song even if its release is not public.')) return;
    setChanging(previous => [...previous, song.id]);
    try {
      const updated = await updateRow<SongRow>('songs', song.id, { hidden: !song.hidden });
      setSongs(previous => previous.map(row => row.id === song.id ? { ...row, ...updated } : row));
      invalidateMusicLibraryCache();
      toast.success(song.hidden ? 'Song set to show in the catalog' : 'Song hidden from the catalog');
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Could not update visibility'); }
    finally { setChanging(previous => previous.filter(entry => entry !== song.id)); }
  };

  return (
    <div className="space-y-4">
      <div className="admin-glass rounded-2xl p-4 sm:p-5 flex flex-wrap items-center gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <div className="hidden rounded-xl bg-violet-400/15 p-2.5 text-violet-200 sm:block"><AudioLines className="h-5 w-5" /></div>
          <div>
            <h2 className="font-display text-lg font-semibold">Songs</h2>
            <p className="text-xs text-white/60">Edit recordings, check metadata, and manage which tracks are listed.</p>
            {!loading && !loadFailed && <p className="mt-1 text-xs text-violet-200">{audioCount} with audio · {songs.length - audioCount} without audio</p>}
          </div>
        </div>
        <Button onClick={() => setUploadOpen(true)} className="ml-auto admin-gradient-bg">
          <Upload className="h-4 w-4 mr-2" /> Upload music
        </Button>
      </div>

      <div className="admin-glass rounded-2xl p-3 flex flex-wrap items-center gap-2">
        <div className="flex-1 min-w-[min(100%,14rem)]">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-white/40" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search title, artist, or metadata…"
            aria-label="Search song catalog"
            className="pl-9 pr-20 bg-white/5 border-white/10 text-white placeholder:text-white/40 h-9"
          />
          <div className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] text-white/45">
            {!loading && !loadFailed && `${filtered.length} / ${songs.length}`}
          </div>
        </div>
        </div>
        <select aria-label="Filter song catalog" value={filter} onChange={event => setFilter(event.target.value as typeof filter)}
          className="h-9 rounded-md border border-white/10 bg-[#211b30] px-2 text-xs text-white">
          <option value="all">All songs</option><option value="visible">Set to show</option><option value="hidden">Hidden</option><option value="no-audio">Missing audio</option>
        </select>
        <select aria-label="Sort song catalog" value={sort} onChange={event => setSort(event.target.value)}
          className="h-9 rounded-md border border-white/10 bg-[#211b30] px-2 text-xs text-white">
          <option value="latest">Newest</option><option value="title">Title A–Z</option><option value="plays">Most plays</option>
        </select>
      </div>

      {loadFailed && (
        <div role="alert" className="admin-glass rounded-2xl p-5">Could not load songs. <Button variant="ghost" onClick={refresh}>Retry</Button></div>
      )}
      {loading ? (
        <div role="status" aria-label="Loading songs" className="admin-glass rounded-2xl p-12 flex justify-center">
          <Loader2 className="h-5 w-5 animate-spin text-white/50" />
        </div>
      ) : (!loadFailed || songs.length > 0) && (
        <div className="admin-glass rounded-2xl overflow-hidden">
          {filtered.length === 0 ? (
            <div className="p-8 text-center text-sm text-white/45">{songs.length ? 'No recordings match these filters.' : 'No recordings yet.'}</div>
          ) : (
            <ul className="divide-y divide-white/5">
              {filtered.map((s) => {
                const cover = coverUrl(s.thumbnail_path);
                return (
                  <li key={s.id} className="group flex items-center gap-3 px-3 md:px-4 py-2.5 hover:bg-white/[0.03]">
                    <SmartCover src={cover} fallback={defaultCover} className="h-11 w-11 rounded-lg overflow-hidden object-cover border border-white/5 shrink-0" iconClassName="h-4 w-4" />

                    <div className="min-w-0 flex-1">
                      <div className="text-sm text-white truncate">{s.title || 'Untitled'}</div>
                      <div className="text-[11px] text-white/55 truncate">{s.artist || 'No artist set'}</div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        {s.hidden && <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-white/70">Hidden</span>}
                        {!s.file_path && <span className="rounded bg-amber-400/10 px-1.5 py-0.5 text-[10px] text-amber-200">Missing audio</span>}
                        {s.explicit && <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-white/70">Explicit</span>}
                      </div>
                    </div>
                    <div className="hidden md:flex items-center gap-4 text-[11px] text-white/45">
                      <span>{s.play_count ?? 0} plays</span>
                      <span>{s.likes_count ?? 0} likes</span>
                      {s.bpm && <span>{s.bpm} BPM</span>}
                    </div>
                    <button
                      onClick={() => toggleHidden(s)}
                      title={s.hidden ? 'Show in catalog' : 'Hide from catalog'}
                      aria-label={`${s.hidden ? 'Show' : 'Hide'} ${s.title || 'song'}`}
                      disabled={!s.file_path || changing.includes(s.id)}
                      className="p-1.5 text-white/55 hover:text-white"
                    >
                      {s.hidden ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                    <button aria-label={`Edit ${s.title || 'song'}`} onClick={() => setEdit(s)} disabled={changing.includes(s.id)} className="p-1.5 text-white/55 hover:text-white">
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button aria-label={`Delete ${s.title || 'song'}`} onClick={() => remove(s.id)} disabled={changing.includes(s.id)} className="p-1.5 text-rose-300/70 hover:text-rose-200">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {edit && <SongEditor song={edit} onClose={() => setEdit(null)} onSaved={(u) => { setSongs((p) => p.map((s) => s.id === u.id ? { ...s, ...u } : s)); setEdit(null); invalidateMusicLibraryCache(); }} />}
      {uploadOpen && <BulkUploader onClose={() => setUploadOpen(false)} onDone={() => { setUploadOpen(false); invalidateMusicLibraryCache(); refresh(); }} />}
    </div>
  );
};

const SongEditor: React.FC<{ song: SongRow; onClose: () => void; onSaved: (u: SongRow) => void }> = ({ song, onClose, onSaved }) => {
  const { profile } = useArtistProfile();
  const defaultCover = profile?.default_cover_url || null;
  const [draft, setDraft] = useState<SongRow>(song);
  const [saving, setSaving] = useState(false);
  const [coverChange, setCoverChange] = useState<File | null | undefined>();
  const [localCover, setLocalCover] = useState<string>();
  useEffect(() => {
    if (!coverChange) { setLocalCover(undefined); return; }
    const url = URL.createObjectURL(coverChange);
    setLocalCover(url);
    return () => URL.revokeObjectURL(url);
  }, [coverChange]);

  const save = async () => {
    setSaving(true);
    try {
      let thumbnail = draft.thumbnail_path;
      if (coverChange === null) thumbnail = null;
      if (coverChange) {
        const ext = coverChange.name.toLowerCase().match(/\.([a-z0-9]{2,8})$/)?.[1] ?? 'jpg';
        thumbnail = await adminUploadFile('song-art', `songs/${song.id}-${crypto.randomUUID()}.${ext}`, coverChange);
      }
      const patch = {
        thumbnail_path: thumbnail,
        title: draft.title, artist: draft.artist, slug: draft.slug,
        bpm: draft.bpm, isrc: draft.isrc, explicit: draft.explicit,
        composer: draft.composer, producer: draft.producer, lyrics: draft.lyrics,
        genre: draft.genre, dsp_link: draft.dsp_link,
      };
      const u = await updateRow<SongRow>('songs', song.id, patch);
      onSaved(u);
      toast.success('Saved');
    } catch (e: any) { toast.error(e.message); }
    finally { setSaving(false); }
  };

  const field = (k: keyof SongRow, v: any) => setDraft((d) => ({ ...d, [k]: v }));

  const currentCover = coverChange === null ? null : localCover || coverUrl(draft.thumbnail_path);
  const currentAudio = audioUrl(draft.file_path);
  const hasCustomCover = coverChange === undefined ? !!draft.thumbnail_path : !!coverChange;

  return (
    <Dialog open onOpenChange={(o) => { if (!o && !saving) onClose(); }}>
      <DialogContent className="max-w-2xl max-h-[90dvh] overflow-y-auto bg-black/85 border-white/10 text-white">
        <DialogHeader>
          <DialogTitle>Edit song</DialogTitle>
          <DialogDescription className="text-white/55">Artwork and metadata changes save together.</DialogDescription>
        </DialogHeader>
        <div className="flex items-center gap-4">
          <SmartCover src={currentCover} fallback={defaultCover} className="h-20 w-20 rounded-lg overflow-hidden object-cover border border-white/10 shrink-0" iconClassName="h-6 w-6" />

          <div className="flex flex-col gap-1.5">
            <div className="text-xs text-white/60">Cover Art</div>
            <div className="flex items-center gap-2">
              <label className="cursor-pointer rounded-md bg-white/5 px-3 py-1.5 text-xs text-white hover:bg-white/10 focus-within:ring-2 focus-within:ring-violet-300">
                {hasCustomCover ? 'Replace' : 'Upload'}
                <input type="file" accept="image/*" className="sr-only" aria-label="Song artwork" disabled={saving}
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file?.type.startsWith('image/')) setCoverChange(file);
                    else if (file) toast.error('Choose an image file.');
                    event.currentTarget.value = '';
                  }} />
              </label>
              {hasCustomCover && (
                <Button variant="ghost" size="sm" disabled={saving} onClick={() => setCoverChange(null)}
                  className="text-rose-300/80 hover:text-rose-200 h-8 px-2 text-xs">Remove</Button>
              )}
            </div>
            <p className="text-[10px] text-white/40">Leave empty to fall back to release / default cover.</p>
          </div>
        </div>

        {currentAudio ? <audio src={currentAudio} aria-label="Preview saved track" controls preload="none" className="w-full [color-scheme:dark]" />
          : <p className="text-xs text-amber-200">No audio is attached to this record.</p>}
        <fieldset disabled={saving} className="grid grid-cols-2 gap-3 text-sm">
          <Lbl label="Title"><Input value={draft.title || ''} onChange={(e) => field('title', e.target.value)} /></Lbl>
          <Lbl label="Primary Artist"><Input value={draft.artist || ''} onChange={(e) => field('artist', e.target.value)} /></Lbl>
          <Lbl label="Slug"><Input value={draft.slug || ''} onChange={(e) => field('slug', e.target.value)} /></Lbl>
          <Lbl label="Genre"><Input value={draft.genre || ''} onChange={(e) => field('genre', e.target.value)} /></Lbl>
          <Lbl label="BPM"><Input type="number" value={draft.bpm ?? ''} onChange={(e) => field('bpm', e.target.value ? Number(e.target.value) : null)} /></Lbl>
          <Lbl label="ISRC"><Input value={draft.isrc || ''} onChange={(e) => field('isrc', e.target.value)} /></Lbl>
          <Lbl label="Composer"><Input value={draft.composer || ''} onChange={(e) => field('composer', e.target.value)} /></Lbl>
          <Lbl label="Producer"><Input value={draft.producer || ''} onChange={(e) => field('producer', e.target.value)} /></Lbl>
          <Lbl label="DSP Link"><Input value={draft.dsp_link || ''} onChange={(e) => field('dsp_link', e.target.value)} /></Lbl>
          <div className="flex items-center justify-between bg-white/5 rounded-lg px-3 h-9 mt-5">
            <span className="text-xs text-white/70">Explicit</span>
            <Switch aria-label="Explicit song" checked={!!draft.explicit} onCheckedChange={(v) => field('explicit', v)} />
          </div>
          <div className="col-span-2">
            <Lbl label="Lyrics">
              <Textarea value={draft.lyrics || ''} onChange={(e) => field('lyrics', e.target.value)} rows={6} className="bg-white/5 border-white/10" />
            </Lbl>
          </div>
        </fieldset>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button onClick={save} disabled={saving} className="admin-gradient-bg">{saving ? 'Saving…' : 'Save'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

const Lbl: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <label className="space-y-1 block">
    <span className="text-[11px] uppercase tracking-wider text-white/45">{label}</span>
    <div className="[&_input]:bg-white/5 [&_input]:border-white/10 [&_input]:text-white">{children}</div>
  </label>
);

export default Songs;
