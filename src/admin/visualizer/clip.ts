// Pure timing helpers for the Visualizer Studio (no DOM access).

export type ClipPreset = 15 | 30 | 60 | 'full';
export const CLIP_PRESETS: ClipPreset[] = [15, 30, 60, 'full'];

/** Shortest clip the studio will render, in seconds. */
export const MIN_CLIP_SECONDS = 1;

export interface Clip { start: number; end: number }

const round = (value: number) => Math.round(value * 100) / 100;

/**
 * Keeps a clip inside the decoded song. The start is pulled back when the
 * end would collide with it so a clip is never shorter than MIN_CLIP_SECONDS
 * (or the whole song when the song itself is shorter than that).
 */
export function clampClip(start: number, end: number, duration: number): Clip {
  if (!Number.isFinite(duration) || duration <= 0) return { start: 0, end: 0 };
  const minimum = Math.min(MIN_CLIP_SECONDS, duration);
  let s = Number.isFinite(start) ? start : 0;
  let e = Number.isFinite(end) ? end : duration;
  s = Math.min(Math.max(0, s), duration - minimum);
  e = Math.min(Math.max(e, s + minimum), duration);
  return { start: round(s), end: round(Math.min(duration, e)) };
}

/** Applies a 15/30/60/full preset from the given start, shifting it back if the song ends first. */
export function applyPreset(preset: ClipPreset, start: number, duration: number): Clip {
  if (preset === 'full' || !Number.isFinite(duration) || duration <= preset) return clampClip(0, duration, duration);
  const s = Math.min(Math.max(0, start), duration - preset);
  return clampClip(s, s + preset, duration);
}

/** Formats seconds as m:ss (or h:mm:ss). Elapsed values are floored like a player clock. */
export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) seconds = 0;
  const total = Math.floor(seconds + 1e-6);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

/** Total duration label: rounds to the nearest second so 3:44.6 reads 3:45. */
export function formatDuration(seconds: number): string {
  return formatTime(Math.round(Number.isFinite(seconds) ? seconds : 0));
}

/** Parses "m:ss", "h:mm:ss", "ss" or "ss.s"; returns null when invalid. */
export function parseTime(input: string): number | null {
  const text = input.trim();
  if (!text) return null;
  if (!/^\d+(?::\d{1,2})*(?:\.\d+)?$/.test(text)) return null;
  const parts = text.split(':');
  let total = 0;
  for (let i = 0; i < parts.length; i++) {
    const value = Number(parts[i]);
    if (!Number.isFinite(value)) return null;
    if (i > 0 && value >= 60) return null;
    total = total * 60 + value;
  }
  return total;
}

export function safeFileName(...parts: (string | null | undefined)[]): string {
  const base = parts.filter(Boolean).join(' - ')
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9 _.-]+/g, '').replace(/\s+/g, ' ').trim();
  return (base || 'visualizer').slice(0, 80);
}
