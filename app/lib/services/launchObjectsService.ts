import { json2satrec, propagate, gstime, type OMMJsonObject, type PositionAndVelocity } from 'satellite.js';
import connectDB from '../db/mongodb';
import LaunchObjects, { type ILaunchObjects } from '../db/models/LaunchObjects';
import { ASCENT_S } from '../launch/trajectory';
import type { TrackedSatellite } from '../satellites/catalog';

/* eslint-disable @typescript-eslint/no-explicit-any */

// Real orbital elements for what a launch put in orbit, so /tracker can show
// the actual spacecraft instead of the modelled trajectory once it's tracked.
//
// Space Devs doesn't carry NORAD ids, but it does set `launch_designator`
// (the COSPAR launch number, "2026-271") after liftoff. CelesTrak returns every
// catalogued object from that launch by designator. We ask for OMM JSON, not
// TLE: objects catalogued since 2026 have 6-digit NORAD ids, which the TLE
// format can't hold, so CelesTrak's TLE output for them is empty.
//
// Space Devs designators are community-entered and sometimes wrong (Starship
// Flight 16 was given CentiSpace-7's), so every result is checked against the
// launch itself: at T-0 the pad must lie in the object's orbital plane. Real
// matches come out within ~3.5° (doglegs included); a different launch's
// objects are typically tens of degrees off.

const TTL_MS = 6 * 60 * 60 * 1000; // CelesTrak updates GP data every few hours
const NOT_FOUND_RETRY_MS = 30 * 60 * 1000; // catalogue lags liftoff by hours
const ERROR_RETRY_MS = 30 * 60 * 1000;
const PLANE_TOLERANCE_DEG = 8;
const MAX_OBJECTS = 100; // rideshares can put 100+ objects up
const DESIGNATOR = /^\d{4}-\d{3}$/;
const DEG = Math.PI / 180;

type Omm = OMMJsonObject & { NORAD_CAT_ID: number | string };

async function download(designator: string): Promise<Omm[]> {
  const res = await fetch(`https://celestrak.org/NORAD/elements/gp.php?INTDES=${designator}&FORMAT=json`, {
    cache: 'no-store', // Mongo is the cache
    headers: { 'User-Agent': 'LaunchWindow satellite tracker' },
    signal: AbortSignal.timeout(15_000),
  });
  const text = (await res.text()).trim();
  // Sent with a 404: not catalogued (yet), or classified. A normal answer, not a failure.
  if (/^No GP data found/i.test(text)) return [];
  if (!res.ok) throw new Error(`CelesTrak ${res.status}`);
  if (!text.startsWith('[')) throw new Error(`CelesTrak: ${text.slice(0, 80)}`);
  const all = JSON.parse(text) as Omm[];
  return all.filter((o) => o?.OBJECT_NAME && o.NORAD_CAT_ID && !/\bDEB\b/.test(o.OBJECT_NAME));
}

/** Cached CelesTrak objects for a designator; stale copy if CelesTrak is down. */
async function getObjects(designator: string): Promise<{ objects: Omm[]; fetchedAt: Date } | null> {
  await connectDB();
  const doc = await LaunchObjects.findOne({ designator }).lean<ILaunchObjects>();
  const now = Date.now();
  const age = doc?.fetchedAt ? now - new Date(doc.fetchedAt).getTime() : Infinity;
  const fresh = age < (doc?.objects?.length ? TTL_MS : NOT_FOUND_RETRY_MS);
  const recentlyFailed = doc?.lastError && doc.lastAttempt && now - new Date(doc.lastAttempt).getTime() < ERROR_RETRY_MS;

  if (!fresh && !recentlyFailed) {
    try {
      const objects = await download(designator);
      const fetchedAt = new Date();
      await LaunchObjects.updateOne(
        { designator },
        { $set: { objects, fetchedAt, lastAttempt: fetchedAt, lastError: null } },
        { upsert: true }
      );
      console.log(`🛰️  [CELESTRAK] ${designator}: ${objects.length} objects`);
      return { objects, fetchedAt };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'download failed';
      console.warn(`💥 [CELESTRAK] ${designator}: ${message}`);
      await LaunchObjects.updateOne(
        { designator },
        { $set: { lastAttempt: new Date(), lastError: message } },
        { upsert: true }
      );
    }
  }

  if (doc?.fetchedAt) return { objects: (doc.objects ?? []) as Omm[], fetchedAt: new Date(doc.fetchedAt) };
  return null;
}

