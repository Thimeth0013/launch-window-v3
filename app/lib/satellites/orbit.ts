// Client-side orbit maths. Positions come from propagating each satellite's
// TLE (or OMM) with SGP4 (satellite.js) in the browser, so the tracker can show any
// moment in time and a whole orbit without asking N2YO for positions.
import {
  twoline2satrec,
  json2satrec,
  propagate,
  gstime,
  eciToGeodetic,
  degreesLat,
  degreesLong,
  sunPos,
  jday,
  type SatRec,
  type PositionAndVelocity,
} from 'satellite.js';
import type { TrackedSatellite } from './catalog';

const EARTH_RADIUS_SGP4_KM = 6378.135; // WGS-72, the radius SGP4 uses for satrec.alta/altp
const EARTH_RADIUS_KM = 6371;

// propagate() is typed as always succeeding, but returns null (or a boolean
// position in older builds) for a decayed/invalid element set. Also null
// before the object reached orbit, so replaying a launch doesn't show its
// satellites circling the Earth ahead of liftoff.
function safePropagate(o: Orbiter, date: Date): PositionAndVelocity | null {
  if (date.getTime() < o.inOrbitFromMs) return null;
  const pv = propagate(o.satrec, date) as PositionAndVelocity | null;
  if (!pv || !pv.position || typeof pv.position !== 'object') return null;
  return pv;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Orbiter {
  sat: TrackedSatellite;
  satrec: SatRec;
  periodMin: number;
  inclinationDeg: number;
  eccentricity: number;
  apogeeKm: number;
  perigeeKm: number;
  /** TLE epoch — how fresh the orbital elements are. */
  epoch: Date;
  /** No position before this (ms); -Infinity unless `sat.inOrbitFrom` is set. */
  inOrbitFromMs: number;
}

export interface SatState {
  /** Earth-centred inertial position, km. */
  eci: Vec3;
  lat: number;
  lon: number;
  altKm: number;
  speedKmS: number;
}

export function makeOrbiter(sat: TrackedSatellite): Orbiter | null {
  try {
    const satrec = sat.omm ? json2satrec(sat.omm) : twoline2satrec(sat.line1, sat.line2);
    if (!satrec || !satrec.no) return null;
    return {
      sat,
      satrec,
      periodMin: (2 * Math.PI) / satrec.no, // `no` is mean motion in rad/min
      inclinationDeg: (satrec.inclo * 180) / Math.PI,
      eccentricity: satrec.ecco,
      apogeeKm: satrec.alta * EARTH_RADIUS_SGP4_KM,
      perigeeKm: satrec.altp * EARTH_RADIUS_SGP4_KM,
      epoch: new Date((satrec.jdsatepoch - 2440587.5) * 86_400_000),
      inOrbitFromMs: sat.inOrbitFrom ? new Date(sat.inOrbitFrom).getTime() || -Infinity : -Infinity,
    };
  } catch {
    return null;
  }
}

/** Earth's rotation angle (radians) at `date` — rotates Earth-fixed → inertial. */
export function earthRotation(date: Date): number {
  return gstime(date);
}

export function stateAt(o: Orbiter, date: Date): SatState | null {
  const pv = safePropagate(o, date);
  if (!pv) return null;
  const { position: p, velocity: v } = pv;
  const geo = eciToGeodetic(p, gstime(date));
  return {
    eci: { x: p.x, y: p.y, z: p.z },
    lat: degreesLat(geo.latitude),
    lon: degreesLong(geo.longitude),
    altKm: geo.height,
    speedKmS: Math.hypot(v.x, v.y, v.z),
  };
}

/** Inertial position only — the cheap path for the animation loop. */
export function eciAt(o: Orbiter, date: Date): Vec3 | null {
  const pv = safePropagate(o, date);
  return pv ? pv.position : null;
}

/**
 * One full revolution as inertial points, starting half an orbit back from
 * `date`. Drawn in the inertial frame it's a closed ring, the way an orbit
 * looks from space.
 */
export function orbitPath(o: Orbiter, date: Date, points = 240): Vec3[] {
  const out: Vec3[] = [];
  const spanMs = o.periodMin * 60_000;
  const start = date.getTime() - spanMs / 2;
  for (let i = 0; i <= points; i++) {
    const p = eciAt(o, new Date(start + (spanMs * i) / points));
    if (p) out.push(p);
  }
  return out;
}

/**
 * How much ground track the globe draws for a selected satellite, either side
 * of now (minutes): one full orbit in total, capped at 12 h each way so slow
 * orbits (geostationary, Chandra's 64 h loop) stay readable. The detail
 * panel's legend states the same span.
 */
export const GROUND_TRACK_MAX_HALF_MIN = 12 * 60;
export function groundTrackHalfSpanMin(o: Orbiter): number {
  return Math.min(o.periodMin / 2, GROUND_TRACK_MAX_HALF_MIN);
}

/** Sub-satellite points (lat/lon) from `fromMin` to `toMin` minutes around `date`. */
export function groundTrack(o: Orbiter, date: Date, fromMin: number, toMin: number, points = 240) {
  const out: { lat: number; lon: number }[] = [];
  for (let i = 0; i <= points; i++) {
    const t = new Date(date.getTime() + (fromMin + ((toMin - fromMin) * i) / points) * 60_000);
    const pv = safePropagate(o, t);
    if (!pv) continue;
    const geo = eciToGeodetic(pv.position, gstime(t));
    out.push({ lat: degreesLat(geo.latitude), lon: degreesLong(geo.longitude) });
  }
  return out;
}

/** Direction to the Sun in the inertial frame (unit vector). */
export function sunDirection(date: Date): Vec3 {
  const [x, y, z] = sunPos(jday(date)).rsun;
  const len = Math.hypot(x, y, z) || 1;
  return { x: x / len, y: y / len, z: z / len };
}

/**
 * True when the satellite is in sunlight. Cylindrical shadow model: it's dark
 * only on the night side and within one Earth radius of the Earth–Sun line —
 * accurate to a few seconds at the shadow edge, plenty for a sunlit/shadow badge.
 */
export function isSunlit(eci: Vec3, date: Date): boolean {
  const s = sunDirection(date);
  const along = eci.x * s.x + eci.y * s.y + eci.z * s.z;
  if (along >= 0) return true;
  const perpSq = eci.x * eci.x + eci.y * eci.y + eci.z * eci.z - along * along;
  return perpSq > EARTH_RADIUS_KM * EARTH_RADIUS_KM;
}
