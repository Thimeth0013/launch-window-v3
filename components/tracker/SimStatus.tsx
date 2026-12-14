'use client';

import { useEffect, useState } from 'react';
import type { SimClock } from './simClock';
import { formatOffset } from './format';

/**
 * Shown only while the globe is off live time — the one reminder that what
 * you're looking at isn't "now", with a one-tap way back.
 */
export default function SimStatus({ clock, onOpenTime }: { clock: SimClock; onOpenTime: () => void }) {
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 500);
    return () => clearInterval(id);
  }, []);

  if (clock.isLive) return null;
  return (
    <div className="flex items-stretch border border-[#FF6B35]/50 bg-black/80 backdrop-blur-md">
      <button
        type="button"
        onClick={onOpenTime}
        className="px-3 py-1.5 font-mono text-[10px] uppercase tracking-widest text-[#FF6B35] tabular-nums"
      >
        Simulated {formatOffset(clock.offset)}
        {clock.rate !== 1 && <span className="text-zinc-400"> · {clock.rate}×</span>}
      </button>
      <button
        type="button"
        onClick={() => clock.goLive()}
        className="border-l border-[#FF6B35]/30 px-3 py-1.5 font-mono text-[10px] font-black uppercase tracking-widest text-white hover:bg-white/10"
      >
        Go live
      </button>
    </div>
  );
}
