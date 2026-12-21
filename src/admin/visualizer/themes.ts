// Canvas renderers for the three Visualizer Studio themes. Every animated
// value is derived from the song position and the real audio analysis frame,
// so preview and export render identically and deterministically.
import type { AnalysisFrame } from './analysis';
import { BAND_COUNT, WAVE_POINTS } from './analysis';
import { formatDuration, formatTime } from './clip';
import type { Palette } from './media';

export type ThemeId = 'chroma' | 'frequency' | 'artifact';
export type AspectId = '9:16' | '1:1' | '16:9';

export const ASPECTS: Record<AspectId, { w: number; h: number; label: string; hint: string }> = {
  '9:16': { w: 1080, h: 1920, label: '9:16', hint: 'Reels · TikTok · Shorts · Stories' },
  '1:1': { w: 1080, h: 1080, label: '1:1', hint: 'Feed posts' },
  '16:9': { w: 1920, h: 1080, label: '16:9', hint: 'YouTube · landscape' },
};

export const THEMES: { id: ThemeId; name: string; description: string }[] = [
  { id: 'chroma', name: 'Chroma', description: 'Palladium chrome record, off-centre, with audio-reactive shine.' },
  { id: 'frequency', name: 'Frequency', description: 'Dark technical cyan spectrum, waveform and playhead.' },
  { id: 'artifact', name: 'Artifact', description: 'Square cover art with a cinematic, palette-matched backdrop.' },
];

export const BRAND_TEXT = 'draiirynell.com';

export interface SceneAssets {
  cover: CanvasImageSource | null;
  blurred: CanvasImageSource | null;
  palette: Palette;
  peaks: Float32Array;
  duration: number;
  sampleRate: number;
}

export interface SceneState {
  title: string;
  artist: string;
  /** Position in the original song, seconds. */
  time: number;
  clipStart: number;
  clipEnd: number;
  branding: boolean;
  guides: boolean;
}

export interface Scene { draw(ctx: CanvasRenderingContext2D, state: SceneState, frame: AnalysisFrame): void }

const SANS = '"Inter", system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
const MONO = '"JetBrains Mono", ui-monospace, Menlo, Consolas, monospace';

export const FONT_LOADS = [`600 48px ${SANS}`, `700 48px ${SANS}`, `400 48px ${SANS}`, `500 48px ${MONO}`, `600 48px ${MONO}`];

type Shape = 'tall' | 'square' | 'wide';
const shapeOf = (w: number, h: number): Shape => (w / h < 0.8 ? 'tall' : w / h > 1.3 ? 'wide' : 'square');

export interface Rect { x: number; y: number; w: number; h: number }

/** Area clear of platform UI (captions, buttons, profile rows). */
export function safeZone(w: number, h: number): Rect {
  const shape = shapeOf(w, h);
  const [t, r, b, l] = shape === 'tall' ? [0.1, 0.15, 0.2, 0.06] : shape === 'square' ? [0.06, 0.06, 0.06, 0.06] : [0.08, 0.06, 0.1, 0.06];
  return { x: w * l, y: h * t, w: w * (1 - l - r), h: h * (1 - t - b) };
}

const canvas = (w: number, h: number) => {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
};

// Deterministic PRNG so prerendered textures are identical between runs.
const rng = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
};

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function setFont(ctx: CanvasRenderingContext2D, weight: number, size: number, family: string) {
  ctx.font = `${weight} ${Math.round(size)}px ${family}`;
}

/** Shrinks the font to fit, then ellipsises. Returns the text to draw. */
function fit(ctx: CanvasRenderingContext2D, text: string, weight: number, size: number, family: string, maxWidth: number, minSize: number) {
  let s = size;
  setFont(ctx, weight, s, family);
  while (ctx.measureText(text).width > maxWidth && s > minSize) { s -= Math.max(1, s * 0.05); setFont(ctx, weight, s, family); }
  if (ctx.measureText(text).width <= maxWidth) return { text, size: s };
  let t = text;
  while (t.length > 1 && ctx.measureText(t + '…').width > maxWidth) t = t.slice(0, -1);
  return { text: t.trimEnd() + '…', size: s };
}

/** Letter-spaced text without relying on ctx.letterSpacing (not in older Safari). */
function spaced(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, spacing: number, align: 'left' | 'center' | 'right' = 'left') {
  const chars = [...text];
  const widths = chars.map((c) => ctx.measureText(c).width);
  const total = widths.reduce((a, b) => a + b, 0) + spacing * Math.max(0, chars.length - 1);
  let cx = align === 'left' ? x : align === 'center' ? x - total / 2 : x - total;
  const prev = ctx.textAlign;
  ctx.textAlign = 'left';
  chars.forEach((c, i) => { ctx.fillText(c, cx, y); cx += widths[i] + spacing; });
  ctx.textAlign = prev;
  return total;
}

