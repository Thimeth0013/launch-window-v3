'use client';

import { useState } from 'react';
import { MapPin, X } from 'lucide-react';
import { ABOVE_CATEGORIES } from '@/app/lib/satellites/catalog';
import type { AboveSatellite } from '@/app/lib/services/n2yoService';
import type { GeoStatus, Observer } from './useObserver';

interface Props {
  observer: Observer | null;
  geoStatus: GeoStatus;
  onLocate: () => void;
  /** Hand the snapshot to the globe (empty array clears it). */
  onResults: (points: { lat: number; lng: number; altKm: number }[]) => void;
  /** Start tracking a satellite by NORAD id (fetches its TLE). */
  onTrack: (id: string) => Promise<void>;
  trackedIds: Set<string>;
  onSelect: (id: string) => void;
}

type Result = { category: string; at: string; satellites: AboveSatellite[] };

const LIST_LIMIT = 40;

/** "What's above me": one N2YO category, everything over the viewer's horizon. */
export default function AbovePanel({ observer, geoStatus, onLocate, onResults, onTrack, trackedIds, onSelect }: Props) {
  const [category, setCategory] = useState('52');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [tracking, setTracking] = useState<string | null>(null);

  const scan = async () => {
    if (!observer) return onLocate();
    setLoading(true);
    setError(null);
    try {
      const r = await fetch(`/api/satellites/above?lat=${observer.lat}&lng=${observer.lng}&category=${category}`);
      if (r.status === 429) throw new Error('Sky scans are busy right now — try again in a few minutes.');
      if (r.status === 404) throw new Error('The scan service isn’t available on this server yet.');
      if (!r.ok) throw new Error('Could not scan the sky — the satellite data service didn’t respond.');
      const body: Result = await r.json();
      setResult(body);
      onResults(body.satellites.map((s) => ({ lat: s.satlat, lng: s.satlng, altKm: s.satalt })));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not scan the sky.');
    } finally {
      setLoading(false);
    }
  };

  const clear = () => {
    setResult(null);
    onResults([]);
  };

  const track = async (id: string) => {
    setTracking(id);
    try {
      await onTrack(id);
      onSelect(id);
    } catch {
      setError('Could not load that satellite’s orbit.');
    } finally {
      setTracking(null);
    }
  };

  const at = result ? new Date(result.at).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }) : '';

  return (
    <div className="space-y-3 px-4 py-4">
      <p className="text-[12px] leading-relaxed text-zinc-400">
        Finds every satellite of one kind that&apos;s above your horizon right now and marks them on the globe.
        Uses your approximate location.
      </p>
      <div className="flex gap-2">
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          aria-label="Category"
          className="min-w-0 flex-1 border border-white/10 bg-black px-2 py-2 font-mono text-[16px] text-white md:text-[11px]"
        >
          {Object.entries(ABOVE_CATEGORIES).map(([id, label]) => (
            <option key={id} value={id}>{label}</option>
          ))}
        </select>
        <button
          type="button"
          onClick={scan}
          disabled={loading || geoStatus === 'locating'}
          className="flex shrink-0 items-center gap-1.5 bg-[#FF6B35] px-3 py-2 font-mono text-[10px] font-black uppercase tracking-widest text-black disabled:opacity-60"
        >
          {!observer && <MapPin className="h-3.5 w-3.5" aria-hidden />}
          {loading ? 'Scanning…' : geoStatus === 'locating' ? 'Locating…' : observer ? 'Scan sky' : 'Use my location'}
        </button>
      </div>

      {geoStatus === 'denied' && (
        <p className="text-[12px] text-zinc-500">Location permission was blocked — allow it in your browser to scan your sky.</p>
      )}
      {error && <p className="text-[12px] text-amber-300/80">{error}</p>}

      {result && (
        <div>
          <div className="flex items-start justify-between gap-2">
            <p className="text-[12px] leading-relaxed text-zinc-300">
              <span className="font-black text-white">{result.satellites.length}</span> {result.category} satellite
              {result.satellites.length === 1 ? '' : 's'} above your horizon at {at}
              <span className="text-zinc-500"> — orange dots on the globe.</span>
            </p>
            <button type="button" onClick={clear} aria-label="Clear scan" className="shrink-0 p-1 text-zinc-500 hover:text-white">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {result.satellites.length > 0 && (
            <ul className="mt-2 max-h-[45dvh] overflow-y-auto overscroll-contain border-y border-white/5">
              {[...result.satellites]
                .sort((a, b) => a.satalt - b.satalt)
                .slice(0, LIST_LIMIT)
                .map((s) => {
                  const id = String(s.satid);
                  const tracked = trackedIds.has(id);
                  return (
                    <li key={id} className="flex items-center gap-2 border-b border-white/5 py-1.5 last:border-b-0">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[12px] text-white">{s.satname}</span>
                        <span className="font-mono text-[9px] text-zinc-500">{Math.round(s.satalt).toLocaleString('en-US')} km · {s.launchDate?.slice(0, 4)}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => (tracked ? onSelect(id) : track(id))}
                        disabled={tracking === id}
                        className="shrink-0 border border-white/15 px-2 py-1 font-mono text-[9px] uppercase tracking-widest text-white hover:border-white/40 disabled:opacity-50"
                      >
                        {tracking === id ? '…' : tracked ? 'Show' : 'Track'}
                      </button>
                    </li>
                  );
                })}
            </ul>
          )}
          {result.satellites.length > LIST_LIMIT && (
            <p className="mt-1 font-mono text-[9px] text-zinc-500">Showing the {LIST_LIMIT} lowest.</p>
          )}
        </div>
      )}
    </div>
  );
}
