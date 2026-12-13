import React, { useEffect, useId, useRef, useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ArrowDown, ArrowUp, Disc3, FileAudio, Image as ImageIcon, Loader2, Plus, Trash2, Upload } from 'lucide-react';
import { toast } from 'sonner';
import {
  insertRow, updateRow, upsertReleaseTracks, setSongGenres, listTable,
  slugify, RELEASE_TYPES, ReleaseType, ReleaseVisibility, ReleaseStatus, Release, Genre,
} from '../lib/musicApi';
import { adminUploadFile } from '../lib/api';
import { invalidateMusicLibraryCache } from '@/hooks/useMusicLibrary';

interface Props {
  onClose: () => void;
  onDone: () => void;
}

interface TrackDraft {
  uid: string;
  file: File;
  title: string;
  artist: string;
  featured: string;
  explicit: boolean;
  bpm: string;
  isrc: string;
  lyrics: string;
  composer: string;
  producer: string;
}

const newDraft = (file: File): TrackDraft => ({
  uid: crypto.randomUUID(),
  file,
  title: file.name.replace(/\.[^/.]+$/, '').replace(/^\d+[\s._-]*/, '') || file.name,
  artist: '', featured: '', explicit: false, bpm: '', isrc: '', lyrics: '', composer: '', producer: '',
});

const AUDIO_ACCEPT = 'audio/*,.mp3,.wav,.flac,.m4a,.aac,.ogg';
const AUDIO_EXTENSION = /\.(mp3|wav|flac|m4a|aac|ogg)$/i;
const validAudio = (file: File) => file.size > 0 && (file.type.startsWith('audio/') || AUDIO_EXTENSION.test(file.name));
const identity = (file: File) => JSON.stringify([file.name, file.size, file.lastModified]);

function useLocalUrl(file?: File | null) {
  const [src, setSrc] = useState<string>();
  useEffect(() => {
    if (!file) { setSrc(undefined); return; }
    const next = URL.createObjectURL(file);
    setSrc(next);
    return () => URL.revokeObjectURL(next);
  }, [file]);
  return src;
}

const detectDuration = (file: File): Promise<number> => new Promise((resolve) => {
  const url = URL.createObjectURL(file);
  const audio = new Audio();
  const complete = (duration: number) => {
    window.clearTimeout(timeout);
    audio.onloadedmetadata = null;
    audio.onerror = null;
    audio.removeAttribute('src');
    audio.load();
    URL.revokeObjectURL(url);
    resolve(Number.isFinite(duration) && duration > 0 ? Math.round(duration) : 0);
  };
  const timeout = window.setTimeout(() => complete(0), 5000);
  audio.preload = 'metadata';
  audio.onloadedmetadata = () => complete(audio.duration);
  audio.onerror = () => complete(0);
  audio.src = url;
});

