import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { Album } from '@/data/musicData';
import SmartCover from '@/components/shared/SmartCover';
import './coverFlow.css';

export default function ReleaseCoverFlow({ albums, active, select }: {
  albums: Album[];
  active: number;
  select: (index: number) => void;
}) {
  const pointer = useRef<{ id: number; x: number; y: number; dragging: boolean } | null>(null);
  const suppressClick = useRef(false);
  const [offset, setOffset] = useState(0);
  const keyboardMove = useRef(false);
  const currentCover = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!keyboardMove.current) return;
    keyboardMove.current = false;
    currentCover.current?.focus({ preventScroll: true });
  }, [active]);
  const move = (step: number) => select((active + step + albums.length) % albums.length);
  return (
    <section role="region" aria-label="Release artwork" className="release-flow">
      <div className="release-flow-stage"
        onKeyDown={(event) => {
          if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
          event.preventDefault();
          if (albums.length < 2) return;
          keyboardMove.current = true;
          move(event.key === 'ArrowLeft' ? -1 : 1);
        }}
        onClickCapture={(event) => {
          if (!suppressClick.current || event.detail === 0) return;
          event.stopPropagation();
          suppressClick.current = false;
        }}
        onPointerDown={(event) => {
          if (!event.isPrimary || event.button !== 0) return;
          suppressClick.current = false;
          if ((event.target as HTMLElement).closest('[data-flow-arrow]')) return;
          pointer.current = { id: event.pointerId, x: event.clientX, y: event.clientY, dragging: false };
        }}
        onPointerMove={(event) => {
          const start = pointer.current;
          if (!start || start.id !== event.pointerId) return;
          const x = event.clientX - start.x;
          if (!start.dragging && Math.abs(x) > 10 && Math.abs(x) > Math.abs(event.clientY - start.y)) {
            start.dragging = true;
            event.currentTarget.setPointerCapture(event.pointerId);
          }
          if (start.dragging) setOffset(Math.max(-70, Math.min(70, x * 0.4)));
        }}
        onPointerUp={(event) => {
          const start = pointer.current;
          if (start?.id !== event.pointerId) return;
          const dx = event.clientX - start.x;
          if (start.dragging) {
            suppressClick.current = true;
            if (Math.abs(dx) >= 36) move(dx < 0 ? 1 : -1);
          }
          pointer.current = null;
          setOffset(0);
        }}
        onPointerCancel={() => { pointer.current = null; setOffset(0); }}
        onPointerLeave={() => { if (!pointer.current?.dragging) pointer.current = null; }}>
        <div className="release-flow-deck" style={{ '--drag': `${offset}px` } as CSSProperties}>
          {albums.map((album, index) => {
            const offset = (index - active + albums.length) % albums.length;
            const distance = offset > albums.length / 2 ? offset - albums.length : offset;
            if (Math.abs(distance) > 3) return null;
            return <button type="button" key={album.id} ref={distance === 0 ? currentCover : undefined} onClick={() => select(index)}
              tabIndex={distance === 0 ? 0 : -1} aria-current={distance === 0 ? 'true' : undefined}
              aria-label={album.title} className="release-flow-cover"
              style={{
                '--side': Math.sign(distance), '--steps': Math.abs(distance),
                '--depth': 10 - Math.abs(distance),
              } as CSSProperties}>
              <SmartCover src={album.coverArt} priority={distance === 0} className="size-full rounded-[inherit] object-cover" />
            </button>;
          })}
        </div>
        {albums.length > 1 && ([-1, 1] as const).map((step) =>
          <button type="button" key={step} data-flow-arrow
            aria-label={step === -1 ? 'Previous release' : 'Next release'}
            onClick={() => move(step)}
            className={`release-flow-arrow ${step === -1 ? 'left-0' : 'right-0'}`}>
            {step === -1 ? <ChevronLeft size={20} /> : <ChevronRight size={20} />}
          </button>)}
      </div>
      {albums.length > 1 && <p className="pt-2 text-center text-xs text-white/60">Swipe to browse · {active + 1} of {albums.length}</p>}
    </section>
  );
}
