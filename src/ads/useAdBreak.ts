import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import type { SponsorAd } from './types';

function sessionId() {
  const fresh = crypto.randomUUID();
  try {
    const key = 'artist-ad-session';
    const raw = JSON.parse(sessionStorage.getItem(key) || 'null');
    if (typeof raw?.id === 'string' && Date.now() - raw.created < 6 * 3600_000) return raw.id as string;
    sessionStorage.setItem(key, JSON.stringify({ id: fresh, created: Date.now() }));
  } catch { /* In-memory session when storage is blocked */ }
  return fresh;
}

type Policy = { enabled: boolean; track_interval: number };
export function useAdBreak() {
  const [ad, setAd] = useState<SponsorAd | null>(null);
  const listener = useRef<string>();
  const pending = useRef<AbortController | null>(null);
  const continuation = useRef<(() => void) | null>(null);
  const completions = useRef(0);
  const policy = useRef<Policy>();
  const alive = useRef(false);

  useEffect(() => {
    alive.current = true;
    const controller = new AbortController();
    const refresh = () => {
      void supabase.functions.invoke<Policy>('advertisements', { body: { op: 'policy' }, signal: controller.signal })
        .then(({ data }) => { if (data && !controller.signal.aborted) policy.current = data; })
        .catch(() => {});
    };
    refresh();
    const timer = window.setInterval(refresh, 60_000);
    return () => {
      alive.current = false;
      controller.abort();
      pending.current?.abort();
      window.clearInterval(timer);
    };
  }, []);

  const cancelOffer = useCallback(() => pending.current?.abort(), []);
  const finish = useCallback(() => {
    const next = continuation.current;
    continuation.current = null;
    setAd(null);
    next?.();
  }, []);

  const onSongEnded = useCallback((fraction: number, next: () => void) => {
    if (fraction >= 0.8) completions.current += 1;
    if (fraction < 0.8 || !policy.current?.enabled || completions.current < policy.current.track_interval ||
        document.visibilityState !== 'visible' || document.body.dataset.audioSignupBlocked === 'true') {
      next();
      return;
    }
    const ctrl = new AbortController();
    pending.current = ctrl;
    const timeout = window.setTimeout(() => ctrl.abort('deadline'), 1600);
    listener.current ||= sessionId();
    const session = listener.current;
    void supabase.functions.invoke<{ ad: SponsorAd | null }>('advertisements', {
      body: { op: 'offer', session }, signal: ctrl.signal,
    }).then(({ data }) => {
      if (!alive.current || (ctrl.signal.aborted && ctrl.signal.reason !== 'deadline')) return;
      if (data?.ad && !ctrl.signal.aborted && document.visibilityState === 'visible' &&
          document.body.dataset.audioSignupBlocked !== 'true') {
        completions.current = 0;
        continuation.current = next;
        setAd(data.ad);
      } else next();
    }).catch(() => {
      if (alive.current && (!ctrl.signal.aborted || ctrl.signal.reason === 'deadline')) next();
    }).finally(() => {
      window.clearTimeout(timeout);
      if (pending.current === ctrl) pending.current = null;
    });
  }, []);

  return { ad, listener: listener.current, onSongEnded, finish, cancelOffer };
}