function drawCover(ctx: CanvasRenderingContext2D, cover: CanvasImageSource | null, palette: Palette, x: number, y: number, size: number, zoom = 1, dx = 0, dy = 0) {
  if (cover) {
    const s = size * zoom;
    ctx.drawImage(cover, x + (size - s) / 2 + dx, y + (size - s) / 2 + dy, s, s);
  } else {
    const g = ctx.createLinearGradient(x, y, x + size, y + size);
    g.addColorStop(0, palette.accent);
    g.addColorStop(1, palette.dark);
    ctx.fillStyle = g;
    ctx.fillRect(x, y, size, size);
  }
}

function drawGuides(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const z = safeZone(w, h);
  ctx.save();
  ctx.fillStyle = 'rgba(255, 64, 120, 0.07)';
  ctx.beginPath();
  ctx.rect(0, 0, w, h);
  ctx.rect(z.x, z.y, z.w, z.h);
  ctx.fill('evenodd');
  ctx.setLineDash([12, 10]);
  ctx.lineWidth = Math.max(2, w / 540);
  ctx.strokeStyle = 'rgba(255, 120, 160, 0.9)';
  ctx.strokeRect(z.x, z.y, z.w, z.h);
  ctx.setLineDash([]);
  ctx.fillStyle = 'rgba(255, 190, 210, 0.95)';
  setFont(ctx, 600, Math.min(w, h) / 40, SANS);
  ctx.textBaseline = 'bottom';
  ctx.fillText('SAFE ZONE · preview only', z.x + 8, z.y - 6);
  ctx.restore();
}

// ---------------------------------------------------------------- Chroma

