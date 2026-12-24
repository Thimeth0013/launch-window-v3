'use client';

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { ChevronLeft, Clock3, Radar, Rocket, Satellite } from 'lucide-react';
import { useServerTime } from '../../app/lib/hooks/useServerTime';
import type { Trajectory } from '../../app/lib/launch/trajectory';
import { makeOrbiter, type Orbiter } from '../../app/lib/satellites/orbit';
import { CATEGORY_LABELS, type SatCategory, type TrackedSatellite } from '../../app/lib/satellites/catalog';
import { Globe, type PickHit } from '../tracker/globe';
import { parseTleText, type ConstellationSat } from '../tracker/constellation';
import TrackerMenu, { ConstellationIcon, type MenuItem } from '../tracker/TrackerMenu';
import TrackerWindow from '../tracker/TrackerWindow';
import SimStatus from '../tracker/SimStatus';
import { SimClock } from '../tracker/simClock';
import { useObserver } from '../tracker/useObserver';
import TimeControls from '../tracker/TimeControls';
import SatelliteListPanel from '../tracker/SatelliteListPanel';
import SatelliteDetailPanel from '../tracker/SatelliteDetailPanel';
import AbovePanel from '../tracker/AbovePanel';

/**
 * /tracker — satellites propagated in the browser from N2YO TLEs.
 * Tap/click a satellite (or pick it from the list) to fly to it, follow it,
 * see its ground track, live numbers and when it's visible from you. The time
 * controls replay or fast-forward everything, including a launch trajectory.
 */
