'use client';

import { useEffect, useState } from 'react';
import { Rewind, Play, FastForward } from 'lucide-react';
import type { SimClock } from './simClock';
import { formatOffset, formatUtc } from './format';

const SLIDER_RANGE_MS = 24 * 60 * 60 * 1000;

const RATES = [
  { value: -600, label: '−600×', icon: Rewind },
  { value: 1, label: '1×', icon: Play },
  { value: 60, label: '60×', icon: FastForward },
  { value: 600, label: '600×', icon: FastForward },
];

/** Playback speed, a ±24 h scrubber, and a jump back to live time. */
export default function TimeControls({ clock }: { clock: SimClock }) {
  // The clock is mutable and advances every frame; re-read it a few times a second.
  // Starts at 0 on the server and first client render (no time shown), so the
  // server HTML never contains a timestamp the client would disagree with.
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 250);
    return () => clearInterval(id);
  }, []);

  const now = clock.now();
  const offset = clock.offset;
  const live = clock.isLive;

  return (
    <div className="w-full px-4 py-3">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <div className="truncate font-mono text-[11px] tabular-nums text-white">{tick ? formatUtc(now) : '—'}</div>
          <div className={`font-mono text-[9px] uppercase tracking-widest ${live ? 'text-emerald-300' : 'text-[#FF6B35]'}`}>
            {live ? 'Live' : `Simulated · ${formatOffset(offset)}`}
          </div>
        </div>
        <button
          type="button"
          onClick={() => clock.goLive()}
          disabled={live}
          className="shrink-0 border border-white/15 px-2.5 py-1.5 font-mono text-[10px] font-black uppercase tracking-widest text-white transition-colors hover:border-white/40 disabled:border-emerald-500/30 disabled:text-emerald-300/70"
        >
          {live ? '● Live' : 'Go live'}
        </button>
      </div>

      <div className="mt-2 flex items-center gap-2">
        <div className="flex shrink-0 gap-1" role="group" aria-label="Playback speed">
          {RATES.map((r) => {
            const Icon = r.icon;
            const active = clock.rate === r.value;
            return (
              <button
                key={r.value}
                type="button"
                onClick={() => clock.setRate(r.value)}
                aria-pressed={active}
                title={r.label}
                className={`flex items-center gap-1 px-1.5 py-1 font-mono text-[9px] tabular-nums transition-colors ${
                  active ? 'bg-white text-black font-black' : 'bg-white/5 text-zinc-400 hover:text-white'
                }`}
              >
                <Icon className="h-3 w-3" aria-hidden />
                <span className="hidden sm:inline">{r.label}</span>
              </button>
            );
          })}
        </div>
        <input
          type="range"
          min={-SLIDER_RANGE_MS}
          max={SLIDER_RANGE_MS}
          step={60_000}
          value={Math.max(-SLIDER_RANGE_MS, Math.min(SLIDER_RANGE_MS, offset))}
          onChange={(e) => clock.setOffset(Number(e.target.value))}
          aria-label="Time offset from now (±24 hours)"
          className="h-1 min-w-0 flex-1 cursor-pointer accent-[#FF6B35]"
        />
      </div>
    </div>
  );
}
