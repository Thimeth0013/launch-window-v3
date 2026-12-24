'use client';

import { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, Crosshair, MapPin, Sun, Moon, X } from 'lucide-react';
import { stateAt, isSunlit, groundTrackHalfSpanMin, GROUND_TRACK_MAX_HALF_MIN, type Orbiter, type SatState } from '@/app/lib/satellites/orbit';
import { CATEGORY_LABELS } from '@/app/lib/satellites/catalog';
import type { VisualPass } from '@/app/lib/services/n2yoService';
import type { SimClock } from './simClock';
import type { GeoStatus, Observer } from './useObserver';
import { formatAge, formatKm, formatLatLon, formatPassTime, formatPeriod, formatSpeed } from './format';

interface Props {
  orbiter: Orbiter;
  clock: SimClock;
  follow: boolean;
  onFollowChange: (on: boolean) => void;
  onClose: () => void;
  observer: Observer | null;
  geoStatus: GeoStatus;
  onLocate: () => void;
}

// Tagged with the request it answers, so a stale answer reads as "loading".
type PassResult = { key: string } & ({ kind: 'ok'; passes: VisualPass[] } | { kind: 'error'; message: string });

const isGeostationary = (o: Orbiter) => o.periodMin > 1400 && o.periodMin < 1480 && o.eccentricity < 0.01;

export default function SatelliteDetailPanel(props: Props) {
  const { orbiter, clock, follow, onFollowChange, onClose } = props;
  const { sat } = orbiter;
  const [expanded, setExpanded] = useState(false);
  const [live, setLive] = useState<{ state: SatState | null; sunlit: boolean; now: Date } | null>(null);

  useEffect(() => {
    const update = () => {
      const now = clock.now();
      const state = stateAt(orbiter, now);
      setLive({ state, sunlit: state ? isSunlit(state.eci, now) : false, now });
    };
    update();
    const id = setInterval(update, 250);
    return () => clearInterval(id);
  }, [orbiter, clock]);

  const s = live?.state;

  return (
    <section
      aria-label={`${sat.name} details`}
      className="flex max-h-full w-full flex-col border border-white/10 bg-black/80 backdrop-blur-md md:w-80"
    >
      {/* Header — always visible */}
      <div className="flex items-start gap-2 border-b border-white/10 px-4 pt-3 pb-3">
        <div className="min-w-0 flex-1">
          <div className="font-mono text-[9px] font-black uppercase tracking-[0.25em] text-[#FF6B35]">
            {CATEGORY_LABELS[sat.category]} · NORAD {sat.id}
          </div>
          <h2 className="mt-0.5 truncate text-xl font-black uppercase tracking-tight text-white">{sat.name}</h2>
        </div>
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          aria-label={expanded ? 'Show less' : 'Show more'}
          className="flex h-9 w-9 shrink-0 items-center justify-center border border-white/10 text-zinc-300 hover:border-white/30 hover:text-white"
        >
          {expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
        </button>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="flex h-9 w-9 shrink-0 items-center justify-center border border-white/10 text-zinc-300 hover:border-white/30 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Live numbers — always visible */}
      <div className="grid grid-cols-3 border-b border-white/10">
        <LiveStat label="Altitude" value={s ? formatKm(s.altKm) : '—'} />
        <LiveStat label="Speed" value={s ? formatSpeed(s.speedKmS) : '—'} />
        <div className="flex flex-col justify-center px-3 py-2">
          <div className={`flex items-center gap-1 font-mono text-[11px] font-black ${live?.sunlit ? 'text-amber-300' : 'text-zinc-400'}`}>
            {live?.sunlit ? <Sun className="h-3 w-3" /> : <Moon className="h-3 w-3" />}
            {live?.sunlit ? 'Sunlit' : 'Shadow'}
          </div>
          <div className="font-mono text-[8px] uppercase tracking-widest text-zinc-500">Lighting</div>
        </div>
      </div>

      <LineLegend orbiter={orbiter} />

      {/* Everything else — behind the expand button so the card stays small */}
      <div className={`min-h-0 flex-1 overflow-y-auto overscroll-contain ${expanded ? 'max-h-[45dvh] md:max-h-[calc(100dvh-14rem)]' : 'hidden'}`}>
        <div className="space-y-5 px-4 py-4">
          {sat.blurb && <p className="text-[13px] leading-relaxed text-zinc-300">{sat.blurb}</p>}

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => onFollowChange(!follow)}
              aria-pressed={follow}
              className={`flex flex-1 items-center justify-center gap-2 px-3 py-2 font-mono text-[10px] font-black uppercase tracking-widest transition-colors ${
                follow ? 'bg-[#FF6B35] text-black' : 'border border-white/15 text-white hover:border-white/40'
              }`}
            >
              <Crosshair className="h-3.5 w-3.5" />
              {follow ? 'Following' : 'Follow'}
            </button>
          </div>

          <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
            <Fact label="Position" value={s ? formatLatLon(s.lat, s.lon) : '—'} wide />
            <Fact label="Orbit period" value={formatPeriod(orbiter.periodMin)} />
            <Fact label="Inclination" value={`${orbiter.inclinationDeg.toFixed(1)}°`} />
            <Fact label="Perigee" value={formatKm(orbiter.perigeeKm)} />
            <Fact label="Apogee" value={formatKm(orbiter.apogeeKm)} />
            <Fact label="Eccentricity" value={orbiter.eccentricity.toFixed(4)} />
            <Fact label="Elements" value={live ? formatAge(orbiter.epoch, live.now) : '—'} />
          </dl>

          <Passes {...props} />
        </div>
      </div>
    </section>
  );
}