const BulkUploader: React.FC<Props> = ({ onClose, onDone }) => {
  const [files, setFiles] = useState<TrackDraft[]>([]);
  const [selectedTrack, setSelectedTrack] = useState<string>();
  const [genres, setGenres] = useState<Genre[]>([]);
  const [genresFailed, setGenresFailed] = useState(false);
  const [selectedGenres, setSelectedGenres] = useState<string[]>([]);
  const fileInput = useRef<HTMLInputElement>(null);
  const [panel, setPanel] = useState('info');
  const [dragActive, setDragActive] = useState(false);
  const [releaseTitle, setReleaseTitle] = useState('');
  const [primaryArtist, setPrimaryArtist] = useState('');
  const [releaseType, setReleaseType] = useState<ReleaseType>('single');
  const [releaseDate, setReleaseDate] = useState('');
  const [description, setDescription] = useState('');
  const [label, setLabel] = useState('');
  const [copyright, setCopyright] = useState('');
  const [upc, setUpc] = useState('');
  const [visibility, setVisibility] = useState<ReleaseVisibility>('public');
  const [status, setStatus] = useState<ReleaseStatus>('published');
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const coverPreview = useLocalUrl(coverFile);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const [progress, setProgress] = useState<{ step: string; pct: number } | null>(null);
  const submitting = useRef(false);
  const releaseName = RELEASE_TYPES.find(item => item.value === releaseType)?.label ?? 'release';
  const immediatelyVisible = visibility === 'public' && status === 'published';

  useEffect(() => {
    let current = true;
    listTable<Genre>('genres').then(value => { if (current) setGenres(value); })
      .catch(() => { if (current) setGenresFailed(true); });
    return () => { current = false; };
  }, []);

  const selected = files.find(item => item.uid === selectedTrack) ?? files[0];
  const audioPreview = useLocalUrl(selected?.file);

  const addFiles = (incoming: FileList | File[]) => {
    if (busy || failure) return;
    const known = new Set(files.map(draft => identity(draft.file)));
    let skipped = 0;
    const newFiles = Array.from(incoming).filter(file => {
      const key = identity(file);
      if (!validAudio(file) || known.has(key)) { skipped++; return false; }
      known.add(key);
      return true;
    }).map(newDraft);
    if (skipped) toast.info(`${skipped} duplicate, empty, or unsupported ${skipped === 1 ? 'file skipped' : 'files skipped'}.`);
    if (!newFiles.length) return;
    const total = files.length + newFiles.length;
    if (total === 1 && !releaseTitle.trim()) setReleaseTitle(newFiles[0].title);
    if (total > 1 && releaseType === 'single') setReleaseType(total <= 6 ? 'ep' : 'album');
    if (!selectedTrack) setSelectedTrack(newFiles[0].uid);
    setFiles([...files, ...newFiles]);
  };

  const removeFile = (uid: string) => {
    const remaining = files.filter(draft => draft.uid !== uid);
    setFiles(remaining);
    if (selectedTrack === uid) setSelectedTrack(remaining[0]?.uid);
    if (!remaining.length) setPanel('info');
  };

  const patchTrack = (uid: string, patch: Partial<TrackDraft>) =>
    setFiles(previous => previous.map(file => file.uid === uid ? { ...file, ...patch } : file));

  const moveTrack = (index: number, delta: number) => setFiles(previous => {
    const next = index + delta;
    if (next < 0 || next >= previous.length) return previous;
    const reordered = [...previous];
    [reordered[index], reordered[next]] = [reordered[next], reordered[index]];
    return reordered;
  });

  const close = () => {
    if (busy) return;
    if (files.length && !failure && !window.confirm('Discard the selected files and unsaved details?')) return;
    // Refresh the catalog after partial server writes so they are visible to admins.
    if (failure) onDone(); else onClose();
  };

  const submit = async () => {
    if (submitting.current || !files.length || failure) return;
    if (!releaseTitle.trim() || !primaryArtist.trim()) {
      setPanel('info');
      return toast.error('Enter a release title and primary artist.');
    }
    if (files.some(file => !file.title.trim())) {
      setPanel('tracks');
      return toast.error('Every track needs a title.');
    }
    if (releaseType === 'single' && files.length > 1) {
      setPanel('info');
      return toast.error('Choose a different release type for more than one track.');
    }
    if (files.some(file => !!file.bpm && (!Number.isFinite(Number(file.bpm)) || Number(file.bpm) <= 0))) {
      setPanel('tracks');
      return toast.error('Enter a positive BPM or leave it blank.');
    }
    if (releaseDate && !Number.isFinite(Date.parse(releaseDate))) {
      setPanel('publishing');
      return toast.error('Enter a valid release date.');
    }
    if (!immediatelyVisible && !window.confirm('This only changes catalog listing. Uploaded audio can still be accessible by direct link. Continue?')) return;

    submitting.current = true;
    setBusy(true);
    let writeStarted = false;
    let releaseCreated = false;
    let songsCreated = 0;
    try {
      setProgress({ step: 'Preparing files…', pct: 3 });
      const isoDate = releaseDate ? new Date(releaseDate).toISOString() : null;
      let coverPath: string | null = null;
      if (coverFile) {
        setProgress({ step: 'Uploading artwork…', pct: 6 });
        const ext = coverFile.name.toLowerCase().match(/\.([a-z0-9]{2,8})$/)?.[1] ?? 'jpg';
        coverPath = await adminUploadFile('song-art', `covers/${crypto.randomUUID()}.${ext}`, coverFile);
      }

      // Stage media before making catalog entries: failed uploads cannot expose an incomplete release.
      const prepared: { draft: TrackDraft; duration: number; url: string }[] = [];
      for (const [index, track] of files.entries()) {
        setProgress({ step: `Uploading track ${index + 1} of ${files.length}: ${track.title}`, pct: 10 + Math.round(index / files.length * 60) });
        const durationPromise = detectDuration(track.file);
        const ext = track.file.name.toLowerCase().match(/\.([a-z0-9]{2,8})$/)?.[1] ?? 'mp3';
        const url = await adminUploadFile('song-audio', `tracks/${crypto.randomUUID()}.${ext}`, track.file);
        prepared.push({ draft: track, duration: await durationPromise, url });
      }

      setProgress({ step: 'Creating the release and catalog records…', pct: 72 });
      writeStarted = true;
      const targetStatus = status;
      const targetVisibility = visibility;
      // Start the release unlisted from the public catalog until its tracks have been linked.
      const release = await insertRow<Release>('releases', {
        title: releaseTitle.trim(), primary_artist: primaryArtist.trim(), type: releaseType,
        slug: `${slugify(releaseTitle) || 'release'}-${crypto.randomUUID().slice(0, 8)}`,
        cover_path: coverPath, description: description.trim() || null, release_date: isoDate,
        label: label.trim() || null, upc: upc.trim() || null, copyright: copyright.trim() || null,
        status: 'draft', visibility: 'private',
      });
      releaseCreated = true;

      let genreWarning = false;
      const trackRows = [];
      for (const [index, { draft, duration, url }] of prepared.entries()) {
        const artist = [draft.artist.trim() || primaryArtist.trim(), draft.featured.trim() && `feat. ${draft.featured.trim()}`].filter(Boolean).join(' ');
        const song = await insertRow<{ id: string }>('songs', {
          title: draft.title.trim(), artist, file_path: url, duration,
          bpm: draft.bpm ? Number(draft.bpm) : null, isrc: draft.isrc.trim() || null, explicit: draft.explicit,
          lyrics: draft.lyrics.trim() || null, producer: draft.producer.trim() || null, composer: draft.composer.trim() || null,
          release_date: isoDate, hidden: true, visibility: targetVisibility === 'private' ? 'private' : 'public',
          status: targetStatus === 'published' ? 'published' : 'draft', is_collaboration: !!draft.featured.trim(),
        });
        songsCreated++;
        trackRows.push({ release_id: release.id, song_id: song.id, track_number: index + 1, disc_number: 1, hidden: false });
        if (selectedGenres.length) {
          try { await setSongGenres(song.id, selectedGenres); } catch { genreWarning = true; }
        }
      }

      setProgress({ step: 'Linking tracks and applying visibility…', pct: 93 });
      await upsertReleaseTracks(trackRows);
      if (immediatelyVisible) {
        for (const track of trackRows) await updateRow('songs', track.song_id, { hidden: false });
      }
      await updateRow('releases', release.id, { status: targetStatus, visibility: targetVisibility });

      invalidateMusicLibraryCache();
      if (genreWarning) toast.warning('Release saved, but some genre tags could not be applied. Check them in Admin.');
      toast.success(immediatelyVisible ? `Published “${release.title}”` : `Saved “${release.title}” without listing its tracks`);
      onDone();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Upload failed.';
      if (writeStarted) {
        setFailure(`${message} ${releaseCreated ? `The release was created and ${songsCreated} of ${files.length} song records were confirmed.` : 'The catalog request may have completed.'} Review Songs and Releases before starting another upload to avoid duplicates.`);
        invalidateMusicLibraryCache();
      } else {
        toast.error(`${message} No catalog records were submitted. You can try again.`);
      }
    } finally {
      submitting.current = false;
      setBusy(false);
      setProgress(null);
    }
  };

  return (
    <Dialog open onOpenChange={open => { if (!open) close(); }}>
      <DialogContent className="flex max-h-[92dvh] max-w-5xl flex-col gap-0 overflow-hidden border-white/10 bg-[#14111e] p-0 text-white">
        <DialogHeader className="px-4 py-4 pr-10 sm:px-6">
          <DialogTitle className="flex items-center gap-2 text-xl">
            <Upload className="h-5 w-5 text-violet-300" /> Upload music
          </DialogTitle>
          <DialogDescription className="text-white/60">
            Add your audio first. Review the artwork, credits, and release options before saving.
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 overflow-y-auto border-y border-white/10 px-4 py-4 sm:px-6">
          <input ref={fileInput} type="file" multiple accept={AUDIO_ACCEPT} hidden
            onChange={event => {
              if (event.target.files) addFiles(event.target.files);
              event.currentTarget.value = '';
            }} aria-label="Audio files" />
          {!files.length ? (
            <div className={`rounded-2xl border-2 border-dashed px-5 py-14 text-center transition ${dragActive ? 'border-violet-300 bg-violet-400/15' : 'border-violet-300/30 bg-white/[0.025]'}`}
              onDragOver={event => { event.preventDefault(); setDragActive(true); }}
              onDragLeave={() => setDragActive(false)}
              onDrop={event => { event.preventDefault(); setDragActive(false); addFiles(event.dataTransfer.files); }}>
              <FileAudio className="mx-auto mb-4 h-10 w-10 text-violet-300" />
              <h3 className="text-xl font-semibold">Drop your audio files here</h3>
              <p className="mx-auto mb-6 mt-2 max-w-md text-sm text-white/60">Pick one track for a single or several to build a release. You can change the order and edit every track before saving.</p>
              <Button className="admin-gradient-bg" onClick={() => fileInput.current?.click()}>Choose audio files</Button>
              <p className="mt-4 text-xs text-white/45">MP3, WAV, FLAC, M4A, AAC, OGG</p>
            </div>
          ) : (
            <fieldset disabled={busy || !!failure} className="min-w-0 space-y-4 disabled:opacity-75">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-violet-300/15 bg-violet-400/10 p-3">
                <div className="flex items-center gap-2 text-sm"><Disc3 className="h-4 w-4 text-violet-300" /> {files.length} audio {files.length === 1 ? 'file' : 'files'} selected</div>
                <Button type="button" size="sm" variant="ghost" onClick={() => fileInput.current?.click()} className="text-violet-200">
                  <Plus className="mr-1 h-4 w-4" /> Add audio
                </Button>
              </div>
              <Tabs value={panel} onValueChange={setPanel}>
                <TabsList aria-label="Upload details" className="mb-3 h-auto max-w-full flex-wrap justify-start gap-1 rounded-xl border border-white/10 !bg-[#211b30] p-1">
                  <TabsTrigger className="data-[state=active]:!bg-violet-400/25 data-[state=active]:text-white" value="info">Basic info</TabsTrigger>
                  <TabsTrigger className="data-[state=active]:!bg-violet-400/25 data-[state=active]:text-white" value="tracks">Tracks &amp; credits</TabsTrigger>
                  <TabsTrigger className="data-[state=active]:!bg-violet-400/25 data-[state=active]:text-white" value="publishing">Publishing</TabsTrigger>
                </TabsList>
                <TabsContent value="info">
                  <div className="grid gap-4 sm:grid-cols-[140px_minmax(0,1fr)]">
                    <div className="space-y-2">
                      <label className="relative flex aspect-square w-32 cursor-pointer items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-white/5 focus-within:ring-2 focus-within:ring-violet-300 sm:w-full">
                        {coverPreview ? <img src={coverPreview} alt="Release artwork preview" className="h-full w-full object-cover" />
                          : <span className="flex flex-col items-center gap-2 text-xs text-white/60"><ImageIcon className="h-7 w-7 text-violet-300" /> Add artwork</span>}
                        <input type="file" aria-label="Release artwork" accept="image/*" className="sr-only" onChange={event => {
                          const next = event.target.files?.[0];
                          if (next && !next.type.startsWith('image/')) toast.error('Choose an image file.');
                          else if (next) setCoverFile(next);
                          event.currentTarget.value = '';
                        }} />
                      </label>
                      {coverFile && <Button type="button" variant="ghost" size="sm" onClick={() => setCoverFile(null)}>Remove artwork</Button>}
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field label="Release title"><Input value={releaseTitle} onChange={event => setReleaseTitle(event.target.value)} required /></Field>
                      <Field label="Primary artist"><Input value={primaryArtist} onChange={event => setPrimaryArtist(event.target.value)} required /></Field>
                      <Field label="Release type">
                        <select value={releaseType} onChange={event => setReleaseType(event.target.value as ReleaseType)} className={selectClass}>
                          {RELEASE_TYPES.filter(item => files.length === 1 || item.value !== 'single').map(item => <option key={item.value} value={item.value}>{item.label}</option>)}
                        </select>
                      </Field>
                      <Field label="Release date"><Input type="date" value={releaseDate} onChange={event => setReleaseDate(event.target.value)} /></Field>
                      <div className="sm:col-span-2"><Field label="Description"><Textarea rows={3} value={description} onChange={event => setDescription(event.target.value)} /></Field></div>
                      <div className="space-y-1.5 sm:col-span-2">
                        <div className="text-sm font-medium text-white/80">Genres <span className="text-xs font-normal text-white/45">· applies to every track</span></div>
                        <div className="flex flex-wrap gap-1.5">
                          {genres.map(genre => {
                            const selectedGenre = selectedGenres.includes(genre.id);
                            return <button key={genre.id} type="button" aria-pressed={selectedGenre}
                              className={`rounded-full border px-2.5 py-1 text-xs ${selectedGenre ? 'border-violet-300 bg-violet-400/20' : 'border-white/15 text-white/65'}`}
                              onClick={() => setSelectedGenres(previous => selectedGenre ? previous.filter(id => id !== genre.id) : [...previous, genre.id])}>{genre.name}</button>;
                          })}
                          {!genres.length && <p className="text-xs text-white/55">{genresFailed ? 'Genres could not be loaded.' : 'No available genres. Add them in Genres admin.'}</p>}
                        </div>
                      </div>
                    </div>
                  </div>
                </TabsContent>
                <TabsContent value="tracks">
                  <div className="grid gap-4 lg:grid-cols-[minmax(240px,0.8fr)_minmax(0,1.2fr)]">
                    <ol className="max-h-[45vh] space-y-1 overflow-y-auto" aria-label="Track order">
                      {files.map((draft, index) => (
                        <li key={draft.uid} className={`flex items-center gap-1 rounded-lg border p-1 ${draft.uid === selected?.uid ? 'border-violet-300/40 bg-violet-400/15' : 'border-white/10 bg-white/5'}`}>
                          <button type="button" onClick={() => setSelectedTrack(draft.uid)} aria-pressed={draft.uid === selected?.uid} className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-2 py-1.5 text-left">
                            <span className="text-xs tabular-nums text-white/55">{index + 1}</span>
                            <span className="min-w-0">
                              <span className="block truncate text-sm">{draft.title || 'Untitled'}</span>
                              <span className="block truncate text-xs text-white/50">{draft.file.name}</span>
                            </span>
                          </button>
                          <IconButton label={`Move track ${index + 1} up`} disabled={index === 0} onClick={() => moveTrack(index, -1)}><ArrowUp className="h-4 w-4" /></IconButton>
                          <IconButton label={`Move track ${index + 1} down`} disabled={index >= files.length - 1} onClick={() => moveTrack(index, 1)}><ArrowDown className="h-4 w-4" /></IconButton>
                          <IconButton label={`Remove track ${index + 1}`} onClick={() => removeFile(draft.uid)}><Trash2 className="h-4 w-4 text-rose-300" /></IconButton>
                        </li>
                      ))}
                    </ol>
                    {selected && <div className="min-w-0 space-y-3 rounded-xl border border-white/10 bg-white/[0.025] p-3" key={selected.uid}>
                      <div className="text-sm font-medium">Edit selected track</div>
                      {audioPreview && <audio src={audioPreview} controls preload="metadata" aria-label="Preview selected track" className="w-full [color-scheme:dark]" />}
                      <div className="grid gap-3 sm:grid-cols-2">
                        <Field label="Track title"><Input required value={selected.title} onChange={event => patchTrack(selected.uid, { title: event.target.value })} /></Field>
                        <Field label="Track artist"><Input placeholder={primaryArtist || 'Use primary artist'} value={selected.artist} onChange={event => patchTrack(selected.uid, { artist: event.target.value })} /></Field>
                        <Field label="Featured artists"><Input value={selected.featured} onChange={event => patchTrack(selected.uid, { featured: event.target.value })} /></Field>
                        <label className="flex items-center justify-between gap-2 self-end rounded-md border border-white/10 bg-white/5 px-3 py-2.5 text-sm">
                          Explicit <Switch aria-label="Explicit track" checked={selected.explicit} onCheckedChange={value => patchTrack(selected.uid, { explicit: value })} />
                        </label>
                      </div>
                      <details className="rounded-lg border border-white/10 p-2.5">
                        <summary className="cursor-pointer text-sm font-medium text-white/75">Advanced track metadata</summary>
                        <div className="mt-3 grid gap-3 sm:grid-cols-2">
                          <Field label="ISRC"><Input value={selected.isrc} onChange={event => patchTrack(selected.uid, { isrc: event.target.value })} /></Field>
                          <Field label="BPM"><Input type="number" min="1" value={selected.bpm} onChange={event => patchTrack(selected.uid, { bpm: event.target.value })} /></Field>
                          <Field label="Composer"><Input value={selected.composer} onChange={event => patchTrack(selected.uid, { composer: event.target.value })} /></Field>
                          <Field label="Producer"><Input value={selected.producer} onChange={event => patchTrack(selected.uid, { producer: event.target.value })} /></Field>
                          <div className="sm:col-span-2"><Field label="Lyrics"><Textarea rows={4} value={selected.lyrics} onChange={event => patchTrack(selected.uid, { lyrics: event.target.value })} /></Field></div>
                        </div>
                      </details>
                    </div>}
                  </div>
                </TabsContent>
                <TabsContent value="publishing" className="space-y-4">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="Catalog visibility">
                      <select value={visibility} onChange={event => setVisibility(event.target.value as ReleaseVisibility)} className={selectClass}>
                        <option value="public">Public</option><option value="unlisted">Unlisted</option><option value="private">Private setting</option>
                      </select>
                    </Field>
                    <Field label="Release status">
                      <select value={status} onChange={event => setStatus(event.target.value as ReleaseStatus)} className={selectClass}>
                        <option value="published">Published</option><option value="draft">Draft</option><option value="scheduled">Scheduled (manual)</option><option value="archived">Archived</option>
                      </select>
                    </Field>
                  </div>
                  <aside className="rounded-xl border border-amber-300/20 bg-amber-400/5 p-3 text-xs leading-relaxed text-amber-100/85">
                    These settings control catalog listing, not access to uploaded files. Don’t upload embargoed audio here. A release date does not auto-publish. For unpublished or nonpublic uploads, tracks start hidden; show them in Songs when you’re ready to make them available.
                  </aside>
                  <details className="rounded-xl border border-white/10 p-3">
                    <summary className="cursor-pointer text-sm font-medium">Release identifiers and credits</summary>
                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                      <Field label="Record label"><Input value={label} onChange={event => setLabel(event.target.value)} /></Field>
                      <Field label="UPC"><Input value={upc} onChange={event => setUpc(event.target.value)} /></Field>
                      <Field label="Copyright"><Input value={copyright} onChange={event => setCopyright(event.target.value)} /></Field>
                    </div>
                  </details>
                </TabsContent>
              </Tabs>
            </fieldset>
          )}
          {failure && <p role="alert" className="mt-4 rounded-xl border border-rose-400/30 bg-rose-400/10 p-3 text-sm text-rose-100">{failure}</p>}
        </div>

        <footer className="space-y-2 px-4 py-3 sm:px-6">
          {progress && <div role="status" className="space-y-1 text-xs text-white/70">
            <div>{progress.step}</div>
            <progress className="h-2 w-full accent-violet-400" value={progress.pct} max={100} aria-label="Upload progress" />
          </div>}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-white/55">{files.length > 0 && !failure && (immediatelyVisible ? 'Public · publishes to your music site' : 'Not listed · audio URLs are not protected')}</p>
            <div className="ml-auto flex gap-2">
              <Button variant="ghost" disabled={busy} onClick={close}>{failure ? 'Back to catalog' : 'Cancel'}</Button>
              {!failure && files.length > 0 && <Button className="admin-gradient-bg" disabled={busy} onClick={submit}>
                {busy && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}
                {immediatelyVisible ? `Publish ${releaseName}` : 'Save release'}
              </Button>}
            </div>
          </div>
        </footer>
      </DialogContent>
    </Dialog>
  );
};

const selectClass = 'block h-10 w-full rounded-md border border-white/10 bg-[#211b30] px-2 text-sm text-white';

const Field: React.FC<{ label: string; children: React.ReactElement<{ id?: string }> }> = ({ label, children }) => {
  const id = useId();
  return <div className="space-y-1 [&_input]:border-white/10 [&_input]:bg-white/5 [&_textarea]:border-white/10 [&_textarea]:bg-white/5">
    <label htmlFor={id} className="block text-sm font-medium text-white/75">{label}</label>
    {React.cloneElement(children, { id })}
  </div>;
};

const IconButton: React.FC<{ label: string; onClick: () => void; disabled?: boolean; children: React.ReactNode }> = ({ label, onClick, disabled, children }) => (
  <button type="button" className="rounded p-1.5 text-white/65 hover:bg-white/10 hover:text-white disabled:opacity-30"
    aria-label={label} title={label} disabled={disabled} onClick={onClick}>{children}</button>
);

export default BulkUploader;