/** Angle between the pad (at T-0) and the object's orbital plane, or null if it can't be propagated. */
function padPlaneOffsetDeg(omm: Omm, t0: Date, padLat: number, padLon: number): number | null {
  try {
    const pv = propagate(json2satrec(omm), t0) as PositionAndVelocity | null;
    if (!pv?.position || typeof pv.position !== 'object' || !pv.velocity) return null;
    const r = pv.position;
    const v = pv.velocity;
    const h = [r.y * v.z - r.z * v.y, r.z * v.x - r.x * v.z, r.x * v.y - r.y * v.x];
    const hLen = Math.hypot(h[0], h[1], h[2]);
    if (!hLen) return null;
    const la = padLat * DEG;
    const lo = padLon * DEG + gstime(t0); // Earth-fixed → inertial at T-0
    const p = [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)];
    const dot = Math.abs(h[0] * p[0] + h[1] * p[1] + h[2] * p[2]) / hLen;
    return Math.asin(Math.min(1, dot)) / DEG;
  } catch {
    return null;
  }
}

const isUpperStage = (name: string) => /\bR\/B\b|ROCKET BODY|KICK STAGE/i.test(name);

/**
 * The launch's tracked objects as tracker satellites (payloads first), or an
 * empty list when there's no designator, nothing catalogued yet, or the
 * designator doesn't match this launch. Never throws for upstream trouble.
 */
export async function getLaunchObjects(launch: any): Promise<TrackedSatellite[]> {
  const designator: string | undefined = launch?.launch_designator ?? undefined;
  const t0Raw = launch?.net ?? launch?.date ?? launch?.window_start;
  const t0 = t0Raw ? new Date(t0Raw) : null;
  const padLat = launch?.pad?.latitude;
  const padLon = launch?.pad?.longitude;
  if (!designator || !DESIGNATOR.test(designator) || !t0 || Number.isNaN(t0.getTime()) || t0.getTime() > Date.now()) {
    return [];
  }

  const result = await getObjects(designator);
  if (!result?.objects.length) return [];

  // Pad-in-plane check (skipped only if the launch has no pad coordinates).
  if (typeof padLat === 'number' && typeof padLon === 'number') {
    const offsets = result.objects
      .map((o) => padPlaneOffsetDeg(o, t0, padLat, padLon))
      .filter((d): d is number => d !== null);
    const matching = offsets.filter((d) => d <= PLANE_TOLERANCE_DEG).length;
    if (!offsets.length || matching * 2 < offsets.length) {
      console.warn(
        `⚠️ [LAUNCH_OBJECTS] ${designator} doesn't look like "${launch.name}" ` +
          `(${matching}/${offsets.length} objects in the pad's plane) — using the model`
      );
      return [];
    }
  }

  const inOrbitFrom = new Date(t0.getTime() + ASCENT_S * 1000).toISOString();
  const fetchedAt = result.fetchedAt.toISOString();
  return result.objects
    .slice()
    .sort((a, b) => Number(isUpperStage(a.OBJECT_NAME)) - Number(isUpperStage(b.OBJECT_NAME)))
    .slice(0, MAX_OBJECTS)
    .map((o) => ({
      id: String(o.NORAD_CAT_ID),
      name: o.OBJECT_NAME,
      category: 'launch' as const,
      blurb: isUpperStage(o.OBJECT_NAME)
        ? `Upper stage from ${launch.name} (${o.OBJECT_ID}).`
        : `From ${launch.name} (${o.OBJECT_ID}).`,
      line1: '',
      line2: '',
      omm: o,
      inOrbitFrom,
      fetchedAt,
    }));
}
