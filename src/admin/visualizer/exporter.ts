// Client-side MP4 export. Preferred path: WebCodecs (H.264 + AAC) muxed with
// mp4-muxer, rendered offline frame by frame from the decoded audio. Fallback:
// MediaRecorder when the browser can record MP4 directly (e.g. Safari).
// A WebM result is never produced or renamed: if no MP4 path exists we say so.
import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import type { Analyzer } from './analysis';
import type { Scene, SceneState } from './themes';

export const FPS = 30;
const AUDIO_RATE = 48000;
const AUDIO_BITRATE = 192_000;
const VIDEO_CODECS = ['avc1.640028', 'avc1.4d0028', 'avc1.42002a'];
const MR_AAC_TYPES = [
  'video/mp4;codecs="avc1.640028,mp4a.40.2"',
  'video/mp4;codecs="avc1.42E01E,mp4a.40.2"',
  'video/mp4;codecs=avc1,mp4a.40.2',
  'video/mp4;codecs="avc1,mp4a"',
];

const MR_H264_OPUS_TYPES = ['video/mp4;codecs="avc1.640028,opus"', 'video/mp4;codecs="avc1.42E01E,opus"', 'video/mp4;codecs=avc1,opus'];

export type AudioCodecChoice = 'aac' | 'opus' | 'browser';

export interface ExportPlan {
  method: 'webcodecs' | 'mediarecorder';
  width: number;
  height: number;
  audio: AudioCodecChoice;
  videoConfig?: VideoEncoderConfig;
  mimeType: string;
  /** Short human description, e.g. "MP4 · H.264 + AAC · 1080×1920". */
  label: string;
  /** Caveat to show before exporting, if any. */
  note?: string;
  realtime: boolean;
}

export interface PlanResult { plan: ExportPlan | null; reason?: string; reduced?: boolean }

const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);
const bitrateFor = (w: number, h: number) => Math.round(Math.min(10_000_000, Math.max(2_500_000, w * h * FPS * 0.12)));

async function findVideoConfig(width: number, height: number): Promise<VideoEncoderConfig | null> {
  if (typeof VideoEncoder === 'undefined') return null;
  for (const codec of VIDEO_CODECS) {
    const config: VideoEncoderConfig = { codec, width, height, bitrate: bitrateFor(width, height), framerate: FPS, avc: { format: 'avc' } };
    try {
      const support = await VideoEncoder.isConfigSupported(config);
      if (support.supported) return { ...config, ...(support.config || {}), avc: { format: 'avc' } };
    } catch { /* try the next profile */ }
  }
  return null;
}

async function audioEncoderSupports(codec: 'mp4a.40.2' | 'opus'): Promise<boolean> {
  if (typeof AudioEncoder === 'undefined' || typeof AudioData === 'undefined') return false;
  try {
    const support = await AudioEncoder.isConfigSupported({ codec, sampleRate: AUDIO_RATE, numberOfChannels: 2, bitrate: AUDIO_BITRATE });
    return !!support.supported;
  } catch { return false; }
}

const canRecordCanvas = () =>
  typeof MediaRecorder !== 'undefined' && typeof HTMLCanvasElement !== 'undefined' && 'captureStream' in HTMLCanvasElement.prototype
  && typeof AudioContext !== 'undefined';

function recorderType(types: string[]): string | null {
  if (!canRecordCanvas()) return null;
  for (const type of types) { try { if (MediaRecorder.isTypeSupported(type)) return type; } catch { /* ignore */ } }
  return null;
}

const dims = (w: number, h: number) => `${w}×${h}`;

