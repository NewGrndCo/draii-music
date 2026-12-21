import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle, Clapperboard, Download, Loader2, Pause, Play, Repeat, Search, Share2, X, Film, Music2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Slider } from '@/components/ui/slider';
import SmartCover from '@/components/shared/SmartCover';
import { useArtistProfile } from '@/hooks/useArtistProfile';
import { coverUrl, listTable } from '../lib/musicApi';
import { createAnalyzer, computePeaks, type Analyzer } from '../visualizer/analysis';
import {
  applyPreset, clampClip, CLIP_PRESETS, formatDuration, formatTime, parseTime, safeFileName, type Clip, type ClipPreset,
} from '../visualizer/clip';
import { coverCandidates, extractPalette, FALLBACK_PALETTE, loadCover, loadSongAudio, makeBlurredCover } from '../visualizer/media';
import { ASPECTS, createScene, FONT_LOADS, THEMES, type AspectId, type SceneAssets, type SceneState, type ThemeId } from '../visualizer/themes';
import { planExport, runExport, type ExportResult, type PlanResult } from '../visualizer/exporter';

interface SongRow {
  id: string;
  title: string | null;
  artist: string | null;
  duration: number | null;
  file_path: string | null;
  thumbnail_path: string | null;
  hidden: boolean;
  created_at?: string;
}

interface Media {
  songId: string;
  buffer: AudioBuffer;
  assets: SceneAssets;
}

type LoadState = { status: 'idle' } | { status: 'loading'; progress: number | null } | { status: 'ready' } | { status: 'error'; message: string };

const DEFAULT_ARTIST = 'Draii Rynell';
const PREVIEW_SCALE = 0.5;

const THEME_SWATCH: Record<ThemeId, string> = {
  chroma: 'radial-gradient(circle at 62% 40%, #f2f4f6 0 6%, #9aa0a7 7% 22%, #e4e7ea 23% 30%, #7e848b 31% 46%, transparent 47%), linear-gradient(160deg, #1a1b1f, #08090b)',
  frequency: 'linear-gradient(0deg, transparent 47%, rgba(25,227,255,.9) 48% 52%, transparent 53%), repeating-linear-gradient(90deg, rgba(25,227,255,.75) 0 3px, transparent 3px 7px), #03060a',
  artifact: 'linear-gradient(135deg, #3b2a5c, #b0546b 55%, #f1b37a)',
};

const pillBase = 'rounded-lg border px-3 py-2 text-xs transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-purple-300 disabled:opacity-40';
const pill = (active: boolean) => `${pillBase} ${active ? 'border-white/25 admin-gradient-soft-bg text-white' : 'border-white/10 bg-white/5 text-white/70 hover:bg-white/10'}`;

const TimeField: React.FC<{ label: string; value: number; onCommit: (v: number) => void; disabled?: boolean }> = ({ label, value, onCommit, disabled }) => {
  const show = (v: number) => formatTime(v) + (v % 1 >= 0.05 ? `.${Math.floor((v % 1) * 10)}` : '');
  const [draft, setDraft] = useState(show(value));
  const [invalid, setInvalid] = useState(false);
  const latest = useRef(value); latest.current = value;
  useEffect(() => { setDraft(show(value)); setInvalid(false); }, [value]);
  const commit = () => {
    const parsed = parseTime(draft);
    if (parsed === null) { setInvalid(true); return; }
    onCommit(parsed);
    // Re-sync even when clamping leaves the value unchanged (e.g. typing past the end).
    setTimeout(() => setDraft(show(latest.current)), 0);
  };
  return (
    <label className="block min-w-0 flex-1 text-[11px] text-white/55">
      {label}
      <Input
        value={draft}
        disabled={disabled}
        inputMode="decimal"
        aria-invalid={invalid}
        onChange={(e) => { setDraft(e.target.value); setInvalid(false); }}
        onBlur={commit}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commit(); } }}
        className={`mt-1 h-9 border-white/10 bg-white/5 font-mono text-sm text-white ${invalid ? 'border-rose-400/70' : ''}`}
      />
    </label>
  );
};

