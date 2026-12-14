'use client';

import type { ReactNode } from 'react';

export interface MenuItem {
  id: string;
  label: string;
  /** One word for the phone menu bar. */
  short: string;
  icon: ReactNode;
  /** Highlighted: its window is open, or its layer is on. */
  active?: boolean;
  busy?: boolean;
  /** Small amber dot (e.g. a layer failed to load). */
  alert?: boolean;
  onClick: () => void;
}

/**
 * The tracker's only always-on chrome: a column of icon buttons on desktop
 * (labels on hover), a labelled bar on phones. Each opens a window or toggles
 * a layer.
 */
export default function TrackerMenu({ items }: { items: MenuItem[] }) {
  return (
    <nav
      aria-label="Tracker tools"
      className="flex gap-1 border border-white/10 bg-black/75 p-1 backdrop-blur-md md:flex-col"
    >
      {items.map((it) => (
        <button
          key={it.id}
          type="button"
          onClick={it.onClick}
          aria-label={it.label}
          aria-pressed={it.active}
          className={`group relative flex h-12 w-16 flex-col items-center justify-center gap-1 transition-colors md:h-10 md:w-10 ${
            it.active ? 'bg-white text-black' : 'text-zinc-300 hover:bg-white/10 hover:text-white'
          }`}
        >
          <span className={it.busy ? 'animate-pulse' : undefined}>{it.icon}</span>
          <span className="font-mono text-[8px] uppercase tracking-wider md:hidden">{it.short}</span>
          {it.alert && <span className="absolute top-1 right-1 h-1.5 w-1.5 bg-amber-400" aria-hidden />}
          {/* Desktop: label on hover/focus, to the right of the column */}
          <span
            aria-hidden
            className="pointer-events-none absolute left-full z-10 ml-2 hidden whitespace-nowrap border border-white/15 bg-black px-2 py-1 font-mono text-[9px] uppercase tracking-widest text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 md:block"
          >
            {it.label}
          </span>
        </button>
      ))}
    </nav>
  );
}

/** 3×3 dots — the constellation icon. */
export function ConstellationIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={className} fill="currentColor" aria-hidden>
      {[3, 8, 13].flatMap((y) => [3, 8, 13].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r={1.4} />))}
    </svg>
  );
}