/** Works out the best real-MP4 path this browser offers for the size. */
export async function planExport(width: number, height: number, preferReduced = false): Promise<PlanResult> {
  if (typeof window !== 'undefined' && !window.isSecureContext) return { plan: null, reason: 'Video export needs a secure (https) page.' };
  const scale = 720 / Math.min(width, height);
  const reducedSize = { w: even(width * scale), h: even(height * scale) };
  const sizes = preferReduced || scale >= 1 ? [reducedSize] : [{ w: width, h: height }, reducedSize];
  const aac = await audioEncoderSupports('mp4a.40.2');
  const opus = await audioEncoderSupports('opus');
  const mrAac = recorderType(MR_AAC_TYPES);
  const reducedNote = (w: number, h: number) => (w !== width || h !== height) && !preferReduced
    ? `This device can't encode ${dims(width, height)}, so the video is exported at ${dims(w, h)}.` : undefined;

  for (const { w, h } of sizes) {
    const config = await findVideoConfig(w, h);
    if (config && aac) {
      return { plan: { method: 'webcodecs', width: w, height: h, audio: 'aac', videoConfig: config, mimeType: 'video/mp4', label: `MP4 · H.264 + AAC · ${dims(w, h)}`, note: reducedNote(w, h), realtime: false }, reduced: w !== width };
    }
    if (mrAac) {
      return { plan: { method: 'mediarecorder', width: w, height: h, audio: 'aac', mimeType: mrAac, label: `MP4 · H.264 + AAC · ${dims(w, h)} (real-time)`, note: [reducedNote(w, h), 'Recording runs in real time — keep this tab open and visible until it finishes.'].filter(Boolean).join(' '), realtime: true }, reduced: w !== width };
    }
  }
  for (const { w, h } of sizes) {
    const config = await findVideoConfig(w, h);
    if (config && opus) {
      return { plan: { method: 'webcodecs', width: w, height: h, audio: 'opus', videoConfig: config, mimeType: 'video/mp4', label: `MP4 · H.264 + Opus · ${dims(w, h)}`, note: [reducedNote(w, h), 'This browser can\'t encode AAC audio, so the MP4 uses Opus audio. It plays in Chrome, Android, VLC and most upload pages, but Apple Photos/QuickTime and some apps may not play its sound. For H.264 + AAC, export from Safari or Chrome on Mac, Windows or Android.'].filter(Boolean).join(' '), realtime: false }, reduced: w !== width };
    }
  }
  const opusNote = 'Audio is Opus because this browser can\'t record AAC; Apple Photos/QuickTime may not play its sound.';
  const mrH264 = recorderType(MR_H264_OPUS_TYPES);
  if (mrH264) {
    const { w, h } = sizes[0];
    return { plan: { method: 'mediarecorder', width: w, height: h, audio: 'opus', mimeType: mrH264, label: `MP4 · H.264 + Opus · ${dims(w, h)} (real-time)`, note: `${opusNote} Recording runs in real time — keep this tab open and visible.`, realtime: true } };
  }
  const generic = recorderType(['video/mp4']);
  if (generic) {
    const { w, h } = sizes[sizes.length - 1];
    return { plan: { method: 'mediarecorder', width: w, height: h, audio: 'browser', mimeType: generic, label: `MP4 · ${dims(w, h)} (real-time, browser-chosen codecs)`, note: 'This browser picks its own MP4 codecs (it may use VP9 video), which some apps and phones can\'t play. For best compatibility export from a current Chrome, Edge or Safari. Recording runs in real time — keep this tab visible.', realtime: true } };
  }
  return { plan: null, reason: 'This browser can\'t create MP4 video on this device. Use a current version of Chrome, Edge or Safari (desktop or mobile) to export.' };
}

export interface ExportInput {
  plan: ExportPlan;
  buffer: AudioBuffer;
  start: number;
  end: number;
  makeScene: (w: number, h: number) => Scene;
  stateAt: (time: number) => SceneState;
  analyzer: Analyzer;
  signal: AbortSignal;
  onProgress: (stage: string, ratio: number) => void;
}

export interface ExportResult { blob: Blob; mimeType: string; width: number; height: number; duration: number; label: string }

