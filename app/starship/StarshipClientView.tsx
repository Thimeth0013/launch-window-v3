"use client";

import { memo, useDeferredValue, useMemo, useState, type ReactNode } from 'react';
import type { StarshipStream } from '@/app/lib/services/starshipService';
import OptimizedImage from '@/components/ui/OptimizedImage';
import StarshipTimeline from '@/components/sections/StarshipTimeline';
import StarshipFleet from '@/components/sections/StarshipFleet';

function extractSerialNum(str?: string) {
  if (!str) return 0;
  const match = str.match(/\d+/);
  return match ? parseInt(match[0], 10) : 0;
}

export default function StarshipClientView({ data }: { data: any }) {
  const [activeTab, setActiveTab] = useState<'timeline' | 'streams' | 'ships' | 'boosters'>('timeline');
  // The pill switches at once; the panel follows in a background render, so
  // a heavy tab (150 timeline cards) never makes the button feel stuck.
  const shownTab = useDeferredValue(activeTab);
  // Panels stay mounted once opened: switching back is just showing them,
  // not rebuilding every card and the timeline's scroll pin.
  const [visited, setVisited] = useState<ReadonlySet<string>>(() => new Set(['timeline']));
  if (!visited.has(shownTab)) setVisited(new Set(visited).add(shownTab));
  const panel = (id: string, node: ReactNode) =>
    visited.has(id) ? (
      <div key={id} hidden={shownTab !== id}>
        {node}
      </div>
    ) : null;

  // Derived once per data load. Tab clicks re-render this component; with
  // fresh arrays every render, the memoised panels (150 timeline cards, the
  // fleets) would all re-render on every click.
  const {
    liveStreams, vehicles, orbiters, upcoming, previous, allTimelineItems,
    activeBoosters, historicalBoosters, activeShips, historicalShips,
  } = useMemo(() => {
    const liveStreams = data.live_streams || [];
    const rawVehicles = (data.vehicles || []).filter((v: any) => !v.is_placeholder);
    const rawOrbiters = (data.orbiters || []).filter((o: any) => !o.is_placeholder);

    const vehicles: any[] = [];
    const orbiters: any[] = [...rawOrbiters];
    rawVehicles.forEach((v: any) => {
      const sn = (v.serial_number || v.name || '').toUpperCase();
      if (sn.startsWith('SN') || sn.startsWith('SHIP') || sn.includes('STARHOPPER') || sn.startsWith('MK')) {
        orbiters.push({
          ...v,
          name: v.name || v.serial_number,
          description: v.details || v.description,
          flights_count: v.flights,
          spacecraft_config: v.launcher_config || { name: 'Starship Prototype' },
        });
      } else {
        vehicles.push(v);
      }
    });
    const upcoming = data.upcoming || { launches: [], events: [] };
    const previous = data.previous || { launches: [], events: [] };

    const allTimelineItems = [
      ...upcoming.launches.map((l: any) => ({ ...l, date: l.net, _type: 'launch', _bucket: 'upcoming' })),
      ...upcoming.events.map((e: any) => ({ ...e, _type: 'event', _bucket: 'upcoming' })),
      ...previous.launches.map((l: any) => ({ ...l, date: l.net, _type: 'launch', _bucket: 'previous' })),
      ...previous.events.map((e: any) => ({ ...e, _type: 'event', _bucket: 'previous' })),
    ].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

    const isHistoricalStatus = (statusStr: string) => {
      const s = statusStr.toLowerCase();
      return s.includes('retired') || s.includes('destroyed') || s.includes('scrapped') || s.includes('lost') || s.includes('converted');
    };
    const bySerial = (a: any, b: any) => extractSerialNum(b.serial_number || b.name) - extractSerialNum(a.serial_number || a.name);

    return {
      liveStreams, vehicles, orbiters, upcoming, previous, allTimelineItems,
      activeBoosters: vehicles.filter((v: any) => !isHistoricalStatus(v.status?.name || '')).sort(bySerial),
      historicalBoosters: vehicles.filter((v: any) => isHistoricalStatus(v.status?.name || '')).sort(bySerial),
      activeShips: orbiters.filter((o: any) => !isHistoricalStatus(o.status?.name || '')).sort(bySerial),
      historicalShips: orbiters.filter((o: any) => isHistoricalStatus(o.status?.name || '')).sort(bySerial),
    };
  }, [data]);

  const tabs = [
    { id: 'timeline', label: 'Timeline' },
    { id: 'ships', label: 'Ships', count: orbiters.length },
    { id: 'boosters', label: 'Boosters', count: vehicles.length },
    { id: 'streams', label: 'Streams', count: liveStreams.length },
  ];

  return (
    <>
      {/* ====== HERO — title on the left, section tabs on the right ====== */}
      <section className="mb-8 flex flex-col gap-6 border-b border-white/10 pb-6 md:mb-12 md:gap-8 md:pb-8 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <span className="font-mono text-[11px] text-[#FF6B35] uppercase tracking-[0.18em]">Excitement Guaranteed</span>
          <h1 className="mt-4 mb-4 text-5xl font-semibold uppercase leading-[0.9] tracking-[-0.04em] md:text-7xl lg:text-8xl">
            Starship<span className="text-[#FF6B35]">.</span>
          </h1>
          <p className="max-w-5xl font-mono text-[11px] uppercase tracking-[0.14em] text-zinc-500 md:text-xs">
            <span className="text-zinc-300">{vehicles.length}</span> boosters //{' '}
            <span className="text-zinc-300">{orbiters.length}</span> ships //{' '}
            <span className="text-zinc-300">{previous.launches.length}</span> previous launch{previous.launches.length === 1 ? '' : 'es'} //{' '}
            <span className="text-zinc-300">{upcoming.launches.length}</span> upcoming launch{upcoming.launches.length === 1 ? '' : 'es'}
          </p>
        </div>

        {/* Phones: one row of separate pills (counts hidden — they're in the
            line under the title), scrolling sideways only on very narrow
            screens. md+: the same pills joined in one rounded track. */}
        <div
          role="group"
          aria-label="Section"
          className="no-scrollbar -mx-4 flex shrink-0 gap-1.5 overflow-x-auto px-4 md:mx-0 md:gap-1 md:self-start md:overflow-visible md:rounded-full md:border md:border-white/15 md:p-1 lg:self-auto"
        >
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as any)}
              aria-pressed={activeTab === tab.id}
              className={`flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-[13px] font-medium transition-colors duration-300 md:gap-2 md:px-4 md:py-2 md:text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF6B35] ${activeTab === tab.id
                ? 'border-white bg-white text-black'
                : 'border-white/15 text-zinc-400 hover:text-white md:border-transparent'
                }`}
            >
              {tab.label}
              {tab.count !== undefined && tab.count > 0 && (
                <span className={`hidden font-mono text-[11px] tabular-nums md:inline ${activeTab === tab.id ? 'text-black/50' : 'text-zinc-600'}`}>
                  {tab.count}
                </span>
              )}
            </button>
          ))}
        </div>
      </section>

      {/* ====== TAB CONTENT ====== */}

      {panel('timeline', <StarshipTimeline items={allTimelineItems} active={shownTab === 'timeline'} />)}

      {panel('streams', (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 lg:gap-5">
          {liveStreams.length > 0 ? (
            liveStreams.map((s: any, i: number) => (
              <StreamCard key={i} stream={s} />
            ))
          ) : (
            <div className="col-span-full border-t border-white/10 py-24 text-center text-lg text-zinc-400">
              No streams right now.
            </div>
          )}
        </div>
      ))}

      {panel('ships', <FleetGroups kind="ship" active={activeShips} retired={historicalShips} noun="ships" />)}

      {panel('boosters', <FleetGroups kind="booster" active={activeBoosters} retired={historicalBoosters} noun="boosters" />)}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Fleet — active vehicles first, then retired ones (no filter to flip) */
