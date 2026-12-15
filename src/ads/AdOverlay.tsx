import { useCallback, useEffect, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { ArrowUpRight, Pause, Play, Radio, X } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { adFormats, SponsorAd } from './types';

type EventName = 'start' | 'progress' | 'click' | 'complete' | 'error' | 'dismissed';
type Counts = { played:number; qualified:number; visible:number; audible:number };

export default function AdOverlay({ ad, session, volume, onFinish }: {
  ad: SponsorAd; session: string; volume: number; onFinish: () => void;
}) {
  const media = useRef<HTMLMediaElement | null>(null);
  const [visual, setVisual] = useState<HTMLDivElement | null>(null);
  const [mediaMounted, setMediaMounted] = useState(false);
  const attachMedia = useCallback((el: HTMLMediaElement | null) => {
    media.current = el;
    setMediaMounted(!!el);
  }, []);
  const [position, setPosition] = useState(0);
  const [paused, setPaused] = useState(false);
  const [prompt, setPrompt] = useState(false);
  const [imageReady, setImageReady] = useState(!ad.image);
  const done = useRef(false);
  const started = useRef(false);
  const counts = useRef<Counts>({ played:0, qualified:0, visible:0, audible:0 });
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const finishCallback = useRef(onFinish);
  finishCallback.current = onFinish;

  const send = (event: EventName) => {
    const body = { op:'event', session, id:ad.id, event, ...counts.current };
    queue.current = queue.current.then(() => supabase.functions.invoke('advertisements', {
      body, signal: AbortSignal.timeout(3200),
    })).catch(() => {});
  };
  const finish = (reason: 'complete' | 'dismissed' | 'error') => {
    if (done.current) return;
    done.current = true;
    media.current?.pause();
    send(reason);
    finishCallback.current();
  };
  const begin = () => {
    if (started.current || done.current) return;
    started.current = true;
    send('start');
  };
  const requestPlay = () => {
    const el = media.current;
    if (!el || !imageReady) return;
    void el.play().then(() => { setPrompt(false); setPaused(false); }).catch(() => {
      if (!done.current && document.visibilityState === 'visible') setPrompt(true);
    });
  };

  useEffect(() => {
    if (media.current) media.current.volume = volume;
  }, [volume, mediaMounted]);

  useEffect(() => {
    if (!imageReady) {
      const timer = window.setTimeout(() => finish('error'), 6000);
      return () => window.clearTimeout(timer);
    }
    if (ad.media && mediaMounted) requestPlay();
    // Each delivery gets its own keyed overlay with one playback lifecycle.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [imageReady, mediaMounted]);

  useEffect(() => {
    if (!imageReady || !visual || (ad.media && !mediaMounted)) return;
    let last = performance.now();
    let lastMedia = (media.current?.currentTime || 0) * 1000;
    let sent = 0;
    let shown = false;
    let lastAdvance = last;
    const obs = new IntersectionObserver(([entry]) => { shown = entry.isIntersecting && entry.intersectionRatio >= 0.5; }, { threshold: [0, 0.5] });
    obs.observe(visual);
    const interval = window.setInterval(() => {
      const now = performance.now();
      const elapsed = Math.max(0, Math.min(400, now-last));
      last = now;
      const el = media.current;
      const visible = shown && document.visibilityState === 'visible';
      const played = counts.current;
      if (el) {
        const at = el.currentTime * 1000;
        const step = Math.max(0, Math.min(el.seeking ? 0 : at-lastMedia, elapsed));
        lastMedia = at;
        if (step > 0 && started.current) {
          lastAdvance = now;
          played.played += step;
          if (visible && (ad.format === 'video' || ad.format === 'audio_image')) played.visible += step;
          if (!el.muted && el.volume > 0) played.audible += step;
          if (ad.format === 'video' ? visible : !el.muted && el.volume > 0) played.qualified += step;
          setPosition(at);
        }
      } else if (visible && !paused) {
        begin();
        lastAdvance = now;
        played.played = Math.min(ad.duration * 1000, played.played + elapsed);
        played.qualified = played.visible = played.played;
        setPosition(played.played);
        if (played.played >= ad.duration * 1000) finish('complete');
      }
      if (!done.current && started.current && played.played - sent >= 1000) {
        sent = played.played;
        send('progress');
      }
      if (!done.current && now - lastAdvance > (paused || prompt || !visible ? 35000 : 8000)) finish('error');
    }, 100);
    const gate = () => {
      if (document.body.dataset.audioSignupBlocked === 'true') finish('dismissed');
    };
    document.addEventListener('audio-signup-gate-change', gate);
    return () => { obs.disconnect(); window.clearInterval(interval); document.removeEventListener('audio-signup-gate-change', gate); };
    // Telemetry is scoped to this keyed delivery.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [imageReady, mediaMounted, visual, paused, prompt]);

  const toggle = () => {
    if (!ad.media) { setPaused(!paused); return; }
    if (paused || prompt) requestPlay();
    else { media.current?.pause(); setPaused(true); }
  };
  const mediaProps = {
    src: ad.media || undefined,
    preload:'auto' as const,
    onPlaying: begin,
    onLoadedMetadata: () => {
      const time = media.current?.duration;
      if (!Number.isFinite(time) || Math.abs((time ?? 0)-ad.duration) > 1) finish('error');
    },
    onEnded: () => {
      const el = media.current;
      // Include the fractional tail after the last sampling tick, without permitting a seek to count.
      const full = Math.min(el?.duration ?? 0, ad.duration) * 1000;
      if (counts.current.played >= full-1000) counts.current.played = full;
      finish('complete');
    },
    onError: () => finish('error'),
  };
  const progress = Math.min(100, position / (ad.duration * 10));
  const remain = Math.max(0, Math.ceil(ad.duration - position / 1000));
  const sponsorUrl = ad.clickUrl && /^https:\/\//i.test(ad.clickUrl) ? ad.clickUrl : null;
  const image = ad.image ? <img src={ad.image} onLoad={() => setImageReady(true)} onError={() => finish('error')}
    alt={`${ad.sponsor} advertisement`} className="block w-full max-h-[42dvh] min-h-24 object-contain" /> : null;
  const targetProps = { target: '_blank', rel: 'noopener noreferrer sponsored', onClick: () => send('click') };

  return <Dialog.Root open onOpenChange={open => { if (!open) finish('dismissed'); }}>
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-[5000] bg-black/75 backdrop-blur-md" />
      <Dialog.Content onPointerDownOutside={e => e.preventDefault()}
        className="fixed z-[5001] left-1/2 top-1/2 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 max-h-[92dvh] overflow-auto rounded-3xl border border-white/15 bg-[#101014] text-white shadow-2xl focus:outline-none">
        <header className="flex justify-between items-center gap-3 px-5 py-3">
          <div>
            <div className="text-[10px] uppercase tracking-[.24em] font-medium text-violet-300">Advertisement · {adFormats[ad.format]}</div>
            <Dialog.Title className="text-lg font-semibold">{ad.sponsor}</Dialog.Title>
            <Dialog.Description className="text-sm text-white/65">{ad.title}</Dialog.Description>
          </div>
          <button type="button" aria-label="Dismiss advertisement" onClick={() => finish('dismissed')} className="rounded-full p-2 bg-white/10 hover:bg-white/20"><X size={18}/></button>
        </header>
        <div ref={setVisual} className="relative bg-[#1e1640] overflow-hidden">
          {ad.format === 'video' ? <video {...mediaProps} playsInline ref={attachMedia} className="w-full max-h-[42dvh] min-h-24 object-contain" />
            : image ? (sponsorUrl ? <a href={sponsorUrl} {...targetProps} aria-label={`Visit ${ad.sponsor} from ad artwork`}
                className="block focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-violet-300">{image}</a> : image)
            : <div className="grid place-items-center min-h-24 py-6 text-violet-200" aria-hidden><Radio size={44}/></div>}
          {ad.media && ad.format !== 'video' && <audio {...mediaProps} ref={attachMedia} />}
          <div role="progressbar" aria-label="Advertisement progress" aria-valuemin={0} aria-valuemax={100}
            aria-valuenow={Math.round(progress)} className="pointer-events-none absolute bottom-0 inset-x-0 h-1.5 bg-black/60">
            <div className="h-full bg-violet-400 transition-[width] duration-150" style={{ width: `${progress}%` }} />
          </div>
        </div>
        <footer className="flex gap-2 items-center flex-wrap px-5 py-3 text-sm">
          <button aria-label={paused || prompt ? 'Play advertisement' : 'Pause advertisement'} onClick={toggle} className="rounded-full p-2 bg-white/10 hover:bg-white/20">
            {paused || prompt ? <Play size={17}/> : <Pause size={17}/>}
          </button>
          <span className="text-white/70 tabular-nums">{prompt ? 'Tap play to start' : `${remain}s remaining`}</span>
          {sponsorUrl && <a href={sponsorUrl} {...targetProps} className="ml-auto flex items-center gap-1 rounded-full px-3 py-2 bg-violet-500/25 text-violet-100">
            Sponsor site <ArrowUpRight size={15}/>
          </a>}
        </footer>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}
