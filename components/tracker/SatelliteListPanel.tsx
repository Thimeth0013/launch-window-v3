'use client';

import { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { stateAt, type Orbiter } from '@/app/lib/satellites/orbit';
import { CATEGORY_LABELS, type SatCategory } from '@/app/lib/satellites/catalog';
import type { SimClock } from './simClock';
import type { ConstellationSat } from './constellation';
import { getLayer } from '@/app/lib/satellites/layers';

const CONSTELLATION_LIMIT = 50;

interface Props {
  /** Satellites after category/search filtering. */
  visible: Orbiter[];
  total: number;
  categories: SatCategory[];
  category: SatCategory | 'all';
  onCategory: (c: SatCategory | 'all') => void;
  search: string;
  onSearch: (q: string) => void;
  selectedId: string | null;
  onSelect: (id: string) => void;
  clock: SimClock;
  /** Search over every satellite layer that's on (Starlink, GPS…). */
  constellation?: {
    /** At least one layer is on. */
    loaded: boolean;
    matches: ConstellationSat[];
    onPick: (s: ConstellationSat) => void;
    onOpenLayers: () => void;
  };
}

/** Searchable, filterable list of tracked satellites with live altitude. */
export default function SatelliteListPanel({
  visible,
  total,
  categories,
  category,
  onCategory,
  search,
  onSearch,
  selectedId,
  onSelect,
  clock,
  constellation,
}: Props) {
  const searching = search.trim().length >= 2;
  const matches = constellation?.matches ?? [];
  // Live altitude for each row, refreshed once a second.
  const [alts, setAlts] = useState<Record<string, number>>({});
  useEffect(() => {
    const update = () => {
      const now = clock.now();
      const next: Record<string, number> = {};
      for (const o of visible) {
        const s = stateAt(o, now);
        if (s) next[o.sat.id] = s.altKm;
      }
      setAlts(next);
    };
    update();
    const id = setInterval(update, 1000);
    return () => clearInterval(id);
  }, [visible, clock]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="px-4 pt-3 pb-3">
        <div className="flex gap-2">
          <label className="flex min-w-0 flex-1 items-center gap-2 border border-white/10 bg-white/3 px-3 py-2 focus-within:border-white/30">
            <Search className="h-3.5 w-3.5 shrink-0 text-zinc-500" aria-hidden />
            <input
              type="search"
              value={search}
              onChange={(e) => onSearch(e.target.value)}
              placeholder="Name or NORAD id"
              className="min-w-0 flex-1 bg-transparent font-mono text-[16px] text-white placeholder:text-zinc-600 focus:outline-none md:text-[12px]"
            />
          </label>
          <select
            value={category}
            onChange={(e) => onCategory(e.target.value as SatCategory | 'all')}
            aria-label="Category"
            className="w-28 shrink-0 border border-white/10 bg-black px-2 font-mono text-[16px] text-zinc-300 md:text-[11px]"
          >
            <option value="all">All ({total})</option>
            {categories.map((c) => (
              <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>
            ))}
          </select>
        </div>
      </div>

      <ul className="min-h-0 flex-1 overflow-y-auto overscroll-contain border-t border-white/10">
        {visible.length === 0 && matches.length === 0 && (!searching || constellation?.loaded) && (
          <li className="px-4 py-6 text-center font-mono text-[11px] text-zinc-500">No satellites match.</li>
        )}
        {visible.map((o) => {
          const active = o.sat.id === selectedId;
          const alt = alts[o.sat.id];
          return (
            <li key={o.sat.id}>
              <button
                type="button"
                onClick={() => onSelect(o.sat.id)}
                aria-current={active ? 'true' : undefined}
                className={`flex w-full items-center gap-3 border-b border-white/5 px-4 py-2.5 text-left transition-colors ${
                  active ? 'bg-[#FF6B35]/10' : 'hover:bg-white/4 active:bg-white/4'
                }`}
              >
                <span className={`h-1.5 w-1.5 shrink-0 ${active ? 'bg-[#FF6B35]' : 'bg-[#18BBF7]/70'}`} aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className={`block truncate text-[13px] font-bold ${active ? 'text-[#FF6B35]' : 'text-white'}`}>
                    {o.sat.name}
                  </span>
                  <span className="block truncate font-mono text-[9px] uppercase tracking-widest text-zinc-500">
                    {CATEGORY_LABELS[o.sat.category]}
                  </span>
                </span>
                <span className="shrink-0 font-mono text-[10px] tabular-nums text-zinc-400">
                  {alt !== undefined ? `${Math.round(alt).toLocaleString('en-US')} km` : '—'}
                </span>
              </button>
            </li>
          );
        })}
        {/* Whole-constellation results */}
        {constellation && searching && matches.length > 0 && (
          <>
            <li className="sticky top-0 z-[1] border-b border-white/10 bg-[#0a0a0a] px-4 py-2 font-mono text-[9px] font-black uppercase tracking-[0.25em] text-zinc-400">
              Layers · {matches.length.toLocaleString('en-US')} match{matches.length === 1 ? '' : 'es'}
              {matches.length > CONSTELLATION_LIMIT && <span className="font-normal text-zinc-600"> · first {CONSTELLATION_LIMIT}</span>}
            </li>
            {matches.slice(0, CONSTELLATION_LIMIT).map((s) => (
              <li key={s.id}>
                <button
                  type="button"
                  onClick={() => constellation.onPick(s)}
                  className="flex w-full items-center gap-3 border-b border-white/5 px-4 py-2.5 text-left transition-colors hover:bg-white/4 active:bg-white/4"
                >
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: getLayer(s.layer)?.colour }} aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-bold text-white">{s.name}</span>
                    <span className="block font-mono text-[9px] uppercase tracking-widest text-zinc-500">
                      NORAD {s.id} · {getLayer(s.layer)?.label}
                    </span>
                  </span>
                  <span className="shrink-0 font-mono text-[9px] uppercase tracking-widest text-zinc-500">Track</span>
                </button>
              </li>
            ))}
          </>
        )}
        {constellation && searching && !constellation.loaded && (
          <li className="px-4 py-4">
            <p className="text-[12px] leading-relaxed text-zinc-400">
              Looking for a Starlink, GPS or other satellite? Turn on its layer to search all of them.
            </p>
            <button
              type="button"
              onClick={constellation.onOpenLayers}
              className="mt-2 border border-white/15 px-3 py-2 font-mono text-[10px] font-black uppercase tracking-widest text-white hover:border-white/40"
            >
              Open layers
            </button>
          </li>
        )}
      </ul>

    </div>
  );
}
