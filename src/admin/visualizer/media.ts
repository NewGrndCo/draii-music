// Loads catalog media for the studio into memory, independently of the public
// player. Audio is fetched and decoded locally (CORS-enabled public storage),
// which gives the real decoded duration and lets the export run offline.
import { audioUrl, coverUrl } from '../lib/musicApi';

// Same storage fallbacks the public player uses for older catalog entries.
const LEGACY_PUBLIC_BASE = 'https://iextgszxpxeurbpncapv.supabase.co';
const CURRENT_BASE = import.meta.env.VITE_SUPABASE_URL as string;

export function audioCandidates(path: string | null | undefined): string[] {
  if (!path) return [];
  if (/^https?:\/\//i.test(path)) return [path];
  const clean = path.replace(/^\/+/, '');
  const object = clean.replace(/^(song-audio|songs)\//, '');
  return Array.from(new Set([
    clean !== object && `${CURRENT_BASE}/storage/v1/object/public/${clean}`,
    audioUrl(object),
    `${LEGACY_PUBLIC_BASE}/storage/v1/object/public/songs/${object}`,
    `${CURRENT_BASE}/storage/v1/object/public/songs/${object}`,
  ].filter(Boolean) as string[]));
}

export function coverCandidates(...paths: (string | null | undefined)[]): string[] {
  return Array.from(new Set(paths.map((p) => coverUrl(p)).filter(Boolean)));
}

export class MediaError extends Error {}

async function fetchWithProgress(url: string, signal: AbortSignal, onProgress?: (ratio: number | null) => void) {
  const response = await fetch(url, { signal, mode: 'cors', credentials: 'omit' });
  if (!response.ok) throw new MediaError(`HTTP ${response.status}`);
  const total = Number(response.headers.get('content-length')) || 0;
  if (!response.body || !total) {
    onProgress?.(null);
    return response.arrayBuffer();
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.byteLength;
    onProgress?.(Math.min(1, received / total));
  }
  const bytes = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return bytes.buffer;
}

export async function loadSongAudio(
  ctx: BaseAudioContext,
  path: string | null | undefined,
  signal: AbortSignal,
  onProgress?: (ratio: number | null) => void,
): Promise<AudioBuffer> {
  const candidates = audioCandidates(path);
  if (!candidates.length) throw new MediaError('This song has no audio file.');
  let lastError: unknown = null;
  for (const url of candidates) {
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
    let data: ArrayBuffer;
    try {
      data = await fetchWithProgress(url, signal, onProgress);
    } catch (error) {
      if ((error as Error)?.name === 'AbortError') throw error;
      lastError = error;
      continue;
    }
    try {
      const decoded = await ctx.decodeAudioData(data);
      if (!decoded.duration || !Number.isFinite(decoded.duration)) throw new MediaError('Empty audio');
      return decoded;
    } catch {
      lastError = new MediaError('decode');
    }
  }
  if (lastError instanceof MediaError && lastError.message === 'decode') {
    throw new MediaError('This browser could not decode the audio file.');
  }
  const status = lastError instanceof MediaError ? ` (${lastError.message})` : '';
  throw new MediaError(`The audio file could not be loaded${status}. It may be missing from storage.`);
}

/** Loads the first cover that is reachable AND readable by canvas (CORS-clean). */
export async function loadCover(candidates: string[], signal: AbortSignal): Promise<HTMLImageElement | null> {
  for (const url of candidates) {
    if (signal.aborted) return null;
    // Fetch with CORS into a blob so a cached non-CORS <img> response (from the
    // song list thumbnails) can't taint the canvas.
    let objectUrl = '';
    try {
      const response = await fetch(url, { signal, mode: 'cors', credentials: 'omit', cache: 'no-cache' });
      const type = response.headers.get('content-type') || '';
      if (!response.ok || (type && !type.startsWith('image/'))) continue;
      objectUrl = URL.createObjectURL(await response.blob());
    } catch (error) {
      if ((error as Error)?.name === 'AbortError') return null;
      continue;
    }
    const image = await new Promise<HTMLImageElement | null>((resolve) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = objectUrl;
    });
    // Decoded pixels stay with the element; the blob URL is no longer needed.
    URL.revokeObjectURL(objectUrl);
    if (!image || !image.naturalWidth) continue;
    try {
      const probe = document.createElement('canvas');
      probe.width = probe.height = 1;
      const c = probe.getContext('2d');
      c?.drawImage(image, 0, 0, 1, 1);
      c?.getImageData(0, 0, 1, 1); // throws if the image taints the canvas
      return image;
    } catch {
      continue;
    }
  }
  return null;
}

export interface Palette { dark: string; mid: string; accent: string; light: string }
export const FALLBACK_PALETTE: Palette = { dark: '#0c0a14', mid: '#2b2342', accent: '#9b7bff', light: '#efeaff' };

function rgbToHsl(r: number, g: number, b: number) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  let h = 0;
  if (d) {
    if (max === r) h = ((g - b) / d) % 6; else if (max === g) h = (b - r) / d + 2; else h = (r - g) / d + 4;
    h *= 60; if (h < 0) h += 360;
  }
  return { h, s, l };
}
const hsl = (h: number, s: number, l: number) => `hsl(${h.toFixed(0)} ${(s * 100).toFixed(0)}% ${(l * 100).toFixed(0)}%)`;