function chromaScene(w: number, h: number, a: SceneAssets): Scene {
  const shape = shapeOf(w, h);
  const u = Math.min(w, h) / 1080;
  const safe = safeZone(w, h);
  const R = shape === 'tall' ? w * 0.54 : shape === 'square' ? w * 0.33 : h * 0.47;
  const cx = shape === 'tall' ? w * 0.6 : shape === 'square' ? w * 0.6 : w * 0.3;
  const cy = shape === 'tall' ? h * 0.325 : shape === 'square' ? h * 0.385 : h * 0.5;
  const labelR = R * 0.3;

  // Static background with the record's cast shadow.
  const bg = canvas(w, h);
  {
    const c = bg.getContext('2d')!;
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#15161a'); g.addColorStop(0.55, '#0d0e11'); g.addColorStop(1, '#060608');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    const glow = c.createRadialGradient(cx - R * 0.4, cy - R * 0.5, 0, cx, cy, R * 1.8);
    glow.addColorStop(0, 'rgba(210, 218, 230, 0.14)'); glow.addColorStop(1, 'rgba(210, 218, 230, 0)');
    c.fillStyle = glow; c.fillRect(0, 0, w, h);
    c.save();
    c.shadowColor = 'rgba(0, 0, 0, 0.75)'; c.shadowBlur = 70 * u; c.shadowOffsetY = 34 * u;
    c.fillStyle = '#000'; c.beginPath(); c.arc(cx, cy, R * 0.99, 0, Math.PI * 2); c.fill();
    c.restore();
    // Legibility shade behind the text block.
    const shade = shape === 'wide' ? c.createLinearGradient(w * 0.5, 0, w, 0) : c.createLinearGradient(0, h * 0.55, 0, h);
    shade.addColorStop(0, 'rgba(0,0,0,0)'); shade.addColorStop(1, 'rgba(0,0,0,0.55)');
    c.fillStyle = shade; c.fillRect(0, 0, w, h);
    // Fine brushed horizontal lines.
    const rand = rng(7);
    c.globalAlpha = 0.035;
    for (let y = 0; y < h; y += 3 * u) { c.fillStyle = rand() > 0.5 ? '#fff' : '#000'; c.fillRect(0, y, w, Math.max(1, u)); }
    c.globalAlpha = 1;
  }

  // Rotating disc texture (grooves, track gaps, faint marks so rotation reads).
  const D = Math.ceil(R * 2);
  const disc = canvas(D, D);
  {
    const c = disc.getContext('2d')!;
    const o = D / 2;
    const base = c.createRadialGradient(o, o, 0, o, o, R);
    base.addColorStop(0, '#c9ccd1'); base.addColorStop(0.5, '#9fa4ab'); base.addColorStop(0.8, '#b4b9bf'); base.addColorStop(1, '#868b92');
    c.fillStyle = base; c.beginPath(); c.arc(o, o, R, 0, Math.PI * 2); c.fill();
    const rand = rng(42);
    const gaps = [0.48, 0.61, 0.74, 0.86].map((g) => g * R);
    const step = Math.max(1.2, 2.1 * u);
    for (let r = labelR * 1.12; r < R * 0.965; r += step) {
      if (gaps.some((g) => Math.abs(r - g) < 5 * u)) continue;
      c.strokeStyle = rand() > 0.5 ? `rgba(20, 22, 26, ${0.1 + rand() * 0.12})` : `rgba(255, 255, 255, ${0.05 + rand() * 0.08})`;
      c.lineWidth = Math.max(0.6, step * 0.45);
      c.beginPath(); c.arc(o, o, r, 0, Math.PI * 2); c.stroke();
    }
    for (const g of gaps) {
      c.strokeStyle = 'rgba(235, 238, 242, 0.35)'; c.lineWidth = 6 * u;
      c.beginPath(); c.arc(o, o, g, 0, Math.PI * 2); c.stroke();
    }
    // Micro-scratches and an engraved run-out mark.
    for (let i = 0; i < 26; i++) {
      const ang = rand() * Math.PI * 2, r0 = labelR * 1.2 + rand() * (R * 0.75 - labelR);
      c.strokeStyle = `rgba(255, 255, 255, ${0.05 + rand() * 0.07})`; c.lineWidth = Math.max(0.6, u);
      c.beginPath(); c.arc(o, o, r0, ang, ang + 0.05 + rand() * 0.3); c.stroke();
    }
    c.strokeStyle = 'rgba(30, 32, 36, 0.35)'; c.lineWidth = 2 * u;
    c.beginPath(); c.moveTo(o + labelR * 1.08, o); c.lineTo(o + labelR * 1.2, o); c.stroke();
    // Bevelled rim.
    const rim = c.createLinearGradient(0, 0, D, D);
    rim.addColorStop(0, '#f4f6f8'); rim.addColorStop(0.5, '#6d727a'); rim.addColorStop(1, '#e3e6ea');
    c.strokeStyle = rim; c.lineWidth = R * 0.022;
    c.beginPath(); c.arc(o, o, R * 0.985, 0, Math.PI * 2); c.stroke();
  }

  const wedge = (c: CanvasRenderingContext2D, angle: number, spread: number, color: (alpha: number) => string, alpha: number) => {
    const slices = 32;
    for (let i = 0; i < slices; i++) {
      const t0 = angle - spread + (i / slices) * spread * 2;
      const t1 = t0 + (spread * 2) / slices + 0.002;
      const p = 1 - Math.abs((i + 0.5) / slices * 2 - 1);
      c.fillStyle = color(alpha * p * p);
      c.beginPath(); c.moveTo(cx, cy); c.arc(cx, cy, R, t0, t1); c.closePath(); c.fill();
    }
  };

  return {
    draw(ctx, s, f) {
      ctx.drawImage(bg, 0, 0);
      const angle = s.time * ((33.333 / 60) * Math.PI * 2);

      ctx.save();
      ctx.translate(cx, cy); ctx.rotate(angle);
      ctx.drawImage(disc, -D / 2, -D / 2);
      // Label: the actual cover, rotating with the record.
      ctx.save();
      ctx.beginPath(); ctx.arc(0, 0, labelR, 0, Math.PI * 2); ctx.clip();
      drawCover(ctx, a.cover, a.palette, -labelR, -labelR, labelR * 2);
      ctx.restore();
      ctx.restore();

      // Fixed studio lighting: anisotropic chrome highlights, audio-reactive but subtle.
      ctx.save();
      ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.arc(cx, cy, labelR, 0, Math.PI * 2, true); ctx.clip('evenodd');
      const drift = Math.sin(s.time * 0.35) * 0.06 + f.bass * 0.08;
      const shine = 0.34 + f.level * 0.16 + f.bass * 0.12;
      ctx.globalCompositeOperation = 'multiply';
      wedge(ctx, -Math.PI * 0.25 + drift + Math.PI / 2, 0.7, (al) => `rgba(40, 44, 52, ${al})`, 0.55);
      wedge(ctx, -Math.PI * 0.25 + drift - Math.PI / 2, 0.7, (al) => `rgba(40, 44, 52, ${al})`, 0.55);
      ctx.globalCompositeOperation = 'screen';
      wedge(ctx, -Math.PI * 0.25 + drift, 0.42, (al) => `rgba(255, 255, 255, ${al})`, shine);
      wedge(ctx, Math.PI * 0.75 + drift, 0.42, (al) => `rgba(236, 242, 255, ${al})`, shine * 0.8);
      ctx.restore();

      // Chrome label ring and spindle.
      ctx.save();
      const ring = ctx.createLinearGradient(cx - labelR, cy - labelR, cx + labelR, cy + labelR);
      ring.addColorStop(0, '#ffffff'); ring.addColorStop(0.45, '#7b8189'); ring.addColorStop(0.55, '#d4d8dd'); ring.addColorStop(1, '#5d6269');
      ctx.strokeStyle = ring; ctx.lineWidth = Math.max(2, R * 0.018);
      ctx.beginPath(); ctx.arc(cx, cy, labelR + ctx.lineWidth / 2, 0, Math.PI * 2); ctx.stroke();
      const hole = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * 0.03);
      hole.addColorStop(0, '#050506'); hole.addColorStop(0.7, '#1d1f23'); hole.addColorStop(1, '#bfc4ca');
      ctx.fillStyle = hole; ctx.beginPath(); ctx.arc(cx, cy, R * 0.03, 0, Math.PI * 2); ctx.fill();
      ctx.restore();

      // Text block.
      const tx = shape === 'wide' ? w * 0.6 : safe.x;
      const tw = shape === 'wide' ? safe.x + safe.w - tx : safe.w;
      const bottom = safe.y + safe.h;
      const titleSize = (shape === 'tall' ? 96 : shape === 'square' ? 70 : 84) * u;
      const lineGap = titleSize * 0.3;
      const timeSize = 30 * u;
      const artistSize = titleSize * 0.46;
      const blockH = titleSize + lineGap + artistSize + 46 * u + timeSize * 2;
      const top = shape === 'wide' ? h / 2 - blockH / 2 : bottom - blockH;

      ctx.textBaseline = 'top'; ctx.textAlign = 'left';
      const title = fit(ctx, s.title, 700, titleSize, SANS, tw, titleSize * 0.5);
      const chrome = ctx.createLinearGradient(0, top, 0, top + title.size);
      chrome.addColorStop(0, '#ffffff'); chrome.addColorStop(0.55, '#b5bbc2'); chrome.addColorStop(1, '#eef0f2');
      ctx.fillStyle = chrome; ctx.fillText(title.text, tx, top);
      const artist = fit(ctx, s.artist, 500, artistSize, SANS, tw, artistSize * 0.6);
      ctx.fillStyle = 'rgba(228, 232, 237, 0.72)'; ctx.fillText(artist.text, tx, top + title.size + lineGap);

      const barY = top + title.size + lineGap + artistSize + 40 * u;
      const p = Math.min(1, Math.max(0, s.time / a.duration));
      ctx.fillStyle = 'rgba(255, 255, 255, 0.14)'; roundRect(ctx, tx, barY, tw, 5 * u, 3 * u); ctx.fill();
      const bar = ctx.createLinearGradient(tx, 0, tx + tw, 0);
      bar.addColorStop(0, '#8d939a'); bar.addColorStop(0.5, '#ffffff'); bar.addColorStop(1, '#a3a9b0');
      ctx.fillStyle = bar; roundRect(ctx, tx, barY, Math.max(5 * u, tw * p), 5 * u, 3 * u); ctx.fill();
      ctx.fillStyle = '#f3f5f7'; ctx.shadowColor = 'rgba(255,255,255,0.6)'; ctx.shadowBlur = 12 * u;
      ctx.beginPath(); ctx.arc(tx + tw * p, barY + 2.5 * u, 9 * u, 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0;
      setFont(ctx, 500, timeSize, MONO);
      ctx.fillStyle = 'rgba(232, 235, 240, 0.85)';
      ctx.fillText(formatTime(s.time), tx, barY + 22 * u);
      ctx.textAlign = 'right'; ctx.fillStyle = 'rgba(232, 235, 240, 0.55)';
      ctx.fillText(formatDuration(a.duration), tx + tw, barY + 22 * u);
      ctx.textAlign = 'left';

      if (s.branding) {
        // Sits on the time row, between elapsed and total, so it never fights the chrome.
        setFont(ctx, 600, 22 * u, SANS); ctx.fillStyle = 'rgba(230, 234, 240, 0.6)'; ctx.textBaseline = 'top';
        spaced(ctx, BRAND_TEXT.toUpperCase(), tx + tw / 2, barY + 26 * u, 5 * u, 'center');
      }
      if (s.guides) drawGuides(ctx, w, h);
    },
  };
}

