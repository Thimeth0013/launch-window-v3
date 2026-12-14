"use client";

import { useState } from 'react';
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
  const [shipsFilter, setShipsFilter] = useState<'active' | 'historical'>('active');
  const [boostersFilter, setBoostersFilter] = useState<'active' | 'historical'>('active');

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

  const tabs = [
    { id: 'timeline', label: 'Timeline' },
    { id: 'ships', label: 'Ships', count: orbiters.length },
    { id: 'boosters', label: 'Boosters', count: vehicles.length },
    { id: 'streams', label: 'Streams', count: liveStreams.length },
  ];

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

  const activeBoosters = vehicles.filter((v: any) => !isHistoricalStatus(v.status?.name || ''))
    .sort((a: any, b: any) => extractSerialNum(b.serial_number) - extractSerialNum(a.serial_number));

  const historicalBoosters = vehicles.filter((v: any) => isHistoricalStatus(v.status?.name || ''))
    .sort((a: any, b: any) => extractSerialNum(b.serial_number) - extractSerialNum(a.serial_number));

  const activeShips = orbiters.filter((o: any) => !isHistoricalStatus(o.status?.name || ''))
    .sort((a: any, b: any) => extractSerialNum(b.serial_number || b.name) - extractSerialNum(a.serial_number || a.name));

  const historicalShips = orbiters.filter((o: any) => isHistoricalStatus(o.status?.name || ''))
    .sort((a: any, b: any) => extractSerialNum(b.serial_number || b.name) - extractSerialNum(a.serial_number || a.name));

  return (
    <>
      {/* ====== HERO ====== */}
      <section className="mb-8 md:mb-12">
        <div className="flex items-center gap-3 mb-4">
          <span className="font-mono text-[10px] text-[#FF6B35] uppercase tracking-[0.5em]">
            Excitement Guaranteed
          </span>
        </div>
        <h1 className="text-5xl md:text-7xl lg:text-8xl font-black uppercase tracking-tighter mb-4 leading-[0.9]">
          Starship<span className="text-[#FF6B35]">.</span>
        </h1>
        <p className="font-mono text-[11px] md:text-xs text-zinc-500 uppercase tracking-[0.2em] max-w-5xl">
          Starbase, Tx //{' '}
          <span className="text-zinc-300">{vehicles.length}</span> boosters //{' '}
          <span className="text-zinc-300">{orbiters.length}</span> ships //{' '}
          <span className="text-zinc-300">{previous.launches.length}</span> previous launch{previous.launches.length === 1 ? '' : 'es'} //{' '}
          <span className="text-zinc-300">{upcoming.launches.length}</span> upcoming launch{upcoming.launches.length === 1 ? '' : 'es'}
        </p>
      </section>

      {/* ====== TABS NAVIGATION ====== */}
      {/* Phones: tabs as an even 2x2 grid and the filter as a full-width
          segmented control, instead of rows that wrap unevenly. */}
      <div className="flex flex-col gap-3 mb-8 border-b border-white/10 pb-4 md:flex-row md:flex-wrap md:items-center md:justify-between md:gap-4 md:mb-12">
        <div className="grid grid-cols-2 gap-2 md:flex md:flex-wrap md:gap-4">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as any)}
              aria-pressed={activeTab === tab.id}
              className={`font-mono text-[11px] uppercase tracking-[0.2em] px-4 py-3 md:py-2 transition-colors flex items-center justify-between md:justify-start gap-2 ${activeTab === tab.id
                ? 'bg-white text-black font-black'
                : 'text-zinc-500 hover:text-white bg-white/5 hover:bg-white/10'
                }`}
            >
              {tab.label}
              {tab.count !== undefined && tab.count > 0 && (
                <span className={`px-1.5 py-0.5 text-[9px] ${activeTab === tab.id ? 'bg-black text-white' : 'bg-white/10 text-white'}`}>
                  {tab.count}
                </span>
              )}
            </button>
          ))}
        </div>

        {/* Sub-filters (Visible only for Ships or Boosters) */}
        {(activeTab === 'ships' || activeTab === 'boosters') && (() => {
          const filter = activeTab === 'ships' ? shipsFilter : boostersFilter;
          const setFilter = activeTab === 'ships' ? setShipsFilter : setBoostersFilter;
          const activeClass = activeTab === 'ships' ? 'bg-[#18BBF7] text-black font-black' : 'bg-[#FF6B35] text-black font-black';
          const options = [
            { id: 'active' as const, short: 'Active', long: 'Active / Flight-Ready', on: activeClass },
            { id: 'historical' as const, short: 'Retired', long: 'Historical / Retired', on: 'bg-zinc-700 text-white font-black' },
          ];
          return (
            <div className="grid grid-cols-2 gap-1 p-1 bg-white/5 backdrop-blur md:flex md:gap-2 md:ml-auto">
              {options.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => setFilter(o.id)}
                  aria-pressed={filter === o.id}
                  className={`font-mono text-[10px] uppercase tracking-widest px-4 py-2.5 md:py-2 transition-colors ${filter === o.id ? o.on : 'text-zinc-400 hover:text-white'}`}
                >
                  <span className="md:hidden">{o.short}</span>
                  <span className="hidden md:inline">{o.long}</span>
                </button>
              ))}
            </div>
          );
        })()}
      </div>

      {/* ====== TAB CONTENT ====== */}

      {activeTab === 'timeline' && <StarshipTimeline items={allTimelineItems} />}

      {activeTab === 'streams' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 md:gap-6">
          {liveStreams.length > 0 ? (
            liveStreams.map((s: any, i: number) => (
              <StreamCard key={i} stream={s} />
            ))
          ) : (
            <div className="col-span-full py-20 text-center font-mono text-sm text-zinc-600 uppercase tracking-widest border border-dashed border-zinc-800">
              No active streams
            </div>
          )}
        </div>
      )}

      {activeTab === 'ships' && (
        <StarshipFleet
          key={`ships-${shipsFilter}`}
          kind="ship"
          items={shipsFilter === 'active' ? activeShips : historicalShips}
          emptyText={shipsFilter === 'active' ? 'No active ships found' : 'No historical ships found'}
        />
      )}

      {activeTab === 'boosters' && (
        <StarshipFleet
          key={`boosters-${boostersFilter}`}
          kind="booster"
          items={boostersFilter === 'active' ? activeBoosters : historicalBoosters}
          emptyText={boostersFilter === 'active' ? 'No active boosters found' : 'No historical boosters found'}
        />
      )}
    </>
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
      className="group relative block border-2 border-[#FF6B35]/30 active:border-[#FF6B35] hover:border-[#FF6B35] hover:shadow-[0_0_24px_rgba(255,107,53,0.18)] bg-black overflow-hidden transition-all"
    >
      {stream.image && (
        <div className="relative aspect-video overflow-hidden">
          <OptimizedImage
            src={stream.image}
            alt={stream.title}
            className="transition-transform duration-700 group-hover:scale-105"
          />
          <div className="absolute inset-0 bg-black/30 group-hover:bg-black/10 transition-colors" />
          <span className="absolute top-3 left-3 flex items-center gap-1.5 bg-[#FF0000] px-2 py-1 font-mono text-[9px] font-black tracking-widest uppercase text-white">
            <span className="relative flex w-1.5 h-1.5">
              <span className="absolute inline-flex w-full h-full bg-white opacity-75 animate-ping rounded-full" />
              <span className="relative inline-flex w-1.5 h-1.5 bg-white rounded-full" />
            </span>
            Live
          </span>
        </div>
      )}
      <div className="p-4">
        <h3 className="text-sm md:text-base font-bold uppercase tracking-tight line-clamp-2 mb-2 group-hover:text-[#FF6B35] transition-colors">
          {stream.title}
        </h3>
        {stream.description && (
          <p className="text-[11px] md:text-xs text-zinc-500 line-clamp-2 leading-relaxed">
            {stream.description}
          </p>
        )}
      </div>
    </a>
  );
}
