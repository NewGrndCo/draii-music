// Audio analysis computed directly from the decoded PCM of the selected song.
// The same code drives the live preview and the export, so what you see while
// previewing is exactly what gets rendered. Nothing here touches the public
// player's audio element, so no listen/ad events can fire.

const FFT_SIZE = 2048;
export const BAND_COUNT = 64;
export const WAVE_POINTS = 256;

export interface AnalysisFrame {
  /** Log-spaced spectrum, 0..1 per band (smoothed). */
  bands: Float32Array;
  /** Peak-hold per band, 0..1. */
  peaks: Float32Array;
  /** Time-domain samples around the playhead, -1..1. */
  wave: Float32Array;
  /** Smoothed loudness 0..1. */
  level: number;
  /** Smoothed low-frequency energy 0..1. */
  bass: number;
  /** Raw RMS in dBFS for readouts. */
  db: number;
}

const hann = (() => {
  const w = new Float32Array(FFT_SIZE);
  for (let i = 0; i < FFT_SIZE; i++) w[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (FFT_SIZE - 1)));
  return w;
})();

const bitReverse = (() => {
  const bits = Math.log2(FFT_SIZE);
  const table = new Uint32Array(FFT_SIZE);
  for (let i = 0; i < FFT_SIZE; i++) {
    let x = i, y = 0;
    for (let b = 0; b < bits; b++) { y = (y << 1) | (x & 1); x >>= 1; }
    table[i] = y;
  }
  return table;
})();

function fft(re: Float32Array, im: Float32Array) {
  const n = re.length;
  for (let i = 0; i < n; i++) {
    const j = bitReverse[i];
    if (j > i) {
      const tr = re[i]; re[i] = re[j]; re[j] = tr;
      const ti = im[i]; im[i] = im[j]; im[j] = ti;
    }
  }
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1;
    const step = (-2 * Math.PI) / size;
    for (let start = 0; start < n; start += size) {
      for (let k = 0; k < half; k++) {
        const angle = step * k;
        const wr = Math.cos(angle), wi = Math.sin(angle);
        const a = start + k, b = a + half;
        const xr = re[b] * wr - im[b] * wi;
        const xi = re[b] * wi + im[b] * wr;
        re[b] = re[a] - xr; im[b] = im[a] - xi;
        re[a] += xr; im[a] += xi;
      }
    }
  }
}

export interface Analyzer {
  frame(time: number): AnalysisFrame;
  reset(): void;
}

export function createAnalyzer(buffer: AudioBuffer): Analyzer {
  const channels: Float32Array[] = [];
  for (let c = 0; c < Math.min(2, buffer.numberOfChannels); c++) channels.push(buffer.getChannelData(c));
  const rate = buffer.sampleRate;
  const length = buffer.length;
  const re = new Float32Array(FFT_SIZE);
  const im = new Float32Array(FFT_SIZE);

  // Band edges, log-spaced 32 Hz .. 16 kHz.
  const lo = 32, hi = Math.min(16000, rate / 2 - 1);
  const edges = new Uint16Array(BAND_COUNT + 1);
  for (let b = 0; b <= BAND_COUNT; b++) {
    const f = lo * Math.pow(hi / lo, b / BAND_COUNT);
    edges[b] = Math.max(1, Math.min(FFT_SIZE / 2 - 1, Math.round((f / rate) * FFT_SIZE)));
  }

  const out: AnalysisFrame = {
    bands: new Float32Array(BAND_COUNT), peaks: new Float32Array(BAND_COUNT),
    wave: new Float32Array(WAVE_POINTS), level: 0, bass: 0, db: -90,
  };
  const raw = new Float32Array(BAND_COUNT);
  let lastTime = Number.NaN;

  const sample = (i: number) => {
    if (i < 0 || i >= length) return 0;
    let v = 0;
    for (const ch of channels) v += ch[i];
    return v / channels.length;
  };

  return {
    reset() { lastTime = Number.NaN; out.bands.fill(0); out.peaks.fill(0); out.level = 0; out.bass = 0; },
    frame(time: number) {
      const center = Math.floor(time * rate);
      const offset = center - FFT_SIZE / 2;
      let sumSq = 0;
      for (let i = 0; i < FFT_SIZE; i++) {
        const v = sample(offset + i);
        sumSq += v * v;
        re[i] = v * hann[i];
        im[i] = 0;
      }
      // Oscilloscope: 1024 samples centred on the playhead.
      const span = 1024;
      for (let i = 0; i < WAVE_POINTS; i++) out.wave[i] = sample(center - span / 2 + Math.floor((i / WAVE_POINTS) * span));

      fft(re, im);
      for (let b = 0; b < BAND_COUNT; b++) {
        const a = edges[b], z = Math.max(edges[b + 1], a + 1);
        let m = 0;
        for (let k = a; k < z; k++) m = Math.max(m, Math.hypot(re[k], im[k]));
        // Normalise: hann gain ~0.5, full-scale sine ~ FFT_SIZE/4.
        const db = 20 * Math.log10(m / (FFT_SIZE / 4) + 1e-9);
        // Gentle tilt so highs read on screen like a real analyser.
        const tilt = (b / BAND_COUNT) * 9;
        raw[b] = Math.min(1, Math.max(0, (db + tilt + 72) / 66));
      }
      const rms = Math.sqrt(sumSq / FFT_SIZE);
      out.db = 20 * Math.log10(rms + 1e-9);
      const levelNow = Math.min(1, Math.max(0, (out.db + 48) / 44));
      let bassNow = 0;
      for (let b = 0; b < 10; b++) bassNow += raw[b];
      bassNow /= 10;

      const dt = time - lastTime;
      const continuous = Number.isFinite(dt) && dt > 0 && dt < 0.5;
      const k = (tau: number) => continuous ? 1 - Math.exp(-dt / tau) : 1;
      const attack = k(0.03), release = k(0.18), peakFall = continuous ? dt * 0.6 : 1;
      for (let b = 0; b < BAND_COUNT; b++) {
        const prev = out.bands[b];
        const next = prev + (raw[b] - prev) * (raw[b] > prev ? attack : release);
        out.bands[b] = next;
        out.peaks[b] = Math.max(next, continuous ? out.peaks[b] - peakFall : next);
      }
      out.level += (levelNow - out.level) * (levelNow > out.level ? k(0.05) : k(0.25));
      out.bass += (bassNow - out.bass) * (bassNow > out.bass ? k(0.04) : k(0.2));
      lastTime = time;
      return out;
    },
  };
}

/** Whole-song peak envelope for the waveform overview (real samples, not generated). */
export function computePeaks(buffer: AudioBuffer, count = 720): Float32Array {
  const peaks = new Float32Array(count);
  const channels: Float32Array[] = [];
  for (let c = 0; c < Math.min(2, buffer.numberOfChannels); c++) channels.push(buffer.getChannelData(c));
  const per = buffer.length / count;
  let max = 0;
  for (let i = 0; i < count; i++) {
    const a = Math.floor(i * per), z = Math.min(buffer.length, Math.floor((i + 1) * per));
    let p = 0;
    // Stride keeps this fast for long songs while staying representative.
    const stride = Math.max(1, Math.floor((z - a) / 2048));
    for (const ch of channels) for (let j = a; j < z; j += stride) { const v = Math.abs(ch[j]); if (v > p) p = v; }
    peaks[i] = p;
    if (p > max) max = p;
  }
  if (max > 0) for (let i = 0; i < count; i++) peaks[i] /= max;
  return peaks;
}