function Passes({ orbiter, observer, geoStatus, onLocate }: Props) {
  const [result, setResult] = useState<PassResult | null>(null);
  const geo = isGeostationary(orbiter);
  const id = orbiter.sat.id;
  const key = observer ? `${id}:${observer.lat}:${observer.lng}` : '';
  const state = result?.key === key ? result : { kind: 'loading' as const };

  useEffect(() => {
    if (!observer || geo) return;
    const ctrl = new AbortController();
    const reqKey = `${id}:${observer.lat}:${observer.lng}`;
    fetch(`/api/satellites/passes?id=${id}&lat=${observer.lat}&lng=${observer.lng}`, { signal: ctrl.signal })
      .then(async (r) => {
        const body = await r.json().catch(() => ({}));
        if (r.status === 429) throw new Error('Pass lookups are busy right now — try again in a few minutes.');
        if (!r.ok) throw new Error('Could not load passes.');
        setResult({ key: reqKey, kind: 'ok', passes: body.passes ?? [] });
      })
      .catch((err) => {
        if (ctrl.signal.aborted) return;
        setResult({ key: reqKey, kind: 'error', message: err instanceof Error ? err.message : 'Could not load passes.' });
      });
    return () => ctrl.abort();
  }, [id, observer, geo]);

  return (
    <div>
      <h3 className="font-mono text-[10px] font-black uppercase tracking-[0.25em] text-zinc-400">Visible from you</h3>

      {geo ? (
        <p className="mt-2 text-[13px] leading-relaxed text-zinc-400">
          Geostationary — it holds one spot in the sky, so it never &ldquo;passes&rdquo; overhead.
        </p>
      ) : !observer ? (
        <div className="mt-2">
          <button
            type="button"
            onClick={onLocate}
            disabled={geoStatus === 'locating'}
            className="flex w-full items-center justify-center gap-2 border border-[#18BBF7]/40 px-3 py-2.5 font-mono text-[10px] font-black uppercase tracking-widest text-[#18BBF7] transition-colors hover:bg-[#18BBF7]/10 disabled:opacity-60"
          >
            <MapPin className="h-3.5 w-3.5" />
            {geoStatus === 'locating' ? 'Locating…' : 'When can I see it?'}
          </button>
          {geoStatus === 'denied' && (
            <p className="mt-2 text-[12px] text-zinc-500">Location permission was blocked — allow it in your browser to see passes.</p>
          )}
          {geoStatus === 'unavailable' && <p className="mt-2 text-[12px] text-zinc-500">Couldn&apos;t get your location.</p>}
        </div>
      ) : state.kind === 'loading' ? (
        <p className="mt-2 font-mono text-[11px] text-zinc-500 animate-pulse">Predicting passes…</p>
      ) : state.kind === 'error' ? (
        <p className="mt-2 text-[12px] text-amber-300/80">{state.message}</p>
      ) : state.passes.length === 0 ? (
        <p className="mt-2 text-[13px] leading-relaxed text-zinc-400">
          No naked-eye passes over you in the next 5 days. Passes need the satellite sunlit while your sky is dark.
        </p>
      ) : (
        <>
          <ul className="mt-2 divide-y divide-white/5 border-y border-white/5">
            {state.passes.slice(0, 5).map((p) => (
              <li key={p.startUTC} className="py-2">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-[13px] font-bold text-white">{formatPassTime(p.startUTC)}</span>
                  <span className="font-mono text-[10px] text-zinc-500">{Math.max(1, Math.round(p.duration / 60))} min</span>
                </div>
                <div className="mt-0.5 font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                  {p.startAzCompass} → {p.endAzCompass} · max {Math.round(p.maxEl)}°
                  {p.mag < 1000 && <> · mag {p.mag.toFixed(1)}</>}
                </div>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[11px] leading-relaxed text-zinc-500">
            Your local time. Max is the height above the horizon (90° is straight up); lower magnitude is brighter.
          </p>
        </>
      )}
    </div>
  );
}

/** What the two orange lines on the globe are. Always visible: both appear as soon as a satellite is selected. */
function LineLegend({ orbiter }: { orbiter: Orbiter }) {
  const capped = groundTrackHalfSpanMin(orbiter) >= GROUND_TRACK_MAX_HALF_MIN;
  return (
    <ul className="space-y-1 border-b border-white/10 px-4 py-2.5 text-[11px] leading-snug text-zinc-300">
      <li className="flex items-center gap-2.5">
        <span aria-hidden className="inline-block h-0.5 w-5 shrink-0 bg-[#FF6B35]" />
        <span>
          <span className="font-semibold text-white">Orbit</span> — its path through space
        </span>
      </li>
      <li className="flex items-center gap-2.5">
        <span aria-hidden className="inline-block h-0 w-5 shrink-0 border-t-2 border-dashed border-[#FF6B35]/80" />
        <span>
          <span className="font-semibold text-white">Ground track</span> — the spot on Earth right below it,{' '}
          {capped ? '12 h back and ahead' : 'over one orbit'}
        </span>
      </li>
    </ul>
  );
}

function LiveStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="border-r border-white/10 px-3 py-2">
      <div className="font-mono text-[11px] font-black tabular-nums text-white">{value}</div>
      <div className="font-mono text-[8px] uppercase tracking-widest text-zinc-500">{label}</div>
    </div>
  );
}

function Fact({ label, value, wide }: { label: string; value: string; wide?: boolean }) {
  return (
    <div className={wide ? 'col-span-2' : undefined}>
      <dt className="font-mono text-[8px] uppercase tracking-widest text-zinc-500">{label}</dt>
      <dd className="font-mono text-[12px] font-black tabular-nums text-white">{value}</dd>
    </div>
  );
}