/* ------------------------------------------------------------------ */

const FleetGroups = memo(function FleetGroups({ kind, active, retired, noun }: { kind: 'ship' | 'booster'; active: unknown[]; retired: unknown[]; noun: string }) {
  if (active.length === 0 && retired.length === 0) {
    return <div className="border-t border-white/10 py-24 text-center text-lg text-zinc-400">No {noun} on file.</div>;
  }
  return (
    <div className="space-y-12 md:space-y-16">
      {active.length > 0 && (
        <section>
          <GroupHeading label="Active" count={active.length} />
          <StarshipFleet kind={kind} items={active} emptyText="" />
        </section>
      )}
      {retired.length > 0 && (
        <section>
          <GroupHeading label="Retired" count={retired.length} />
          <StarshipFleet kind={kind} items={retired} emptyText="" />
        </section>
      )}
    </div>
  );
});

function GroupHeading({ label, count }: { label: string; count: number }) {
  return (
    <h2 className="mb-4 flex items-baseline gap-3 text-lg font-semibold uppercase tracking-[-0.02em] text-white md:mb-6 md:text-2xl">
      {label}
      <span className="font-mono text-[11px] font-normal tabular-nums tracking-[0.12em] text-zinc-500">{count}</span>
    </h2>
  );
}

/* ------------------------------------------------------------------ */
/* Stream                                                              */
/* ------------------------------------------------------------------ */

function StreamCard({ stream }: { stream: StarshipStream }) {
  return (
    <a
      href={stream.url}
      target="_blank"
      rel="noopener noreferrer"
      className="group relative block overflow-hidden border border-white/10 bg-black transition-colors duration-300 hover:border-white/30"
    >
      {stream.image && (
        <div className="relative aspect-video overflow-hidden">
          <OptimizedImage
            src={stream.image}
            alt={stream.title}
            className=""
          />
          <div className="absolute inset-0 bg-black/30 group-hover:bg-black/10 transition-colors" />
          <span className="absolute top-3 left-3 flex items-center gap-1.5 bg-[#FF0000] px-2 py-1 font-mono text-[9px] font-semibold tracking-widest uppercase text-white">
            <span className="relative flex w-1.5 h-1.5">
              <span className="absolute inline-flex w-full h-full bg-white opacity-75 animate-ping rounded-full" />
              <span className="relative inline-flex w-1.5 h-1.5 bg-white rounded-full" />
            </span>
            Live
          </span>
        </div>
      )}
      <div className="p-3.5">
        <h3 className="mb-1.5 text-sm font-semibold uppercase leading-snug tracking-[-0.01em] text-balance transition-colors duration-300 group-hover:text-[#FF6B35] md:text-[15px]">
          {stream.title}
        </h3>
        {stream.description && (
          <p className="text-xs text-zinc-500 line-clamp-2 leading-relaxed">
            {stream.description}
          </p>
        )}
      </div>
    </a>
  );
}