const abortError = () => new DOMException('Export cancelled', 'AbortError');
const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** Renders the clip's audio at 48 kHz stereo with tiny fades so edges don't click. */
async function renderClipAudio(buffer: AudioBuffer, start: number, end: number): Promise<AudioBuffer> {
  const length = end - start;
  const frames = Math.max(1, Math.round(length * AUDIO_RATE));
  const ctx = new OfflineAudioContext(2, frames, AUDIO_RATE);
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const gain = ctx.createGain();
  const fadeIn = start > 0.05 ? 0.02 : 0;
  const fadeOut = end < buffer.duration - 0.05 ? Math.min(0.25, length / 4) : 0;
  gain.gain.setValueAtTime(fadeIn ? 0 : 1, 0);
  if (fadeIn) gain.gain.linearRampToValueAtTime(1, fadeIn);
  if (fadeOut) { gain.gain.setValueAtTime(1, length - fadeOut); gain.gain.linearRampToValueAtTime(0, length); }
  source.connect(gain).connect(ctx.destination);
  source.start(0, start, length);
  return ctx.startRendering();
}

async function exportWebCodecs(input: ExportInput): Promise<ExportResult> {
  const { plan, start, end, signal, onProgress } = input;
  const { width, height } = plan;
  const length = end - start;
  onProgress('Preparing audio', 0);
  const audio = await renderClipAudio(input.buffer, start, end);
  if (signal.aborted) throw abortError();

  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: { codec: 'avc', width, height, frameRate: FPS },
    audio: { codec: plan.audio === 'aac' ? 'aac' : 'opus', numberOfChannels: 2, sampleRate: AUDIO_RATE },
    fastStart: 'in-memory',
    firstTimestampBehavior: 'offset',
  });
  let failure: unknown = null;
  const video = new VideoEncoder({ output: (chunk, meta) => muxer.addVideoChunk(chunk, meta), error: (e) => { failure = e; } });
  const sound = new AudioEncoder({ output: (chunk, meta) => muxer.addAudioChunk(chunk, meta), error: (e) => { failure = e; } });
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  try {
    video.configure(plan.videoConfig!);
    sound.configure({ codec: plan.audio === 'aac' ? 'mp4a.40.2' : 'opus', sampleRate: AUDIO_RATE, numberOfChannels: 2, bitrate: AUDIO_BITRATE });

    // Audio track: the actual song samples for the clip.
    const left = audio.getChannelData(0), right = audio.getChannelData(audio.numberOfChannels > 1 ? 1 : 0);
    const block = 4800;
    for (let i = 0; i < audio.length; i += block) {
      const n = Math.min(block, audio.length - i);
      const data = new Float32Array(n * 2);
      data.set(left.subarray(i, i + n), 0);
      data.set(right.subarray(i, i + n), n);
      const chunk = new AudioData({ format: 'f32-planar', sampleRate: AUDIO_RATE, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round((i / AUDIO_RATE) * 1e6), data });
      sound.encode(chunk);
      chunk.close();
      if (failure) throw failure;
    }
    await sound.flush();
    if (failure) throw failure;

    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Canvas is unavailable');
    const scene = input.makeScene(width, height);
    input.analyzer.reset();
    const frames = Math.max(1, Math.round(length * FPS));
    const frameUs = 1e6 / FPS;
    for (let i = 0; i < frames; i++) {
      if (signal.aborted) throw abortError();
      if (failure) throw failure;
      const time = start + i / FPS;
      scene.draw(ctx, input.stateAt(time), input.analyzer.frame(time));
      const frame = new VideoFrame(canvas, { timestamp: Math.round(i * frameUs), duration: Math.round(frameUs) });
      video.encode(frame, { keyFrame: i % (FPS * 2) === 0 });
      frame.close();
      while (video.encodeQueueSize > 6) {
        if (signal.aborted) throw abortError();
        await new Promise((resolve) => setTimeout(resolve, 4));
      }
      if (i % 3 === 0) { onProgress('Rendering video', i / frames); await tick(); }
    }
    onProgress('Finishing MP4', 1);
    await video.flush();
    if (failure) throw failure;
    muxer.finalize();
    const blob = new Blob([target.buffer], { type: 'video/mp4' });
    return { blob, mimeType: 'video/mp4', width, height, duration: length, label: plan.label };
  } finally {
    for (const encoder of [video, sound]) { try { if (encoder.state !== 'closed') encoder.close(); } catch { /* already closed */ } }
    canvas.width = canvas.height = 0;
  }
}