// ---------------------------------------------------------------- Frequency

function frequencyScene(w: number, h: number, a: SceneAssets): Scene {
  const shape = shapeOf(w, h);
  const u = Math.min(w, h) / 1080;
  const safe = safeZone(w, h);
  const CYAN = '#19e3ff';
  let spec: Rect, wave: Rect, text: Rect;
  if (shape === 'tall') {
    spec = { x: safe.x, y: h * 0.2, w: safe.w, h: h * 0.3 };
    wave = { x: safe.x, y: h * 0.555, w: safe.w, h: h * 0.07 };
    text = { x: safe.x, y: h * 0.655, w: safe.w, h: safe.y + safe.h - h * 0.655 };
  } else if (shape === 'square') {
    spec = { x: safe.x, y: h * 0.14, w: safe.w, h: h * 0.34 };
    wave = { x: safe.x, y: h * 0.53, w: safe.w, h: h * 0.08 };
    text = { x: safe.x, y: h * 0.655, w: safe.w, h: safe.y + safe.h - h * 0.655 };
  } else {
    spec = { x: w * 0.43, y: h * 0.14, w: safe.x + safe.w - w * 0.43, h: h * 0.5 };
    wave = { x: w * 0.43, y: h * 0.7, w: spec.w, h: h * 0.1 };
    text = { x: safe.x, y: h * 0.3, w: w * 0.43 - safe.x - 50 * u, h: h * 0.5 };
  }

  const bg = canvas(w, h);
  {
    const c = bg.getContext('2d')!;
    c.fillStyle = '#03060a'; c.fillRect(0, 0, w, h);
    const glow = c.createRadialGradient(spec.x + spec.w / 2, spec.y + spec.h / 2, 0, spec.x + spec.w / 2, spec.y + spec.h / 2, Math.max(w, h) * 0.7);
    glow.addColorStop(0, 'rgba(25, 227, 255, 0.10)'); glow.addColorStop(1, 'rgba(25, 227, 255, 0)');
    c.fillStyle = glow; c.fillRect(0, 0, w, h);
    const minor = 30 * u;
    c.lineWidth = Math.max(1, u);
    for (let x = 0; x < w; x += minor) { c.strokeStyle = Math.round(x / minor) % 5 === 0 ? 'rgba(25,227,255,0.075)' : 'rgba(25,227,255,0.03)'; c.beginPath(); c.moveTo(x + 0.5, 0); c.lineTo(x + 0.5, h); c.stroke(); }
    for (let y = 0; y < h; y += minor) { c.strokeStyle = Math.round(y / minor) % 5 === 0 ? 'rgba(25,227,255,0.075)' : 'rgba(25,227,255,0.03)'; c.beginPath(); c.moveTo(0, y + 0.5); c.lineTo(w, y + 0.5); c.stroke(); }
    c.fillStyle = 'rgba(0,0,0,0.18)';
    for (let y = 0; y < h; y += 4 * u) c.fillRect(0, y, w, Math.max(1, 1.5 * u));
    const vig = c.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.75);
    vig.addColorStop(0, 'rgba(0,0,0,0)'); vig.addColorStop(1, 'rgba(0,0,0,0.7)');
    c.fillStyle = vig; c.fillRect(0, 0, w, h);
    // Panel frames with corner ticks.
    for (const r of [spec, wave]) {
      c.fillStyle = 'rgba(2, 12, 18, 0.72)'; c.fillRect(r.x, r.y, r.w, r.h);
      c.strokeStyle = 'rgba(25, 227, 255, 0.22)'; c.lineWidth = Math.max(1, 1.5 * u); c.strokeRect(r.x, r.y, r.w, r.h);
      c.strokeStyle = CYAN; c.lineWidth = Math.max(2, 3 * u);
      const k = 22 * u;
      for (const [x, y, dx, dy] of [[r.x, r.y, 1, 1], [r.x + r.w, r.y, -1, 1], [r.x, r.y + r.h, 1, -1], [r.x + r.w, r.y + r.h, -1, -1]]) {
        c.beginPath(); c.moveTo(x + dx * k, y); c.lineTo(x, y); c.lineTo(x, y + dy * k); c.stroke();
      }
    }
    c.strokeStyle = 'rgba(25, 227, 255, 0.09)'; c.lineWidth = Math.max(1, u);
    for (let i = 1; i < 4; i++) { const y = spec.y + (spec.h * i) / 4; c.beginPath(); c.moveTo(spec.x, y); c.lineTo(spec.x + spec.w, y); c.stroke(); }
    // Frequency axis.
    setFont(c, 500, 17 * u, MONO); c.fillStyle = 'rgba(160, 240, 255, 0.5)'; c.textBaseline = 'top'; c.textAlign = 'center';
    const lo = 32, hi = Math.min(16000, a.sampleRate / 2 - 1);
    for (const [f, label] of [[50, '50'], [100, '100'], [500, '500'], [1000, '1k'], [5000, '5k'], [10000, '10k']] as const) {
      if (f > hi) continue;
      const x = spec.x + (Math.log(f / lo) / Math.log(hi / lo)) * spec.w;
      c.strokeStyle = 'rgba(25, 227, 255, 0.12)'; c.beginPath(); c.moveTo(x, spec.y); c.lineTo(x, spec.y + spec.h); c.stroke();
      c.fillText(label, x, spec.y + spec.h + 10 * u);
    }
    c.textAlign = 'left';
    // Static waveform overview (real peaks of the whole song).
  }

  const drawWave = (c: CanvasRenderingContext2D, s: SceneState) => {
    const n = a.peaks.length;
    const bw = wave.w / n;
    const mid = wave.y + wave.h / 2;
    const p = s.time / a.duration;
    const cs = (s.clipStart / a.duration) * wave.w + wave.x, ce = (s.clipEnd / a.duration) * wave.w + wave.x;
    c.fillStyle = 'rgba(25, 227, 255, 0.07)'; c.fillRect(cs, wave.y, ce - cs, wave.h);
    for (let i = 0; i < n; i++) {
      const v = Math.max(0.04, a.peaks[i]) * wave.h * 0.42;
      const played = i / n <= p;
      c.fillStyle = played ? 'rgba(25, 227, 255, 0.92)' : 'rgba(25, 227, 255, 0.24)';
      c.fillRect(wave.x + i * bw, mid - v, Math.max(1, bw * 0.6), v * 2);
    }
    c.strokeStyle = 'rgba(160, 240, 255, 0.55)'; c.lineWidth = Math.max(1, 2 * u);
    for (const x of [cs, ce]) { c.beginPath(); c.moveTo(x, wave.y - 6 * u); c.lineTo(x, wave.y + wave.h + 6 * u); c.stroke(); }
    const px = wave.x + p * wave.w;
    c.save();
    c.shadowColor = CYAN; c.shadowBlur = 18 * u;
    c.fillStyle = '#eaffff'; c.fillRect(px - 1.5 * u, wave.y - 12 * u, 3 * u, wave.h + 24 * u);
    c.beginPath(); c.moveTo(px - 9 * u, wave.y - 22 * u); c.lineTo(px + 9 * u, wave.y - 22 * u); c.lineTo(px, wave.y - 10 * u); c.closePath(); c.fill();
    c.restore();
  };

  return {
    draw(ctx, s, f) {
      ctx.drawImage(bg, 0, 0);
      ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      // Header readouts.
      setFont(ctx, 500, 19 * u, MONO); ctx.fillStyle = 'rgba(160, 240, 255, 0.7)';
      ctx.fillText(`SPECTRUM ${BAND_COUNT}·BAND  L+R`, spec.x, spec.y - 16 * u);
      ctx.textAlign = 'right';
      ctx.fillText(`${Math.max(-90, f.db).toFixed(1)} dBFS  ${(a.sampleRate / 1000).toFixed(1)} kHz`, spec.x + spec.w, spec.y - 16 * u);
      ctx.textAlign = 'left';

      // Spectrum, mirrored around the centre line.
      const gap = Math.max(1, spec.w / BAND_COUNT * 0.28);
      const bw = spec.w / BAND_COUNT - gap;
      const cy = spec.y + spec.h / 2;
      const maxH = spec.h * 0.46;
      const grad = ctx.createLinearGradient(0, spec.y, 0, spec.y + spec.h);
      grad.addColorStop(0, 'rgba(25, 227, 255, 0.35)'); grad.addColorStop(0.5, '#c8fbff'); grad.addColorStop(1, 'rgba(25, 227, 255, 0.35)');
      for (let i = 0; i < BAND_COUNT; i++) {
        const x = spec.x + gap / 2 + i * (bw + gap);
        const v = Math.max(0.01, f.bands[i]) * maxH;
        ctx.fillStyle = 'rgba(25, 227, 255, 0.12)'; ctx.fillRect(x - gap / 2, cy - v - 4 * u, bw + gap, v * 2 + 8 * u);
        ctx.fillStyle = grad; ctx.fillRect(x, cy - v, bw, v * 2);
        const pk = f.peaks[i] * maxH + 6 * u;
        ctx.fillStyle = '#eaffff'; ctx.fillRect(x, cy - pk - 2 * u, bw, 2.5 * u); ctx.fillRect(x, cy + pk, bw, 2.5 * u);
      }
      // Oscilloscope trace from the real time-domain samples.
      ctx.save();
      ctx.strokeStyle = 'rgba(210, 252, 255, 0.75)'; ctx.lineWidth = Math.max(1.5, 2.5 * u); ctx.shadowColor = CYAN; ctx.shadowBlur = 10 * u;
      ctx.beginPath();
      for (let i = 0; i < WAVE_POINTS; i++) {
        const x = spec.x + (i / (WAVE_POINTS - 1)) * spec.w;
        const y = cy - Math.max(-1, Math.min(1, f.wave[i])) * spec.h * 0.38;
        if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
      }
      ctx.stroke();
      ctx.restore();

      drawWave(ctx, s);

      // Track info.
      const tall = shape !== 'wide';
      const titleSize = (tall ? (shape === 'tall' ? 74 : 58) : 70) * u;
      ctx.textBaseline = 'top';
      let y = text.y;
      setFont(ctx, 500, 20 * u, MONO); ctx.fillStyle = 'rgba(25, 227, 255, 0.8)';
      spaced(ctx, 'NOW PLAYING //', text.x, y, 4 * u);
      y += 40 * u;
      const title = fit(ctx, s.title.toUpperCase(), 600, titleSize, MONO, text.w, titleSize * 0.45);
      ctx.fillStyle = '#eaffff'; ctx.fillText(title.text, text.x, y);
      y += title.size * 1.22;
      const artist = fit(ctx, s.artist.toUpperCase(), 500, titleSize * 0.44, MONO, text.w, 18 * u);
      ctx.fillStyle = 'rgba(160, 240, 255, 0.72)'; ctx.fillText(artist.text, text.x, y);
      y += artist.size * 1.9;
      // Segmented progress.
      const segs = tall ? 60 : 40;
      const sw = text.w / segs;
      const p = Math.min(1, Math.max(0, s.time / a.duration));
      for (let i = 0; i < segs; i++) {
        const on = (i + 0.5) / segs <= p;
        ctx.fillStyle = on ? CYAN : 'rgba(25, 227, 255, 0.16)';
        ctx.fillRect(text.x + i * sw, y, sw * 0.62, 14 * u);
      }
      y += 34 * u;
      setFont(ctx, 600, 40 * u, MONO); ctx.fillStyle = '#eaffff';
      const el = formatTime(s.time);
      ctx.fillText(el, text.x, y);
      const elw = ctx.measureText(el).width;
      setFont(ctx, 500, 40 * u, MONO); ctx.fillStyle = 'rgba(160, 240, 255, 0.5)';
      ctx.fillText(` / ${formatDuration(a.duration)}`, text.x + elw, y);
      if (s.branding) {
        setFont(ctx, 500, 20 * u, MONO); ctx.fillStyle = 'rgba(25, 227, 255, 0.7)'; ctx.textAlign = 'left';
        spaced(ctx, BRAND_TEXT.toUpperCase(), safe.x, safe.y, 4 * u);
      }
      if (s.guides) drawGuides(ctx, w, h);
    },
  };
}

