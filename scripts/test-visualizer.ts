// Unit checks for Visualizer Studio helpers. Run: bun scripts/test-visualizer.ts
import assert from 'node:assert/strict';
import { applyPreset, clampClip, formatDuration, formatTime, parseTime, safeFileName } from '../src/admin/visualizer/clip';
import { BAND_COUNT, computePeaks, createAnalyzer } from '../src/admin/visualizer/analysis';

let passed = 0;
const test = (name: string, fn: () => void) => { fn(); passed++; console.log(`ok - ${name}`); };

test('formatTime floors elapsed, formatDuration rounds total', () => {
  assert.equal(formatTime(0), '0:00');
  assert.equal(formatTime(59.99), '0:59');
  assert.equal(formatTime(83.4), '1:23');
  assert.equal(formatTime(3725), '1:02:05');
  assert.equal(formatTime(Number.NaN), '0:00');
  assert.equal(formatDuration(224.6), '3:45');
});

test('parseTime accepts m:ss, seconds and decimals; rejects junk', () => {
  assert.equal(parseTime('1:23'), 83);
  assert.equal(parseTime('90'), 90);
  assert.equal(parseTime('0:12.5'), 12.5);
  assert.equal(parseTime('1:02:03'), 3723);
  assert.equal(parseTime('1:75'), null);
  assert.equal(parseTime('abc'), null);
  assert.equal(parseTime(''), null);
});

test('clampClip keeps clip inside the song with a 1s minimum', () => {
  assert.deepEqual(clampClip(-5, 400, 200), { start: 0, end: 200 });
  assert.deepEqual(clampClip(199.8, 199.9, 200), { start: 199, end: 200 });
  assert.deepEqual(clampClip(50, 40, 200), { start: 50, end: 51 });
  assert.deepEqual(clampClip(0, 0.4, 0.5), { start: 0, end: 0.5 });
  assert.deepEqual(clampClip(10, 20, 0), { start: 0, end: 0 });
});

test('presets 15/30/60/full clamp and shift near the end', () => {
  assert.deepEqual(applyPreset(15, 10, 200), { start: 10, end: 25 });
  assert.deepEqual(applyPreset(30, 190, 200), { start: 170, end: 200 });
  assert.deepEqual(applyPreset(60, 0, 45), { start: 0, end: 45 });
  assert.deepEqual(applyPreset('full', 80, 200), { start: 0, end: 200 });
});

test('safeFileName strips unsafe characters', () => {
  assert.equal(safeFileName('Draii Rynell', 'Southside (Outside)/?', 'Chroma', '9x16'), 'Draii Rynell - Southside Outside - Chroma - 9x16');
  assert.equal(safeFileName(null, ''), 'visualizer');
});

// Minimal AudioBuffer stand-in backed by real PCM samples.
const makeBuffer = (fn: (t: number) => number, seconds: number, rate = 44100) => {
  const data = new Float32Array(Math.round(seconds * rate));
  for (let i = 0; i < data.length; i++) data[i] = fn(i / rate);
  return { sampleRate: rate, length: data.length, duration: seconds, numberOfChannels: 1, getChannelData: () => data } as unknown as AudioBuffer;
};

test('analysis reacts to real audio: tone lights the right band, silence stays dark', () => {
  const buffer = makeBuffer((t) => (t < 1 ? 0 : 0.8 * Math.sin(2 * Math.PI * 1000 * t)), 2);
  const analyzer = createAnalyzer(buffer);
  const silent = analyzer.frame(0.5);
  assert.ok(silent.level < 0.01, `silence level ${silent.level}`);
  assert.ok(Math.max(...silent.bands) < 0.05, 'silence bands');
  analyzer.reset();
  const loud = analyzer.frame(1.5);
  assert.ok(loud.level > 0.6, `tone level ${loud.level}`);
  const peakBand = loud.bands.indexOf(Math.max(...loud.bands));
  const expected = Math.round((Math.log(1000 / 32) / Math.log(16000 / 32)) * BAND_COUNT);
  assert.ok(Math.abs(peakBand - expected) <= 1, `peak band ${peakBand} vs ${expected}`);
  assert.ok(Math.max(...loud.wave) > 0.7, 'oscilloscope carries real samples');
});

test('analysis is deterministic for the same timeline', () => {
  const buffer = makeBuffer((t) => 0.5 * Math.sin(2 * Math.PI * 220 * t) * (0.5 + 0.5 * Math.sin(t * 3)), 3);
  const run = () => { const a = createAnalyzer(buffer); let last = 0; for (let i = 0; i < 60; i++) last = a.frame(i / 30).level; return last; };
  assert.equal(run(), run());
});

test('peaks follow the real envelope', () => {
  const buffer = makeBuffer((t) => (t < 1 ? 0.1 : 0.9) * Math.sin(2 * Math.PI * 200 * t), 2);
  const peaks = computePeaks(buffer, 20);
  assert.ok(peaks[2] < 0.2 && peaks[15] > 0.95, `${peaks[2]} ${peaks[15]}`);
});

console.log(`\n${passed} passed`);