async function exportRecorder(input: ExportInput): Promise<ExportResult> {
  const { plan, start, end, signal, onProgress } = input;
  const { width, height } = plan;
  const length = end - start;
  onProgress('Preparing audio', 0);
  const audio = await renderClipAudio(input.buffer, start, end);
  if (signal.aborted) throw abortError();

  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('Canvas is unavailable');
  const scene = input.makeScene(width, height);
  input.analyzer.reset();
  const draw = (time: number) => scene.draw(ctx, input.stateAt(time), input.analyzer.frame(time));
  draw(start);

  // A private AudioContext feeds the recorder only; nothing is played aloud.
  const actx = new AudioContext();
  const destination = actx.createMediaStreamDestination();
  const source = actx.createBufferSource();
  source.buffer = audio;
  source.connect(destination);
  const videoStream = (canvas as HTMLCanvasElement & { captureStream(fps?: number): MediaStream }).captureStream(FPS);
  const stream = new MediaStream([...videoStream.getVideoTracks(), ...destination.stream.getAudioTracks()]);
  const chunks: Blob[] = [];
  let recorder: MediaRecorder | null = null;
  let timer = 0;
  try {
    recorder = new MediaRecorder(stream, { mimeType: plan.mimeType, videoBitsPerSecond: bitrateFor(width, height), audioBitsPerSecond: AUDIO_BITRATE });
    recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
    const stopped = new Promise<void>((resolve, reject) => {
      recorder!.onstop = () => resolve();
      recorder!.onerror = (event) => reject((event as unknown as { error?: Error }).error || new Error('Recording failed'));
    });
    await actx.resume();
    recorder.start(500);
    const t0 = actx.currentTime + 0.15;
    source.start(t0);
    await new Promise<void>((resolve, reject) => {
      const loop = () => {
        if (signal.aborted) { reject(abortError()); return; }
        const elapsed = actx.currentTime - t0;
        draw(start + Math.max(0, Math.min(length, elapsed)));
        onProgress('Recording (real time)', Math.max(0, Math.min(1, elapsed / length)));
        if (elapsed >= length + 0.1) { resolve(); return; }
        timer = window.setTimeout(loop, 1000 / FPS / 2);
      };
      loop();
    });
    onProgress('Finishing MP4', 1);
    recorder.stop();
    await stopped;
    const type = recorder.mimeType || plan.mimeType;
    if (!type.toLowerCase().startsWith('video/mp4')) throw new Error(`This browser recorded ${type || 'an unknown format'} instead of MP4, so the export was discarded.`);
    return { blob: new Blob(chunks, { type: 'video/mp4' }), mimeType: type, width, height, duration: length, label: plan.label };
  } finally {
    clearTimeout(timer);
    try { if (recorder && recorder.state !== 'inactive') recorder.stop(); } catch { /* ignore */ }
    try { source.stop(); } catch { /* not started */ }
    stream.getTracks().forEach((track) => track.stop());
    videoStream.getTracks().forEach((track) => track.stop());
    void actx.close().catch(() => undefined);
    canvas.width = canvas.height = 0;
  }
}

export function runExport(input: ExportInput): Promise<ExportResult> {
  return input.plan.method === 'webcodecs' ? exportWebCodecs(input) : exportRecorder(input);
}
