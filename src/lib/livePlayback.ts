export type PlaybackStatus = 'playing' | 'paused' | 'buffering' | 'ready' | 'error' | 'idle';

export function playbackStatus(state: { isPlaying: boolean; hasStartedPlayback: boolean; isReady: boolean; playbackError: boolean }): PlaybackStatus {
  if (state.playbackError) return 'error';
  if (state.isPlaying && (!state.isReady || !state.hasStartedPlayback)) return 'buffering';
  if (state.isPlaying && state.hasStartedPlayback) return 'playing';
  return state.hasStartedPlayback ? 'paused' : 'ready';
}

export const validSeconds = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined;

export function playbackProgress(position: unknown, duration: unknown) {
  const total = validSeconds(duration);
  const raw = validSeconds(position);
  const elapsed = raw === undefined ? undefined : total && total > 0 ? Math.min(raw, total) : raw;
  return { elapsed, total, percent: elapsed !== undefined && total && total > 0 ? 100 * elapsed / total : 0 };
}

export const playbackTime = (seconds: number | undefined) => {
  if (seconds === undefined) return '—';
  const n = Math.floor(seconds);
  return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`;
};

export const PRESENCE_INTERVAL_MS = 5000;
export const PRESENCE_STALE_MS = 45000;