// ---------------------------------------------------------------- Artifact

function artifactScene(w: number, h: number, a: SceneAssets): Scene {
  const shape = shapeOf(w, h);
  const u = Math.min(w, h) / 1080;
  const safe = safeZone(w, h);
  const S = shape === 'tall' ? Math.min(w * 0.74, safe.w) : shape === 'square' ? w * 0.52 : h * 0.66;
  const ax = shape === 'wide' ? w * 0.09 : (shape === 'tall' ? safe.x + (safe.w - S) / 2 : (w - S) / 2);
  const ay = shape === 'tall' ? h * 0.17 : shape === 'square' ? h * 0.09 : (h - S) / 2;

  const grain = canvas(256, 256);
  {
    const c = grain.getContext('2d')!;
    const img = c.createImageData(256, 256);
    const rand = rng(99);
    for (let i = 0; i < img.data.length; i += 4) { const v = rand() * 255; img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255; }
    c.putImageData(img, 0, 0);
  }
  let grainPattern: CanvasPattern | null = null;

  return {
    draw(ctx, s, f) {
      const t = s.time;
      ctx.fillStyle = a.palette.dark; ctx.fillRect(0, 0, w, h);
      // Backdrop: blurred cover, slow drift.
      const B = Math.max(w, h) * 1.45;
      if (a.blurred) {
        ctx.globalAlpha = 0.9;
        ctx.drawImage(a.blurred, (w - B) / 2 + Math.sin(t * 0.07) * w * 0.05, (h - B) / 2 + Math.cos(t * 0.053) * h * 0.04, B, B);
        ctx.globalAlpha = 1;
      }
      const shade = ctx.createLinearGradient(0, 0, 0, h);
      shade.addColorStop(0, 'rgba(0,0,0,0.25)'); shade.addColorStop(0.6, 'rgba(0,0,0,0.45)'); shade.addColorStop(1, 'rgba(0,0,0,0.78)');
      ctx.fillStyle = shade; ctx.fillRect(0, 0, w, h);
      // Light leak in the cover's accent colour, breathing with the audio.
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = 0.16 + f.level * 0.14;
      const lx = w * (0.5 + 0.35 * Math.sin(t * 0.11)), ly = h * (0.3 + 0.2 * Math.cos(t * 0.083));
      const leak = ctx.createRadialGradient(lx, ly, 0, lx, ly, Math.max(w, h) * 0.6);
      leak.addColorStop(0, a.palette.accent); leak.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = leak; ctx.fillRect(0, 0, w, h);
      ctx.restore();

      // Square artwork with soft shadow and slow cinematic push.
      const pulse = 1 + f.bass * 0.012;
      const size = S * pulse;
      const x = ax - (size - S) / 2, y = ay - (size - S) / 2;
      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.6)'; ctx.shadowBlur = 70 * u; ctx.shadowOffsetY = 34 * u;
      ctx.fillStyle = a.palette.dark; ctx.fillRect(x, y, size, size);
      ctx.restore();
      ctx.save();
      ctx.beginPath(); ctx.rect(x, y, size, size); ctx.clip();
      const zoom = 1.04 + 0.03 * Math.sin((t * Math.PI * 2) / 22);
      drawCover(ctx, a.cover, a.palette, x, y, size, zoom, Math.sin(t * 0.19) * size * 0.012, Math.cos(t * 0.15) * size * 0.01);
      const sheenX = x + ((t * 0.06) % 1.6 - 0.3) * size;
      const sheen = ctx.createLinearGradient(sheenX - size * 0.4, y, sheenX + size * 0.4, y + size);
      sheen.addColorStop(0, 'rgba(255,255,255,0)'); sheen.addColorStop(0.5, `rgba(255,255,255,${0.05 + f.level * 0.04})`); sheen.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = sheen; ctx.fillRect(x, y, size, size);
      ctx.restore();
      ctx.strokeStyle = 'rgba(255,255,255,0.14)'; ctx.lineWidth = Math.max(1, 1.5 * u); ctx.strokeRect(x, y, size, size);

      // Film grain.
      if (!grainPattern) grainPattern = ctx.createPattern(grain, 'repeat');
      if (grainPattern) {
        ctx.save();
        ctx.globalAlpha = 0.06;
        ctx.globalCompositeOperation = 'overlay';
        const frame = Math.floor(t * 24);
        ctx.translate((frame * 73) % 256, (frame * 151) % 256);
        ctx.fillStyle = grainPattern; ctx.fillRect(-256, -256, w + 512, h + 512);
        ctx.restore();
      }

      // Text.
      const wide = shape === 'wide';
      const tx = wide ? ax + S + w * 0.06 : safe.x;
      const tw = wide ? safe.x + safe.w - tx : safe.w;
      const center = !wide;
      const titleSize = (shape === 'tall' ? 80 : shape === 'square' ? 60 : 78) * u;
      const artistSize = titleSize * 0.5;
      const blockH = titleSize * 1.25 + artistSize * 1.8 + 30 * u + 44 * u;
      let ty = wide ? h / 2 - blockH / 2 : shape === 'tall' ? Math.max(ay + S + 70 * u, safe.y + safe.h - blockH - 10 * u) : ay + S + 44 * u;
      if (!wide) ty = Math.min(ty, safe.y + safe.h - blockH);
      const anchor = center ? tx + tw / 2 : tx;
      ctx.textAlign = center ? 'center' : 'left'; ctx.textBaseline = 'top';
      const title = fit(ctx, s.title, 700, titleSize, SANS, tw, titleSize * 0.5);
      ctx.fillStyle = a.palette.light; ctx.fillText(title.text, anchor, ty);
      ty += title.size * 1.25;
      const artist = fit(ctx, s.artist, 400, artistSize, SANS, tw, artistSize * 0.6);
      ctx.fillStyle = 'rgba(255,255,255,0.72)'; ctx.fillText(artist.text, anchor, ty);
      ty += artist.size * 1.8;
      const p = Math.min(1, Math.max(0, s.time / a.duration));
      const bw = center ? Math.min(tw, S) : tw;
      const bx = center ? tx + (tw - bw) / 2 : tx;
      ctx.fillStyle = 'rgba(255,255,255,0.2)'; ctx.fillRect(bx, ty, bw, 3 * u);
      ctx.fillStyle = a.palette.light; ctx.fillRect(bx, ty, bw * p, 3 * u);
      ty += 18 * u;
      setFont(ctx, 500, 26 * u, MONO);
      ctx.textAlign = 'left'; ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.fillText(formatTime(s.time), bx, ty);
      ctx.textAlign = 'right'; ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.fillText(formatDuration(a.duration), bx + bw, ty);
      if (s.branding) {
        setFont(ctx, 600, 22 * u, SANS); ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.textBaseline = 'top';
        spaced(ctx, BRAND_TEXT.toUpperCase(), center ? w / 2 : safe.x, safe.y, 6 * u, center ? 'center' : 'left');
      }
      ctx.textAlign = 'left';
      if (s.guides) drawGuides(ctx, w, h);
    },
  };
}

export function createScene(theme: ThemeId, w: number, h: number, assets: SceneAssets): Scene {
  if (theme === 'frequency') return frequencyScene(w, h, assets);
  if (theme === 'artifact') return artifactScene(w, h, assets);
  return chromaScene(w, h, assets);
}