export default function SatelliteScene({
  satellites,
  trajectory = null,
}: {
  satellites: TrackedSatellite[];
  /** When set, the launch's modelled trajectory is drawn over the globe. */
  trajectory?: Trajectory | null;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const metRef = useRef<HTMLSpanElement>(null);
  const mobileMetRef = useRef<HTMLSpanElement>(null);
  const isDesktop = useIsDesktop();
  const globeRef = useRef<Globe | null>(null);

  const { getServerTime } = useServerTime();
  const [clock] = useState(() => new SimClock());
  useEffect(() => {
    clock.setLiveSource(() => getServerTime().getTime());
  }, [clock, getServerTime]);

  const [custom, setCustom] = useState<TrackedSatellite[]>([]);
  const orbiters = useMemo(
    () => [...satellites, ...custom].map(makeOrbiter).filter((o): o is Orbiter => o !== null),
    [satellites, custom]
  );

  // Tracked launch: start on the first payload it put in orbit, following it.
  const [selectedId, setSelectedId] = useState<string | null>(() =>
    trajectory?.mode === 'tracked' ? satellites.find((s) => s.category === 'launch')?.id ?? null : null
  );
  const [follow, setFollow] = useState(() => selectedId !== null);
  const [category, setCategory] = useState<SatCategory | 'all'>('all');
  const [search, setSearch] = useState('');
  const [hover, setHover] = useState<{ name: string; x: number; y: number } | null>(null);
  const [starlink, setStarlink] = useState<ConstellationState>({ status: 'off' });
  // Parsed once, reused when the layer is toggled back on.
  const starlinkRef = useRef<{ sats: ConstellationSat[]; fetchedAt: string } | null>(null);
  // Same list as state, so the search can render matches from it.
  const [starlinkSats, setStarlinkSats] = useState<ConstellationSat[] | null>(null);
  // One tool window at a time. 'auto' = nothing chosen yet: the launch window
  // starts open on desktop when there's a trajectory, everything else closed.
  const [win, setWin] = useState<WindowId | null | 'auto'>('auto');
  const activeWin: WindowId | null = win === 'auto' ? (trajectory && isDesktop ? 'launch' : null) : win;
  const toggleWin = (id: WindowId) => setWin(activeWin === id ? null : id);
  const closeWin = () => setWin(null);
  const { observer, status: geoStatus, locate } = useObserver();

  const select = useCallback((id: string | null) => {
    setSelectedId(id);
    setFollow(id !== null);
    // Phones: a window is a sheet over the globe — get it out of the way.
    if (id && !window.matchMedia(DESKTOP_QUERY).matches) setWin(null);
  }, []);

  // A Starlink picked on the globe or from the search becomes a tracked
  // satellite (its TLE is already here), so it gets an orbit, details and
  // passes like the rest.
  const trackConstellationSat = useCallback(
    (s: ConstellationSat) => {
      const fetchedAt = starlinkRef.current?.fetchedAt ?? new Date().toISOString();
      setCustom((prev) =>
        prev.some((x) => x.id === s.id)
          ? prev
          : [...prev, { id: s.id, name: s.name, category: 'starlink', line1: s.line1, line2: s.line2, fetchedAt }]
      );
      select(s.id);
    },
    [select]
  );

  const handlePick = useCallback(
    (hit: PickHit | null) => {
      if (!hit) return select(null);
      if (hit.kind === 'sat') return select(hit.id);
      trackConstellationSat(hit.sat);
    },
    [select, trackConstellationSat]
  );

  const toggleStarlink = useCallback(async () => {
    const globe = globeRef.current;
    if (!globe || starlink.status === 'loading') return;
    if (starlink.status === 'on') {
      globe.setConstellation(null);
      setStarlink((s) => ({ ...s, status: 'off' }));
      return;
    }
    if (starlinkRef.current) {
      const { sats, fetchedAt } = starlinkRef.current;
      globe.setConstellation(sats);
      setStarlink({ status: 'on', count: sats.length, fetchedAt });
      return;
    }
    setStarlink({ status: 'loading' });
    try {
      const r = await fetch('/api/satellites/constellation?group=starlink');
      if (!r.ok) throw new Error(String(r.status));
      const sats = parseTleText(await r.text());
      if (!sats.length) throw new Error('empty');
      const fetchedAt = r.headers.get('X-Fetched-At') ?? new Date().toISOString();
      starlinkRef.current = { sats, fetchedAt };
      setStarlinkSats(sats);
      globeRef.current?.setConstellation(sats);
      setStarlink({ status: 'on', count: sats.length, fetchedAt });
    } catch {
      setStarlink({ status: 'error' });
    }
  }, [starlink.status]);

  /* ── Globe lifecycle ───────────────────────────────────────────── */
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const globe = new Globe(container, {
      trajectory,
      clock,
      onHover: setHover,
      onPick: handlePick,
      onUserRotate: () => setFollow(false),
      metElements: () => [metRef.current, mobileMetRef.current],
    });
    globeRef.current = globe;
    return () => {
      globe.dispose();
      globeRef.current = null;
    };
    // The trajectory comes from the URL and is fixed for the page's lifetime.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => globeRef.current?.setOrbiters(orbiters), [orbiters]);
  useEffect(() => globeRef.current?.setSelected(selectedId), [selectedId]);
  useEffect(() => globeRef.current?.setFollow(follow), [follow]);
  useEffect(() => globeRef.current?.setObserver(observer), [observer]);

  /* ── Filtering (list and globe) ────────────────────────────────── */
  const categories = useMemo(() => {
    const present = new Set(orbiters.map((o) => o.sat.category));
    return (Object.keys(CATEGORY_LABELS) as SatCategory[]).filter((c) => present.has(c));
  }, [orbiters]);

  const visible = useMemo(() => {
    const q = normalise(search);
    return orbiters.filter(
      (o) =>
        (category === 'all' || o.sat.category === category) &&
        (!q || normalise(o.sat.name).includes(q) || o.sat.id.startsWith(q))
    );
  }, [orbiters, category, search]);

  useEffect(() => {
    const filtered = category !== 'all' || search.trim() !== '';
    globeRef.current?.setVisibleIds(filtered ? new Set(visible.map((o) => o.sat.id)) : null);
  }, [visible, category, search]);

  /* ── Track a satellite found by "What's above me" ──────────────── */
  const trackedIds = useMemo(() => new Set(orbiters.map((o) => o.sat.id)), [orbiters]);

  // Search also covers the whole Starlink layer once it's loaded.
  const constellationMatches = useMemo(() => {
    const q = normalise(search);
    if (!starlinkSats || q.length < 2 || (category !== 'all' && category !== 'starlink')) return [];
    return starlinkSats.filter((s) => !trackedIds.has(s.id) && (normalise(s.name).includes(q) || s.id.startsWith(q)));
  }, [starlinkSats, search, category, trackedIds]);
  const trackById = useCallback(
    async (id: string) => {
      if (trackedIds.has(id)) return;
      const r = await fetch(`/api/satellites/tle?id=${encodeURIComponent(id)}`);
      if (!r.ok) throw new Error('TLE unavailable');
      const { satellite } = (await r.json()) as { satellite: TrackedSatellite };
      setCustom((prev) => (prev.some((s) => s.id === satellite.id) ? prev : [...prev, satellite]));
      setCategory('all');
      setSearch('');
    },
    [trackedIds]
  );

  const selected = selectedId ? orbiters.find((o) => o.sat.id === selectedId) ?? null : null;

  const detail = selected && (
    <SatelliteDetailPanel
      key={selected.sat.id}
      orbiter={selected}
      clock={clock}
      follow={follow}
      onFollowChange={setFollow}
      onClose={() => select(null)}
      observer={observer}
      geoStatus={geoStatus}
      onLocate={locate}
    />
  );

  const menu: MenuItem[] = [
    { id: 'list', label: 'Satellites', short: 'List', icon: <Satellite className="h-4 w-4" />, active: activeWin === 'list', onClick: () => toggleWin('list') },
    {
      id: 'starlink',
      label: starlink.status === 'error' ? 'All Starlink (failed — retry)' : 'All Starlink',
      short: 'Starlink',
      icon: <ConstellationIcon />,
      active: starlink.status === 'on',
      busy: starlink.status === 'loading',
      alert: starlink.status === 'error',
      onClick: toggleStarlink,
    },
    { id: 'above', label: "What's above me", short: 'Above', icon: <Radar className="h-4 w-4" />, active: activeWin === 'above', onClick: () => toggleWin('above') },
    { id: 'time', label: 'Time', short: 'Time', icon: <Clock3 className="h-4 w-4" />, active: activeWin === 'time', onClick: () => toggleWin('time') },
    ...(trajectory
      ? [{ id: 'launch', label: 'Launch', short: 'Launch', icon: <Rocket className="h-4 w-4" />, active: activeWin === 'launch', onClick: () => toggleWin('launch') }]
      : []),
  ];

  /* ── Layout ────────────────────────────────────────────────────── */
  return (
    <div className="relative h-full w-full overflow-hidden bg-[#020810]">
      <div ref={containerRef} className="absolute inset-0" />

      {/* Top centre: data error, launch clock (phones), simulated-time chip */}
      <div className="pointer-events-none absolute top-20 inset-x-3 z-10 flex flex-col items-center gap-2 md:inset-x-auto md:left-1/2 md:-translate-x-1/2">
        {satellites.length === 0 && (
          <div className="border border-amber-500/60 bg-black/80 px-3 py-1.5 font-mono text-[10px] uppercase tracking-widest text-amber-300">
            Satellite data unavailable
          </div>
        )}
        {trajectory && !isDesktop && (
          <button
            type="button"
            onClick={() => toggleWin('launch')}
            className="pointer-events-auto flex w-full items-center gap-3 border-l-2 border-[#FF6B35] bg-black/75 px-3 py-2 text-left backdrop-blur-sm"
          >
            <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-white">{trajectory.name}</span>
            <span ref={mobileMetRef} className="shrink-0 font-mono text-[13px] font-semibold tabular-nums text-white">T+00:00:00</span>
          </button>
        )}
        <div className="pointer-events-auto">
          <SimStatus clock={clock} onOpenTime={() => setWin('time')} />
        </div>
      </div>

      {/* Desktop: menu column on the left, selected satellite on the right */}
      {isDesktop && (
        <>
          <div className="absolute top-20 left-8 z-20">
            <TrackerMenu items={menu} />
          </div>
          {/* Rendered for one layout only, so its pass lookup runs once. */}
          {detail && <div className="absolute top-20 right-8 bottom-6 z-10 flex items-start">{detail}</div>}
        </>
      )}

      {/* Phones: selected satellite card above a menu bar */}
      {!isDesktop && (
        <div className="absolute inset-x-0 bottom-0 z-10 flex flex-col items-center gap-2 px-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))]">
          {detail}
          <TrackerMenu items={menu} />
        </div>
      )}

      {/* Windows (one at a time) */}
      <TrackerWindow title={`Satellites · ${orbiters.length}`} open={activeWin === 'list'} onClose={closeWin} isDesktop={isDesktop} tall>
        <SatelliteListPanel
          visible={visible}
          total={orbiters.length}
          categories={categories}
          category={category}
          onCategory={setCategory}
          search={search}
          onSearch={setSearch}
          selectedId={selectedId}
          onSelect={select}
          clock={clock}
          constellation={{
            label: 'Starlink',
            loaded: starlinkSats !== null,
            loading: starlink.status === 'loading',
            matches: constellationMatches,
            onPick: trackConstellationSat,
            onEnable: toggleStarlink,
          }}
        />
      </TrackerWindow>

      <TrackerWindow title="What's above me" open={activeWin === 'above'} onClose={closeWin} isDesktop={isDesktop}>
        <AbovePanel
          observer={observer}
          geoStatus={geoStatus}
          onLocate={locate}
          onResults={(pts) => globeRef.current?.setAbove(pts)}
          onTrack={trackById}
          trackedIds={trackedIds}
          onSelect={select}
        />
      </TrackerWindow>

      <TrackerWindow title="Time" open={activeWin === 'time'} onClose={closeWin} isDesktop={isDesktop}>
        <TimeControls clock={clock} />
      </TrackerWindow>

      {trajectory && (
        <TrackerWindow title="Launch" open={activeWin === 'launch'} onClose={closeWin} isDesktop={isDesktop}>
          <TrajectoryDetails
            trajectory={trajectory}
            metRef={metRef}
            objects={orbiters.filter((o) => o.sat.category === 'launch')}
            selectedId={selectedId}
            onSelect={select}
          />
        </TrackerWindow>
      )}

      {/* Hover tooltip (mouse only) */}
      {hover && (
        <div className="pointer-events-none fixed z-50" style={{ left: hover.x + 14, top: hover.y - 10 }}>
          <div className="border border-white/25 bg-[#050505] px-2.5 py-1 shadow-[4px_4px_0_rgba(255,255,255,0.1)]">
            <span className="mr-2 inline-block h-1.5 w-1.5 bg-[#18bbf7] align-middle" />
            <span className="align-middle font-mono text-[10px] uppercase tracking-[0.15em] text-white">{hover.name}</span>
          </div>
        </div>
      )}
    </div>
  );
}

type WindowId = 'list' | 'above' | 'time' | 'launch';

type ConstellationState =
  | { status: 'off' | 'loading' | 'error'; count?: number; fetchedAt?: string }
  | { status: 'on'; count: number; fetchedAt: string };

/** Case/space/punctuation-insensitive form for search ("starlink 31938" ↔ "STARLINK-31938"). */
function normalise(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]/g, '');
}

