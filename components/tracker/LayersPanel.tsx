'use client';

import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { SAT_LAYERS, type SatLayer } from '@/app/lib/satellites/layers';

export type LayerStatus =
  | { status: 'off'; count?: number; fetchedAt?: string }
  | { status: 'loading'; count?: number; fetchedAt?: string }
  /** `retryAt`: CelesTrak refused; when the server will ask it again (ISO). */
  | { status: 'error'; count?: number; fetchedAt?: string; retryAt?: string }
  | { status: 'on'; count: number; fetchedAt: string };

interface Props {
  state: Record<string, LayerStatus>;
  /** Per layer, satellites per CelesTrak group (once the layer has loaded). */
  groupCounts: Record<string, Record<string, number>>;
  /** Per layer, groups CelesTrak hasn't provided yet. */
  missingGroups: Record<string, string[]>;
  /** Per layer, groups switched off in the sub-filter. */
  hiddenGroups: Record<string, string[]>;
  onToggle: (id: string) => void;
  onToggleGroup: (layerId: string, group: string) => void;
  /** Show only these groups of the layer ('all' = clear the sub-filter). */
  onShowOnly: (layerId: string, groups: string[] | 'all') => void;
  onAllOff: () => void;
}

const fmt = (n: number) => n.toLocaleString('en-US');

const utcTime = (iso: string) => `${iso.slice(11, 16)} UTC`;

/**
 * The layer ledger: every kind of satellite, its colour on the globe, and how
 * many there are. Each row switches its layer on or off. Layers made of
 * several CelesTrak groups (OneWeb, Kuiper, Qianfan…) expand into a
 * sub-filter; the groups share the layer's colour.
 */
export default function LayersPanel({
  state,
  groupCounts,
  missingGroups,
  hiddenGroups,
  onToggle,
  onToggleGroup,
  onShowOnly,
  onAllOff,
}: Props) {
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const anyOn = SAT_LAYERS.some((l) => state[l.id]?.status === 'on');
  const fetched = SAT_LAYERS.map((l) => state[l.id]?.fetchedAt).filter((d): d is string => Boolean(d)).sort()[0];
  const toggleExpanded = (id: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <div className="flex min-h-0 flex-col">
      <ul className="min-h-0 overflow-y-auto py-1">
        {SAT_LAYERS.map((layer) => {
          const s = state[layer.id] ?? { status: 'off' };
          const on = s.status === 'on';
          const hasGroups = layer.groups.length > 1;
          const open = hasGroups && expanded.has(layer.id);
          const hidden = hiddenGroups[layer.id] ?? [];
          const counts = groupCounts[layer.id];
          const shown = s.count !== undefined && counts ? s.count - hidden.reduce((n, g) => n + (counts[g] ?? 0), 0) : s.count;
          return (
            <li key={layer.id} className={open ? 'bg-white/[0.03]' : undefined}>
              <div className="flex items-stretch">
                <button
                  type="button"
                  role="switch"
                  aria-checked={on}
                  onClick={() => onToggle(layer.id)}
                  disabled={s.status === 'loading'}
                  className={`group flex min-w-0 flex-1 items-center gap-3 py-2.5 pr-2 pl-4 text-left transition-colors hover:bg-white/5 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#18BBF7] disabled:cursor-wait ${
                    on ? '' : 'opacity-70 hover:opacity-100'
                  }`}
                >
                  {/* Swatch carries the colour; filled when the layer is on */}
                  <span
                    aria-hidden
                    className={`h-3 w-3 shrink-0 rounded-full border-2 ${s.status === 'loading' ? 'animate-pulse' : ''}`}
                    style={{ borderColor: layer.colour, backgroundColor: on ? layer.colour : 'transparent' }}
                  />
                  {/* Name, then the full description (wrapped, never truncated).
                      Nothing changes on hover: swapping text changed the row's
                      height under the pointer and made the list stutter. */}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-semibold text-white">{layer.label}</span>
                    <span className="block text-[11px] leading-snug text-zinc-500">{layer.description}</span>
                  </span>
                  <span className="shrink-0 text-right font-mono text-[11px] tabular-nums text-zinc-300">
                    {s.status === 'loading' ? (
                      <span className="text-zinc-500">Loading…</span>
                    ) : s.status === 'error' ? (
                      <span className="block text-amber-300">
                        {s.retryAt ? (
                          <>
                            Limited by CelesTrak
                            <span className="block text-[10px] text-zinc-500">back ~{utcTime(s.retryAt)}</span>
                          </>
                        ) : (
                          'Failed · retry'
                        )}
                      </span>
                    ) : shown !== undefined ? (
                      <>
                        {fmt(shown)}
                        {shown !== s.count && <span className="block text-[9px] text-zinc-500">of {fmt(s.count!)}</span>}
                      </>
                    ) : (
                      <span className="text-zinc-600">—</span>
                    )}
                  </span>
                  {/* Switch */}
                  <span
                    aria-hidden
                    className={`relative h-4 w-7 shrink-0 border transition-colors ${on ? 'border-white bg-white' : 'border-white/25 bg-transparent'}`}
                  >
                    <span
                      className={`absolute top-0.5 h-2.5 w-2.5 transition-[left] motion-reduce:transition-none ${on ? 'left-3.5 bg-black' : 'left-0.5 bg-white/50'}`}
                    />
                  </span>
                </button>
                {/* Same width either way, so every row's switch lines up. */}
                {!hasGroups && <span aria-hidden className="w-9 shrink-0" />}
                {hasGroups && (
                  <button
                    type="button"
                    onClick={() => toggleExpanded(layer.id)}
                    aria-expanded={open}
                    aria-controls={`layer-groups-${layer.id}`}
                    aria-label={`${open ? 'Hide' : 'Show'} ${layer.label} filter`}
                    className="flex w-9 shrink-0 items-center justify-center text-zinc-500 transition-colors hover:bg-white/5 hover:text-white focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#18BBF7]"
                  >
                    <ChevronDown
                      className={`h-4 w-4 transition-transform motion-reduce:transition-none ${open ? 'rotate-180' : ''}`}
                    />
                    {hidden.length > 0 && !open && (
                      <span className="sr-only">
                        {hidden.length} filtered out
                      </span>
                    )}
                  </button>
                )}
              </div>
              {open && (
                <GroupFilter
                  layer={layer}
                  counts={counts}
                  missing={missingGroups[layer.id] ?? []}
                  hidden={hidden}
                  onToggleGroup={(g) => onToggleGroup(layer.id, g)}
                  onShowOnly={(gs) => onShowOnly(layer.id, gs)}
                />
              )}
            </li>
          );
        })}
      </ul>

      <div className="shrink-0 border-t border-white/10 px-4 py-3">
        <div className="flex items-center justify-between gap-3">
          <p className="text-[11px] leading-relaxed text-zinc-500">
            Orbits: CelesTrak{fetched ? ` · updated ${fetched.slice(0, 16).replace('T', ' ')} UTC` : ''}
          </p>
          <button
            type="button"
            onClick={onAllOff}
            disabled={!anyOn}
            className="shrink-0 border border-white/15 px-2.5 py-1.5 font-mono text-[10px] uppercase tracking-widest text-zinc-300 transition-colors hover:border-white/50 hover:text-white disabled:opacity-30"
          >
            All off
          </button>
        </div>
      </div>
    </div>
  );
}