const VisualizerStudio: React.FC = () => {
  const { profile } = useArtistProfile();
  const defaultCover = profile?.default_cover_url || null;

  // ---------------------------------------------------------------- catalog
  const [songs, setSongs] = useState<SongRow[]>([]);
  const [releaseCovers, setReleaseCovers] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<'all' | 'visible' | 'hidden'>('all');

  useEffect(() => {
    let current = true;
    setLoading(true);
    listTable<SongRow>('songs')
      .then((rows) => { if (current) { setSongs(rows); setLoadFailed(false); } })
      .catch(() => { if (current) setLoadFailed(true); })
      .finally(() => { if (current) setLoading(false); });
    // Release artwork is a fallback for songs without their own cover; optional.
    Promise.all([
      listTable<{ id: string; cover_path: string | null }>('releases'),
      listTable<{ release_id: string; song_id: string; track_number: number }>('release_tracks'),
    ]).then(([releases, tracks]) => {
      if (!current) return;
      const byRelease = new Map(releases.map((r) => [r.id, r.cover_path]));
      const map: Record<string, string> = {};
      for (const t of [...tracks].sort((a, b) => a.track_number - b.track_number)) {
        const cover = byRelease.get(t.release_id);
        if (cover && !map[t.song_id]) map[t.song_id] = cover;
      }
      setReleaseCovers(map);
    }).catch(() => undefined);
    return () => { current = false; };
  }, [revision]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return songs.filter((song) => {
      if (filter === 'visible' && song.hidden) return false;
      if (filter === 'hidden' && !song.hidden) return false;
      return !needle || [song.title, song.artist].some((v) => v?.toLowerCase().includes(needle));
    }).sort((a, b) => Number(!a.file_path) - Number(!b.file_path));
  }, [songs, q, filter]);

  // ---------------------------------------------------------------- options
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = songs.find((s) => s.id === selectedId) || null;
  const [theme, setTheme] = useState<ThemeId>('chroma');
  const [aspect, setAspect] = useState<AspectId>('9:16');
  const [branding, setBranding] = useState(true);
  const [guides, setGuides] = useState(true);
  const [loop, setLoop] = useState(true);
  const [reduced, setReduced] = useState(false);
  const [clip, setClipState] = useState<Clip>({ start: 0, end: 0 });

  // ---------------------------------------------------------------- media
  const audioCtxRef = useRef<AudioContext | null>(null);
  const gainRef = useRef<GainNode | null>(null);
  const mediaRef = useRef<Media | null>(null);
  const [media, setMedia] = useState<Media | null>(null);
  const [load, setLoad] = useState<LoadState>({ status: 'idle' });
  const loadAbort = useRef<AbortController | null>(null);
  const exportAbort = useRef<AbortController | null>(null);

  const ensureAudioContext = () => {
    if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
      const ctx = new AudioContext();
      const gain = ctx.createGain();
      gain.connect(ctx.destination);
      audioCtxRef.current = ctx;
      gainRef.current = gain;
    }
    return audioCtxRef.current;
  };

  const duration = media?.buffer.duration ?? 0;
  const setClip = useCallback((start: number, end: number) => setClipState(clampClip(start, end, mediaRef.current?.buffer.duration ?? 0)), []);

  // ---------------------------------------------------------------- preview playback
  const playback = useRef<{ source: AudioBufferSourceNode | null; startedAt: number; from: number; offset: number }>({ source: null, startedAt: 0, from: 0, offset: 0 });
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const clipRef = useRef(clip); clipRef.current = clip;
  const loopRef = useRef(loop); loopRef.current = loop;

  const currentTime = useCallback(() => {
    const p = playback.current;
    const ctx = audioCtxRef.current;
    const c = clipRef.current;
    if (!p.source || !ctx) return p.offset;
    const elapsed = Math.max(0, ctx.currentTime - p.startedAt);
    const len = Math.max(0.01, c.end - c.start);
    if (loopRef.current) return c.start + ((p.from - c.start + elapsed) % len);
    return Math.min(c.end, p.from + elapsed);
  }, []);

  const stopPreview = useCallback((keepPosition = true) => {
    const p = playback.current;
    const at = currentTime();
    if (p.source) {
      p.source.onended = null;
      try { p.source.stop(); } catch { /* already stopped */ }
      p.source.disconnect();
      p.source = null;
    }
    if (keepPosition) p.offset = at;
    setPlaying(false);
  }, [currentTime]);

  const startPreview = useCallback(async (from?: number) => {
    const m = mediaRef.current;
    const ctx = audioCtxRef.current;
    if (!m || !ctx || !gainRef.current) return;
    stopPreview(false);
    try { await ctx.resume(); } catch { /* resumed on next gesture */ }
    const c = clipRef.current;
    let start = from ?? playback.current.offset;
    if (start < c.start || start >= c.end - 0.05) start = c.start;
    const source = ctx.createBufferSource();
    source.buffer = m.buffer;
    source.loop = loopRef.current;
    source.loopStart = c.start;
    source.loopEnd = c.end;
    source.connect(gainRef.current);
    if (loopRef.current) source.start(0, start); else source.start(0, start, c.end - start);
    source.onended = () => {
      if (playback.current.source !== source) return;
      playback.current.source = null;
      playback.current.offset = clipRef.current.start;
      setPlaying(false);
    };
    playback.current = { source, startedAt: ctx.currentTime, from: start, offset: start };
    setPlaying(true);
  }, [stopPreview]);

  // Restart / clamp when the clip or loop mode changes.
  useEffect(() => {
    const p = playback.current;
    if (p.source) void startPreview(Math.min(Math.max(currentTime(), clip.start), clip.end));
    else if (p.offset < clip.start || p.offset > clip.end - 0.25) { p.offset = clip.start; setPosition(clip.start); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clip.start, clip.end, loop]);

  const selectSong = useCallback(async (song: SongRow) => {
    if (!song.file_path || exportAbort.current) return;
    stopPreview(false);
    loadAbort.current?.abort();
    const controller = new AbortController();
    loadAbort.current = controller;
    setSelectedId(song.id);
    mediaRef.current = null;
    setMedia(null);
    setLoad({ status: 'loading', progress: 0 });
    try {
      const ctx = ensureAudioContext();
      const [buffer, cover] = await Promise.all([
        loadSongAudio(ctx, song.file_path, controller.signal, (progress) => setLoad({ status: 'loading', progress })),
        loadCover(coverCandidates(song.thumbnail_path, releaseCovers[song.id], defaultCover), controller.signal),
      ]);
      if (controller.signal.aborted) return;
      const next: Media = {
        songId: song.id,
        buffer,
        assets: {
          cover, blurred: makeBlurredCover(cover), palette: cover ? extractPalette(cover) : FALLBACK_PALETTE,
          peaks: computePeaks(buffer), duration: buffer.duration, sampleRate: buffer.sampleRate,
        },
      };
      mediaRef.current = next;
      setMedia(next);
      playback.current.offset = 0;
      setClipState(applyPreset(30, 0, buffer.duration));
      setLoad({ status: 'ready' });
    } catch (error) {
      if ((error as Error)?.name === 'AbortError') return;
      setLoad({ status: 'error', message: error instanceof Error ? error.message : 'Could not load this song.' });
    }
  }, [releaseCovers, defaultCover, stopPreview]);

  // The default cover comes from the artist profile, which can arrive after a
  // song was picked; fill in artwork late rather than keeping the fallback.
  useEffect(() => {
    const m = mediaRef.current;
    const song = songs.find((s) => s.id === m?.songId);
    if (!m || m.assets.cover || !song || !defaultCover) return;
    const controller = new AbortController();
    loadCover(coverCandidates(song.thumbnail_path, releaseCovers[song.id], defaultCover), controller.signal).then((cover) => {
      if (!cover || controller.signal.aborted || mediaRef.current !== m) return;
      const next: Media = { ...m, assets: { ...m.assets, cover, blurred: makeBlurredCover(cover), palette: extractPalette(cover) } };
      mediaRef.current = next;
      setMedia(next);
    });
    return () => controller.abort();
  }, [media, defaultCover, releaseCovers, songs]);

  // ---------------------------------------------------------------- preview render loop
  const previewRef = useRef<HTMLCanvasElement | null>(null);
  const size = ASPECTS[aspect];
  const pw = Math.round(size.w * PREVIEW_SCALE), ph = Math.round(size.h * PREVIEW_SCALE);
  const scene = useMemo(() => (media ? createScene(theme, pw, ph, media.assets) : null), [media, theme, pw, ph]);
  const previewAnalyzer = useMemo<Analyzer | null>(() => (media ? createAnalyzer(media.buffer) : null), [media]);
  const title = selected?.title || 'Untitled';
  const artist = selected?.artist || DEFAULT_ARTIST;
  const stateFor = useCallback((time: number, withGuides: boolean): SceneState => ({
    title, artist, time, clipStart: clip.start, clipEnd: clip.end, branding, guides: withGuides,
  }), [title, artist, clip.start, clip.end, branding]);
  const [fontsReady, setFontsReady] = useState(0);
  useEffect(() => {
    if (!document.fonts?.load) return;
    Promise.all(FONT_LOADS.map((f) => document.fonts.load(f))).then(() => setFontsReady((n) => n + 1)).catch(() => undefined);
  }, []);

  useEffect(() => {
    const canvas = previewRef.current;
    const ctx = canvas?.getContext('2d', { alpha: false });
    if (!canvas || !ctx || !scene || !previewAnalyzer) return;
    let raf = 0;
    let lastDrawn = -1;
    let lastUi = 0;
    previewAnalyzer.reset();
    const draw = (now: number) => {
      const t = currentTime();
      const isPlaying = !!playback.current.source;
      if (isPlaying || t !== lastDrawn) {
        scene.draw(ctx, stateFor(t, guides), previewAnalyzer.frame(t));
        lastDrawn = t;
      }
      if (now - lastUi > 120) { setPosition(t); lastUi = now; }
      raf = requestAnimationFrame(draw);
    };
    scene.draw(ctx, stateFor(currentTime(), guides), previewAnalyzer.frame(currentTime()));
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [scene, previewAnalyzer, stateFor, guides, currentTime, fontsReady]);

  // ---------------------------------------------------------------- export
  const [plan, setPlan] = useState<PlanResult | null>(null);
  useEffect(() => {
    let current = true;
    setPlan(null);
    planExport(size.w, size.h, reduced).then((p) => { if (current) setPlan(p); }).catch(() => { if (current) setPlan({ plan: null, reason: 'Could not check this browser\'s video support.' }); });
    return () => { current = false; };
  }, [size.w, size.h, reduced]);

  const [progress, setProgress] = useState<{ stage: string; ratio: number } | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [result, setResult] = useState<(ExportResult & { url: string; name: string; theme: ThemeId; aspect: AspectId }) | null>(null);
  const resultUrl = useRef<string | null>(null);
  const replaceResult = (next: typeof result) => {
    if (resultUrl.current) URL.revokeObjectURL(resultUrl.current);
    resultUrl.current = next?.url ?? null;
    setResult(next);
  };

  const startExport = async () => {
    const m = mediaRef.current;
    const p = plan?.plan;
    if (!m || !p || exportAbort.current) return;
    stopPreview();
    setExportError(null);
    replaceResult(null);
    const controller = new AbortController();
    exportAbort.current = controller;
    setProgress({ stage: 'Starting', ratio: 0 });
    try {
      if (document.fonts?.load) await Promise.all(FONT_LOADS.map((f) => document.fonts.load(f))).catch(() => undefined);
      const c = clipRef.current;
      const out = await runExport({
        plan: p, buffer: m.buffer, start: c.start, end: c.end,
        makeScene: (w, h) => createScene(theme, w, h, m.assets),
        stateAt: (time) => stateFor(time, false),
        analyzer: createAnalyzer(m.buffer),
        signal: controller.signal,
        onProgress: (stage, ratio) => setProgress({ stage, ratio }),
      });
      if (controller.signal.aborted) return;
      const name = `${safeFileName(artist, title, THEMES.find((t) => t.id === theme)?.name, aspect.replace(':', 'x'))}.mp4`;
      replaceResult({ ...out, url: URL.createObjectURL(out.blob), name, theme, aspect });
    } catch (error) {
      if ((error as Error)?.name === 'AbortError') { setExportError(null); return; }
      const message = error instanceof Error ? error.message : String(error);
      setExportError(/memory|allocation|QuotaExceeded/i.test(message)
        ? 'The device ran out of memory while rendering. Try a shorter clip or turn on the lighter 720p export.'
        : `Export failed: ${message || 'unknown error'}. Try again, use a shorter clip, or try the lighter 720p export.`);
    } finally {
      if (exportAbort.current === controller) exportAbort.current = null;
      setProgress(null);
    }
  };
  const cancelExport = () => exportAbort.current?.abort();

  const canShareFiles = useMemo(() => {
    if (!result || typeof navigator === 'undefined' || !navigator.canShare) return false;
    try { return navigator.canShare({ files: [new File([result.blob], result.name, { type: 'video/mp4' })] }); } catch { return false; }
  }, [result]);
  const share = async () => {
    if (!result) return;
    try {
      await navigator.share({ files: [new File([result.blob], result.name, { type: 'video/mp4' })], title: `${title} — ${artist}` });
    } catch (error) {
      if ((error as Error)?.name !== 'AbortError') setExportError('Sharing was blocked on this device. Use Download instead.');
    }
  };

  // ---------------------------------------------------------------- cleanup
  useEffect(() => () => {
    loadAbort.current?.abort();
    exportAbort.current?.abort();
    const p = playback.current;
    if (p.source) { p.source.onended = null; try { p.source.stop(); } catch { /* noop */ } }
    void audioCtxRef.current?.close().catch(() => undefined);
    audioCtxRef.current = null;
    mediaRef.current = null;
    if (resultUrl.current) URL.revokeObjectURL(resultUrl.current);
  }, []);

  // Pause the preview when the tab is hidden.
  useEffect(() => {
    const onHide = () => { if (document.hidden) stopPreview(); };
    document.addEventListener('visibilitychange', onHide);
    return () => document.removeEventListener('visibilitychange', onHide);
  }, [stopPreview]);

  const busy = !!progress;
  const ready = load.status === 'ready' && !!media;
  const clipLength = clip.end - clip.start;
  const activePreset = CLIP_PRESETS.find((p) => (p === 'full' ? clip.start === 0 && Math.abs(clip.end - duration) < 0.05 : Math.abs(clipLength - p) < 0.05));

  // ---------------------------------------------------------------- UI
  return (
    <div className="space-y-4">
      <div className="admin-glass flex flex-wrap items-center gap-3 rounded-2xl p-4 sm:p-5">
        <div className="hidden rounded-xl bg-violet-400/15 p-2.5 text-violet-200 sm:block"><Clapperboard className="h-5 w-5" /></div>
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-lg font-semibold">Visualizer Studio</h2>
          <p className="text-xs text-white/60">Turn catalog songs into social-ready MP4 visualizers. Rendered on this device — nothing is uploaded or published, and previews don’t count as plays.</p>
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(250px,300px)_minmax(0,1fr)_minmax(290px,340px)]">
        {/* Song picker */}
        <section aria-label="Choose a song" className="admin-glass flex max-h-[420px] min-h-0 flex-col rounded-2xl p-3 xl:max-h-[calc(100vh-11rem)]">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/40" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search songs…" aria-label="Search songs"
              className="h-9 border-white/10 bg-white/5 pl-9 text-white placeholder:text-white/40" />
          </div>
          <div className="mt-2 flex gap-1.5" role="group" aria-label="Filter songs">
            {(['all', 'visible', 'hidden'] as const).map((f) => (
              <button key={f} type="button" onClick={() => setFilter(f)} aria-pressed={filter === f} className={pill(filter === f) + ' flex-1 py-1.5'}>
                {f === 'all' ? 'All' : f === 'visible' ? 'Listed' : 'Hidden'}
              </button>
            ))}
          </div>
          <div className="mt-2 min-h-0 flex-1 overflow-y-auto">
            {loading ? (
              <div role="status" aria-label="Loading songs" className="flex justify-center py-10"><Loader2 className="h-5 w-5 animate-spin text-white/50" /></div>
            ) : loadFailed ? (
              <div role="alert" className="p-4 text-sm text-white/70">Could not load songs. <Button variant="ghost" size="sm" onClick={() => setRevision((r) => r + 1)}>Retry</Button></div>
            ) : filtered.length === 0 ? (
              <p className="p-6 text-center text-sm text-white/45">{songs.length ? 'No songs match.' : 'No songs in the catalog yet.'}</p>
            ) : (
              <ul className="space-y-1">
                {filtered.map((s) => {
                  const active = s.id === selectedId;
                  return (
                    <li key={s.id}>
                      <button type="button" onClick={() => void selectSong(s)} disabled={!s.file_path || busy}
                        aria-current={active ? 'true' : undefined}
                        className={`flex w-full items-center gap-3 rounded-xl border px-2 py-2 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-purple-300 disabled:cursor-not-allowed disabled:opacity-45 ${active ? 'border-white/20 admin-gradient-soft-bg' : 'border-transparent hover:bg-white/5'}`}>
                        <SmartCover src={coverUrl(s.thumbnail_path) || coverUrl(releaseCovers[s.id])} fallback={defaultCover} className="h-10 w-10 shrink-0 overflow-hidden rounded-lg border border-white/5 object-cover" iconClassName="h-4 w-4" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm text-white">{s.title || 'Untitled'}</span>
                          <span className="block truncate text-[11px] text-white/55">{s.artist || DEFAULT_ARTIST}</span>
                        </span>
                        <span className="flex shrink-0 flex-col items-end gap-1">
                          {s.duration ? <span className="font-mono text-[11px] text-white/45">{formatDuration(s.duration)}</span> : null}
                          {s.hidden && <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-white/70">Hidden</span>}
                          {!s.file_path && <span className="rounded bg-amber-400/10 px-1.5 py-0.5 text-[10px] text-amber-200">No audio</span>}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>

        {/* Preview */}
        <section aria-label="Preview" className="admin-glass flex min-w-0 flex-col gap-3 rounded-2xl p-3 sm:p-4">
          <div className="relative mx-auto w-full overflow-hidden rounded-xl border border-white/10 bg-black"
            style={{ aspectRatio: `${size.w} / ${size.h}`, maxWidth: `calc(min(70vh, 760px) * ${size.w / size.h})` }}>
            <canvas ref={previewRef} width={pw} height={ph} className="block h-full w-full" aria-label={ready ? `${THEMES.find((t) => t.id === theme)?.name} visualizer preview of ${title}` : 'Visualizer preview'} role="img" />
            {!ready && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center text-sm text-white/65"
                style={{ background: 'radial-gradient(circle at 50% 40%, hsl(var(--admin-purple) / 0.18), transparent 60%), #08070f' }}>
                {load.status === 'loading' ? (
                  <div role="status" className="flex flex-col items-center gap-2">
                    <Loader2 className="h-6 w-6 animate-spin text-purple-300" />
                    <span>Loading audio{load.progress !== null ? ` · ${Math.round(load.progress * 100)}%` : '…'}</span>
                  </div>
                ) : load.status === 'error' ? (
                  <div role="alert" className="flex max-w-xs flex-col items-center gap-2 text-amber-100">
                    <AlertTriangle className="h-6 w-6 text-amber-300" />
                    <span>{load.message}</span>
                    {selected && <Button size="sm" variant="secondary" onClick={() => void selectSong(selected)}>Try again</Button>}
                  </div>
                ) : (
                  <><Music2 className="h-8 w-8 text-white/35" /><span>Choose a song to start.</span></>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center gap-3">
            <Button type="button" size="icon" onClick={() => (playing ? stopPreview() : void startPreview())} disabled={!ready || busy}
              aria-label={playing ? 'Pause preview' : 'Play preview'} className="h-10 w-10 shrink-0 rounded-full admin-gradient-bg">
              {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            </Button>
            <div className="min-w-0 flex-1">
              <Slider
                value={[Math.min(Math.max(position, clip.start), clip.end || 0)]}
                min={clip.start} max={Math.max(clip.end, clip.start + 0.01)} step={0.1}
                disabled={!ready || busy}
                onValueChange={([v]) => { if (playback.current.source) void startPreview(v); else { playback.current.offset = v; setPosition(v); } }}
                aria-label="Preview position"
                style={{ '--slider-background': 'rgba(255,255,255,0.12)', '--slider-foreground': 'hsl(var(--admin-purple))' } as React.CSSProperties}
              />
              <div className="mt-1.5 flex justify-between font-mono text-[11px] text-white/55">
                <span data-testid="preview-time">{formatTime(position)}</span>
                <span>clip {formatTime(clip.start)}–{formatTime(clip.end)} · song {formatDuration(duration)}</span>
              </div>
            </div>
            <button type="button" onClick={() => setLoop((v) => !v)} aria-pressed={loop} aria-label="Loop clip in preview" title="Loop clip"
              className={`rounded-lg p-2 ${loop ? 'bg-white/10 text-white' : 'text-white/45 hover:text-white'}`}><Repeat className="h-4 w-4" /></button>
          </div>
          {ready && <p className="text-center text-[11px] text-white/45">Preview at half resolution{guides ? ' · pink areas are platform UI zones (not exported)' : ''}.</p>}
        </section>

        {/* Controls */}
        <section aria-label="Visualizer settings" className="space-y-3">
          <div className="admin-glass rounded-2xl p-4">
            <h3 className="text-sm font-semibold">Theme</h3>
            <div className="mt-3 grid grid-cols-3 gap-2" role="radiogroup" aria-label="Theme">
              {THEMES.map((t) => (
                <button key={t.id} type="button" role="radio" aria-checked={theme === t.id} onClick={() => setTheme(t.id)} disabled={busy} title={t.description}
                  className={`group rounded-xl border p-1.5 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-purple-300 ${theme === t.id ? 'border-white/30 bg-white/10' : 'border-white/10 hover:bg-white/5'}`}>
                  <span className="block aspect-square w-full rounded-lg" style={{ background: THEME_SWATCH[t.id] }} />
                  <span className="mt-1.5 block text-center text-xs font-medium">{t.name}</span>
                </button>
              ))}
            </div>
            <p className="mt-2 text-[11px] text-white/55">{THEMES.find((t) => t.id === theme)?.description}</p>
          </div>

          <div className="admin-glass rounded-2xl p-4">
            <h3 className="text-sm font-semibold">Format</h3>
            <div className="mt-3 grid grid-cols-3 gap-2" role="radiogroup" aria-label="Format">
              {(Object.keys(ASPECTS) as AspectId[]).map((id) => {
                const a = ASPECTS[id];
                return (
                  <button key={id} type="button" role="radio" aria-checked={aspect === id} onClick={() => setAspect(id)} disabled={busy} className={pill(aspect === id) + ' flex flex-col items-center gap-1.5'}>
                    <span className="block rounded-[3px] border border-current opacity-80" style={{ width: a.w > a.h ? 26 : a.w === a.h ? 18 : 12, height: a.h > a.w ? 22 : a.w === a.h ? 18 : 15 }} />
                    <span className="font-medium">{a.label}</span>
                  </button>
                );
              })}
            </div>
            <p className="mt-2 text-[11px] text-white/55">{size.w}×{size.h} · {size.hint}</p>
          </div>

          <div className="admin-glass rounded-2xl p-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Clip</h3>
              <span className="font-mono text-[11px] text-white/55">{ready ? `${formatTime(clipLength)} long` : '—'}</span>
            </div>
            <div className="mt-3 grid grid-cols-4 gap-1.5" role="group" aria-label="Clip length presets">
              {CLIP_PRESETS.map((p: ClipPreset) => (
                <button key={String(p)} type="button" disabled={!ready || busy} aria-pressed={activePreset === p}
                  onClick={() => setClipState(applyPreset(p, clip.start, duration))} className={pill(activePreset === p)}>
                  {p === 'full' ? 'Full' : `${p}s`}
                </button>
              ))}
            </div>
            <div className="mt-4 px-1">
              <Slider
                value={[clip.start, clip.end]} min={0} max={Math.max(duration, 1)} step={0.1} minStepsBetweenThumbs={10}
                disabled={!ready || busy} onValueChange={([s, e]) => setClip(s, e)} aria-label="Clip range"
                style={{ '--slider-background': 'rgba(255,255,255,0.12)', '--slider-foreground': 'hsl(var(--admin-cyan) / 0.8)' } as React.CSSProperties}
              />
            </div>
            <div className="mt-3 flex gap-2">
              <TimeField label="Start" value={clip.start} disabled={!ready || busy} onCommit={(v) => setClip(v, Math.max(v + (clip.end - clip.start), v + 1))} />
              <TimeField label="End" value={clip.end} disabled={!ready || busy} onCommit={(v) => setClip(clip.start, v)} />
            </div>
          </div>

          <div className="admin-glass space-y-3 rounded-2xl p-4">
            <h3 className="text-sm font-semibold">Options</h3>
            {([
              ['Show draiirynell.com', branding, setBranding, 'branding'],
              ['Safe-zone guides (preview only)', guides, setGuides, 'guides'],
              ['Lighter 720p export', reduced, setReduced, 'reduced'],
            ] as const).map(([label, value, set, id]) => (
              <label key={id} htmlFor={`viz-${id}`} className="flex items-center justify-between gap-3 text-xs text-white/75">
                {label}
                <Switch id={`viz-${id}`} checked={value} onCheckedChange={(v) => set(v)} disabled={busy} />
              </label>
            ))}
          </div>

          <div className="admin-glass space-y-3 rounded-2xl p-4">
            <h3 className="flex items-center gap-2 text-sm font-semibold"><Film className="h-4 w-4" /> Export</h3>
            {!plan ? (
              <p className="flex items-center gap-2 text-xs text-white/55"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Checking this device…</p>
            ) : plan.plan ? (
              <div className="space-y-1.5">
                <p className="text-xs text-white/80" data-testid="export-format">{plan.plan.label}</p>
                {plan.plan.note && <p className="rounded-lg border border-amber-300/20 bg-amber-400/10 p-2 text-[11px] text-amber-100">{plan.plan.note}</p>}
              </div>
            ) : (
              <p role="alert" className="rounded-lg border border-amber-300/20 bg-amber-400/10 p-2 text-xs text-amber-100">{plan.reason}</p>
            )}

            {progress ? (
              <div className="space-y-2">
                <div role="progressbar" aria-label="Export progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress.ratio * 100)}
                  className="h-2 overflow-hidden rounded-full bg-white/10">
                  <div className="h-full admin-gradient-bg transition-[width]" style={{ width: `${Math.round(progress.ratio * 100)}%` }} />
                </div>
                <div className="flex items-center justify-between text-[11px] text-white/65" aria-live="polite">
                  <span>{progress.stage}…</span><span className="font-mono">{Math.round(progress.ratio * 100)}%</span>
                </div>
                <Button type="button" variant="secondary" className="w-full" onClick={cancelExport}><X className="mr-1.5 h-4 w-4" /> Cancel export</Button>
              </div>
            ) : (
              <Button type="button" className="w-full admin-gradient-bg" disabled={!ready || !plan?.plan} onClick={() => void startExport()}>
                <Download className="mr-1.5 h-4 w-4" /> Export MP4 ({formatTime(clipLength)})
              </Button>
            )}
            {exportError && <p role="alert" className="rounded-lg border border-rose-300/25 bg-rose-500/10 p-2 text-xs text-rose-100">{exportError}</p>}

            {result && (
              <div className="space-y-2 border-t border-white/10 pt-3" data-testid="export-result">
                <video src={result.url} controls playsInline preload="metadata" className="mx-auto max-h-64 rounded-lg bg-black" style={{ aspectRatio: `${result.width} / ${result.height}` }} />
                <p className="text-[11px] text-white/60">{result.label} · {formatTime(result.duration)} · {(result.blob.size / 1048576).toFixed(1)} MB</p>
                <div className="flex gap-2">
                  <Button asChild className="flex-1" variant="secondary">
                    <a href={result.url} download={result.name}><Download className="mr-1.5 h-4 w-4" /> Download</a>
                  </Button>
                  {canShareFiles && <Button type="button" className="flex-1" variant="secondary" onClick={() => void share()}><Share2 className="mr-1.5 h-4 w-4" /> Save / Share</Button>}
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};

export default VisualizerStudio;
