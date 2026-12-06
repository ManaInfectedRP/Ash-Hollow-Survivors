import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { sfx } from '../game/systems/Sfx';
import { deepIcon } from './deepIcons';
import { spellIcon } from './spellIcons';

export const fmtTime = (t: number) => {
  const s = Math.max(0, Math.floor(t));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};

export const fmtNum = (n: number) => Math.round(n).toLocaleString('en-US');

/** a 16px icon scaled up crisp: an Ash & Hollow atlas item, or 'spell:<id>' for a drawn spell icon */
export function Icon({ id, size = 32 }: { id: string; size?: number }) {
  const src = id.startsWith('spell:') ? spellIcon(id.slice(6)) : id.startsWith('deep:') ? deepIcon(id.slice(5)) : `assets/atlas/items/${id}.png`;
  return <img className="icon" src={src} width={size} height={size} alt="" draggable={false} />;
}

/** prestige stars */
export function Stars({ n }: { n?: number }) {
  if (!n) return null;
  return <span className="stars">{n > 3 ? `★${n}` : '★'.repeat(n)}</span>;
}

export function Pips({ level, max }: { level: number; max: number }) {
  return (
    <span className="pips">
      {Array.from({ length: max }, (_, i) => (
        <i key={i} className={i < level ? 'on' : ''} />
      ))}
    </span>
  );
}

// ------------------------------------------------------------------ paging

/** is the app laid out for a short screen (a phone held sideways)? fakeLandscape.ts sets the class */
function subscribeShort(cb: () => void) {
  const mo = new MutationObserver(cb);
  mo.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['class'],
  });
  return () => mo.disconnect();
}
export const useShort = () => useSyncExternalStore(subscribeShort, () => document.documentElement.classList.contains('short'));

/**
 * A page of cards at a time instead of a list to scroll: arrows either side (a swipe on touch), the
 * page number under it. Four cards a page on a phone held sideways, two rows of four on a big screen.
 * `reset` sends it back to the first page when it changes (a new tab, a new hero).
 */
export function Pager<T>({ items, render, className, reset, cols = 4, rows }: { items: T[]; render: (item: T) => ReactNode; className: string; reset?: unknown; cols?: number; rows?: number }) {
  const short = useShort();
  const per = cols * (rows ?? (short ? 1 : 2));
  const pages = Math.max(1, Math.ceil(items.length / per));
  const [page, setPage] = useState(0);
  useEffect(() => setPage(0), [reset]);
  const p = Math.min(page, pages - 1);
  const go = (d: number) => {
    if (pages < 2) return;
    setPage((p + d + pages) % pages);
    sfx.menu(true);
  };
  const swipe = useRef<number | null>(null);
  return (
    <div className="pager">
      <div className="pager-row">
        <button className="pager-arrow" disabled={pages < 2} onClick={() => go(-1)} aria-label="Previous page">
          ‹
        </button>
        <div
          className={className}
          style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
          onPointerDown={(e) => (swipe.current = e.pointerType === 'mouse' ? null : e.clientX)}
          onPointerUp={(e) => {
            if (swipe.current === null) return;
            const dx = e.clientX - swipe.current;
            swipe.current = null;
            if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1);
          }}
        >
          {items.slice(p * per, p * per + per).map(render)}
        </div>
        <button className="pager-arrow" disabled={pages < 2} onClick={() => go(1)} aria-label="Next page">
          ›
        </button>
      </div>
      {pages > 1 && (
        <div className="pager-dots" aria-label={`Page ${p + 1} of ${pages}`}>
          {Array.from({ length: pages }, (_, i) => (
            <button key={i} className={i === p ? 'on' : ''} onClick={() => (setPage(i), sfx.menu(true))} aria-label={`Page ${i + 1}`} />
          ))}
        </div>
      )}
    </div>
  );
}