/** One layer's groups as checkboxes (in the layer's colour), with "only" shortcuts. */
function GroupFilter({
  layer,
  counts,
  missing,
  hidden,
  onToggleGroup,
  onShowOnly,
}: {
  layer: SatLayer;
  counts: Record<string, number> | undefined;
  missing: string[];
  hidden: string[];
  onToggleGroup: (group: string) => void;
  onShowOnly: (groups: string[] | 'all') => void;
}) {
  // Loaded, but from an older whole-layer copy without group tags.
  const untagged = counts !== undefined && Object.keys(counts).length === 0;
  return (
    <div id={`layer-groups-${layer.id}`} className="pb-2.5 pl-10 pr-4" style={{ colorScheme: 'dark' }}>
      <div className="flex items-center justify-between pb-1 font-mono text-[9px] uppercase tracking-[0.2em] text-zinc-500">
        <span>Show</span>
        <button
          type="button"
          onClick={() => onShowOnly('all')}
          disabled={hidden.length === 0}
          className="uppercase tracking-[0.2em] text-zinc-400 hover:text-white disabled:opacity-30"
        >
          All
        </button>
      </div>
      {untagged && (
        <p className="pb-1 text-[11px] leading-snug text-zinc-500">
          This copy has no breakdown yet — filters apply after the next CelesTrak refresh.
        </p>
      )}
      <ul>
        {layer.groups.map((g) => {
          const checked = !hidden.includes(g.id);
          const unavailable = missing.includes(g.id);
          return (
            <li key={g.id} className="group/row flex items-center gap-2 py-0.5">
              <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 py-0.5">
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => onToggleGroup(g.id)}
                  className="h-3.5 w-3.5 shrink-0 cursor-pointer"
                  style={{ accentColor: layer.colour }}
                />
                <span className={`min-w-0 flex-1 truncate text-[12px] ${checked ? 'text-zinc-200' : 'text-zinc-500'}`}>{g.label}</span>
                <span className="shrink-0 font-mono text-[10px] tabular-nums text-zinc-500">
                  {unavailable ? 'unavailable' : counts?.[g.id] !== undefined ? fmt(counts[g.id]) : counts ? '0' : '—'}
                </span>
              </label>
              <button
                type="button"
                onClick={() => onShowOnly([g.id])}
                aria-label={`Show only ${g.label}`}
                className="shrink-0 px-1 font-mono text-[9px] uppercase tracking-widest text-zinc-500 hover:text-white focus-visible:opacity-100 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover/row:opacity-100"
              >
                Only
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