/** Derives a dark/mid/accent/light palette from the actual cover pixels. */
export function extractPalette(image: CanvasImageSource | null): Palette {
  if (!image) return FALLBACK_PALETTE;
  try {
    const size = 32;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const c = canvas.getContext('2d', { willReadFrequently: true });
    if (!c) return FALLBACK_PALETTE;
    c.drawImage(image, 0, 0, size, size);
    const { data } = c.getImageData(0, 0, size, size);
    const buckets = new Map<number, { r: number; g: number; b: number; n: number; w: number }>();
    let ar = 0, ag = 0, ab = 0;
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i], g = data[i + 1], b = data[i + 2];
      ar += r; ag += g; ab += b;
      const key = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5);
      const { s, l } = rgbToHsl(r, g, b);
      const weight = 0.25 + s * (1 - Math.abs(l - 0.5) * 1.6);
      const bucket = buckets.get(key) || { r: 0, g: 0, b: 0, n: 0, w: 0 };
      bucket.r += r; bucket.g += g; bucket.b += b; bucket.n++; bucket.w += Math.max(0.05, weight);
      buckets.set(key, bucket);
    }
    const px = data.length / 4;
    const avg = rgbToHsl(ar / px, ag / px, ab / px);
    const best = [...buckets.values()].sort((a, b) => b.w - a.w)[0];
    const accent = best ? rgbToHsl(best.r / best.n, best.g / best.n, best.b / best.n) : avg;
    const hue = accent.s > 0.12 ? accent.h : avg.h;
    const sat = Math.min(0.85, Math.max(accent.s, 0.18));
    return {
      dark: hsl(avg.h, Math.min(0.5, avg.s * 0.8 + 0.08), 0.06),
      mid: hsl(avg.h, Math.min(0.55, avg.s + 0.1), 0.2),
      accent: hsl(hue, sat, Math.min(0.68, Math.max(0.5, accent.l))),
      light: hsl(hue, Math.min(0.5, sat * 0.5), 0.92),
    };
  } catch {
    return FALLBACK_PALETTE;
  }
}

/** Cheap, Safari-safe blur: downsample then upsample (no ctx.filter). */
export function makeBlurredCover(image: CanvasImageSource | null): HTMLCanvasElement | null {
  if (!image) return null;
  const tiny = document.createElement('canvas');
  tiny.width = tiny.height = 10;
  const small = document.createElement('canvas');
  small.width = small.height = 80;
  const t = tiny.getContext('2d'), s = small.getContext('2d');
  if (!t || !s) return null;
  t.imageSmoothingQuality = 'high';
  t.drawImage(image, 0, 0, 10, 10);
  s.imageSmoothingEnabled = true;
  s.imageSmoothingQuality = 'high';
  s.drawImage(tiny, 0, 0, 80, 80);
  return small;
}