const DESKTOP_QUERY = '(min-width: 768px)';

/** md+ breakpoint as state (false on the server and during hydration). */
function useIsDesktop() {
  return useSyncExternalStore(
    (onChange) => {
      const mq = window.matchMedia(DESKTOP_QUERY);
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    },
    () => window.matchMedia(DESKTOP_QUERY).matches,
    () => false
  );
}

/* ------------------------------------------------------------------ */
/* Launch trajectory                                                   */
/* ------------------------------------------------------------------ */

const OBJECTS_SHOWN = 8;

function TrajectoryDetails({
  trajectory,
  metRef,
  objects,
  selectedId,
  onSelect,
}: {
  trajectory: Trajectory;
  metRef: React.RefObject<HTMLSpanElement | null>;
  /** The launch's catalogued objects (real orbital data), payloads first. */
  objects: Orbiter[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const tracked = trajectory.mode === 'tracked' && objects.length > 0;
  return (
    <div className="px-4 py-3">
      <div className="font-mono text-[10px] uppercase tracking-[0.25em] text-[#FF6B35]">
        {tracked ? 'Launch · tracked in orbit' : 'Launch trajectory · approximate'}
      </div>
      <div className="mt-1 text-sm font-semibold leading-snug text-white">{trajectory.name}</div>
      <div className="mt-2 font-mono text-xl font-semibold tabular-nums text-white">
        <span ref={metRef}>T+00:00:00</span>
      </div>
      {tracked && <LaunchObjectList objects={objects} selectedId={selectedId} onSelect={onSelect} />}
      <TrajectoryLegend trajectory={trajectory} objects={tracked ? objects : []} />
    </div>
  );
}

function LaunchObjectList({ objects, selectedId, onSelect }: { objects: Orbiter[]; selectedId: string | null; onSelect: (id: string) => void }) {
  const shown = objects.slice(0, OBJECTS_SHOWN);
  return (
    <div className="mt-3">
      <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-zinc-500">In orbit · {objects.length}</div>
      <ul className="mt-1.5 space-y-0.5">
        {shown.map((o) => (
          <li key={o.sat.id}>
            <button
              type="button"
              onClick={() => onSelect(o.sat.id)}
              className={`flex w-full items-baseline justify-between gap-3 px-2 py-1 text-left transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-[#18BBF7] ${
                o.sat.id === selectedId ? 'bg-[#FF6B35]/15 text-[#FF6B35]' : 'text-white'
              }`}
            >
              <span className="min-w-0 truncate text-[12px] font-semibold">{o.sat.name}</span>
              <span className="shrink-0 font-mono text-[10px] tabular-nums text-zinc-400">
                {Math.round(o.perigeeKm)}×{Math.round(o.apogeeKm)} km · {o.inclinationDeg.toFixed(1)}°
              </span>
            </button>
          </li>
        ))}
      </ul>
      {objects.length > shown.length && (
        <p className="mt-1 px-2 font-mono text-[10px] text-zinc-500">
          +{objects.length - shown.length} more under Satellites → This launch
        </p>
      )}
    </div>
  );
}

function TrajectoryLegend({ trajectory, objects }: { trajectory: Trajectory; objects: Orbiter[] }) {
  const tracked = objects.length > 0;
  const live = !tracked && trajectory.mode === 'modelled';
  // Oldest element set among the objects: how current the shown orbits are.
  const epoch = tracked ? new Date(Math.min(...objects.map((o) => o.epoch.getTime()))) : null;
  const modelBasis = `${trajectory.model.basis}; ${trajectory.model.inclinationDeg}° inclination, ~${trajectory.model.altitudeKm} km`;
  return (
    <>
      <ul className="mt-3 space-y-1 font-mono text-[11px] text-zinc-300">
        <li className="flex items-center gap-2">
          <span className="inline-block h-0.5 w-5 bg-[#FF6B35]" />{' '}
          {tracked ? 'Ascent (modelled)' : live ? 'Flown ground track' : 'Ascent and first orbit (modelled)'}
        </li>
        {live && (
          <li className="flex items-center gap-2"><span className="inline-block h-0 w-5 border-t border-dashed border-zinc-400" /> Predicted, next ~2 h</li>
        )}
        {trajectory.boosters.map((b) => (
          <li key={b.who} className="flex items-center gap-2"><span className="inline-block h-0.5 w-5 bg-white" /> {b.who} → {b.landing.label}</li>
        ))}
        {live && (
          <li className="flex items-center gap-2"><span className="inline-block h-2.5 w-2.5 rounded-full border-2 border-[#FF6B35] bg-black" /> Modelled position now</li>
        )}
        <li className="flex items-center gap-2"><span className="inline-block h-2.5 w-2.5 rounded-full border-2 border-white bg-black" /> {trajectory.pad.name}</li>
      </ul>
      <p className="mt-3 text-[11px] leading-relaxed text-zinc-500">
        {tracked ? (
          <>
            Orbits and positions from CelesTrak tracking data (elements as of{' '}
            {epoch!.toISOString().slice(0, 16).replace('T', ' ')} UTC). The ascent and booster paths are modelled, not
            telemetry.
          </>
        ) : live ? (
          <>Modelled from the pad and target orbit ({modelBasis}), not live telemetry.</>
        ) : (
          <>
            No tracking data yet. CelesTrak usually lists new objects within a day or two (never classified ones), so
            there&apos;s no position to show until then.
          </>
        )}
      </p>
      <Link
        href={`/launches/${trajectory.slug}`}
        className="group mt-4 inline-flex items-center gap-1.5 border border-white/20 px-2.5 py-1.5 font-mono text-[10px] uppercase tracking-widest text-zinc-300 transition-colors hover:border-white/50 hover:bg-white hover:text-black focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#18BBF7]"
      >
        <ChevronLeft className="h-3.5 w-3.5 transition-transform group-hover:-translate-x-0.5 motion-reduce:transition-none" />
        Back to mission
      </Link>
    </>
  );
}
