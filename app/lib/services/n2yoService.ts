import axios from 'axios';
import https from 'node:https';
import connectDB from '../db/mongodb';
import SatelliteTle, { type ISatelliteTle } from '../db/models/SatelliteTle';
import N2yoCache from '../db/models/N2yoCache';
import {
  ABOVE_CATEGORIES,
  SATELLITE_CONFIGS,
  CONFIG_BY_ID,
  isValidNoradId,
  type TrackedSatellite,
} from '../satellites/catalog';

// N2YO (https://www.n2yo.com/api/) feeds the /tracker globe. We use three verbs:
// - tle:          orbital elements; the browser propagates positions from them.
// - visualpasses: when a satellite is visible from the viewer's location.
// - above:        everything currently over the viewer, by category.
// Each verb has an hourly limit per key. Every response reports how many calls
// the key made in the last 60 min (`transactionscount`); we store that and stop
// calling a verb before it runs out.

const n2yoHttpsAgent = new https.Agent({ keepAlive: true });
const N2YO_BASE = 'https://api.n2yo.com/rest/v1/satellite';

const TLE_TTL_MS = 6 * 60 * 60 * 1000; // TLEs stay accurate for days; refresh a few times a day
const TLE_RETRY_AFTER_MS = 15 * 60 * 1000; // after a failure, don't retry on every request
const TLE_FETCH_CONCURRENCY = 5;

const PASSES_TTL_MS = 3 * 60 * 60 * 1000;
const PASSES_DAYS = 5; // N2YO max 10
const PASSES_MIN_VISIBLE_SEC = 60;

const ABOVE_TTL_MS = 3 * 60 * 1000; // positions overhead change quickly
const ABOVE_RADIUS_DEG = 90; // whole sky above the horizon

type Verb = 'tle' | 'visualpasses' | 'above';
const HOURLY_LIMIT: Record<Verb, number> = { tle: 1000, visualpasses: 100, above: 100 };
const HEADROOM: Record<Verb, number> = { tle: 50, visualpasses: 10, above: 10 };
const BUDGET_BLOCK_MS = 10 * 60 * 1000; // re-probe a blocked verb after 10 min

export { ABOVE_CATEGORIES };

export class N2yoBudgetError extends Error {
  constructor(verb: Verb) {
    super(`N2YO hourly limit nearly reached for "${verb}" — try again later`);
    this.name = 'N2yoBudgetError';
  }
}

/* ------------------------------------------------------------------ */
/* Core request + budget                                               */
/* ------------------------------------------------------------------ */

async function n2yoGet<T>(verb: Verb, path: string): Promise<T> {
  const apiKey = process.env.N2YO_API_KEY;
  if (!apiKey) throw new Error('N2YO_API_KEY environment variable is missing');

  const budget = await N2yoCache.findOne({ key: `budget:${verb}` }).lean();
  const b = budget?.payload as { count: number; at: string } | undefined;
  if (
    b &&
    b.count >= HOURLY_LIMIT[verb] - HEADROOM[verb] &&
    Date.now() - new Date(b.at).getTime() < BUDGET_BLOCK_MS
  ) {
    throw new N2yoBudgetError(verb);
  }

  const res = await axios.get(`${N2YO_BASE}/${path}`, {
    params: { apiKey },
    timeout: 10_000,
    httpsAgent: n2yoHttpsAgent,
  });
  const data = res.data;
  if (!data || typeof data !== 'object') throw new Error('Invalid response from N2YO');
  if (data.error) throw new Error(String(data.error));

  const count = Number(data.info?.transactionscount);
  if (Number.isFinite(count)) {
    await N2yoCache.updateOne(
      { key: `budget:${verb}` },
      { $set: { payload: { count, at: new Date().toISOString() }, expiresAt: new Date(Date.now() + 60 * 60 * 1000) } },
      { upsert: true }
    );
  }
  return data as T;
}

/* ------------------------------------------------------------------ */
/* TLEs                                                                */
/* ------------------------------------------------------------------ */

interface TleResponse {
  info: { satid: number; satname: string; transactionscount: number };
  tle: string;
}

async function fetchAndStoreTle(id: string): Promise<ISatelliteTle> {
  const now = new Date();
  try {
    const data = await n2yoGet<TleResponse>('tle', `tle/${id}`);
    const [line1, line2] = (data.tle || '').split(/\r?\n/).map((l) => l.trim());
    if (!line1 || !line2) throw new Error('No TLE available for this object');
    const doc = {
      id,
      name: data.info?.satname || id,
      line1,
      line2,
      fetchedAt: now,
      lastAttempt: now,
      lastError: null,
    };
    await SatelliteTle.updateOne({ id }, { $set: doc }, { upsert: true });
    return doc;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'fetch failed';
    console.warn(`💥 [N2YO_TLE] ${id}: ${message}`);
    await SatelliteTle.updateOne(
      { id },
      { $set: { lastAttempt: now, lastError: message }, $setOnInsert: { name: CONFIG_BY_ID.get(id)?.name ?? id } },
      { upsert: true }
    );
    throw err;
  }
}

function needsRefresh(doc: ISatelliteTle | undefined, now: number): boolean {
  if (!doc?.fetchedAt) {
    return !doc?.lastAttempt || now - new Date(doc.lastAttempt).getTime() > TLE_RETRY_AFTER_MS;
  }
  if (now - new Date(doc.fetchedAt).getTime() < TLE_TTL_MS) return false;
  return !doc.lastAttempt || now - new Date(doc.lastAttempt).getTime() > TLE_RETRY_AFTER_MS;
}

/** Refresh TLEs for the default catalogue that are missing or older than 6 h. */
export async function ensureFreshTles(): Promise<void> {
  await connectDB();
  const ids = SATELLITE_CONFIGS.map((c) => c.id);
  const docs = await SatelliteTle.find({ id: { $in: ids } }).lean<ISatelliteTle[]>();
  const byId = new Map(docs.map((d) => [d.id, d]));
  const now = Date.now();
  const stale = ids.filter((id) => needsRefresh(byId.get(id), now));
  if (!stale.length) return;

  console.log(`🛰️  [N2YO_TLE] Refreshing ${stale.length} TLE(s)`);
  for (let i = 0; i < stale.length; i += TLE_FETCH_CONCURRENCY) {
    const batch = stale.slice(i, i + TLE_FETCH_CONCURRENCY);
    const results = await Promise.allSettled(batch.map(fetchAndStoreTle));
    // Out of budget: stop; the rest keep their previous TLE.
    if (results.some((r) => r.status === 'rejected' && r.reason instanceof N2yoBudgetError)) break;
  }
}

function toTracked(doc: ISatelliteTle): TrackedSatellite | null {
  if (!doc.line1 || !doc.line2 || !doc.fetchedAt) return null;
  const cfg = CONFIG_BY_ID.get(doc.id);
  return {
    id: doc.id,
    name: cfg?.name ?? doc.name,
    category: cfg?.category ?? 'custom',
    blurb: cfg?.blurb,
    line1: doc.line1,
    line2: doc.line2,
    fetchedAt: new Date(doc.fetchedAt).toISOString(),
  };
}

/** The default catalogue, in catalogue order, for satellites that have a TLE. */
export async function getTrackedSatellites(): Promise<TrackedSatellite[]> {
  await connectDB();
  const docs = await SatelliteTle.find({ id: { $in: SATELLITE_CONFIGS.map((c) => c.id) } }).lean<ISatelliteTle[]>();
  const byId = new Map(docs.map((d) => [d.id, d]));
  return SATELLITE_CONFIGS.map((c) => byId.get(c.id))
    .map((d) => (d ? toTracked(d) : null))
    .filter((s): s is TrackedSatellite => s !== null);
}

/** Any satellite by NORAD id (e.g. one picked from "What's above me"). */
export async function getTleForId(id: string): Promise<TrackedSatellite | null> {
  if (!isValidNoradId(id)) return null;
  await connectDB();
  const doc = await SatelliteTle.findOne({ id }).lean<ISatelliteTle>();
  if (doc && !needsRefresh(doc, Date.now())) return toTracked(doc);
  try {
    return toTracked(await fetchAndStoreTle(id));
  } catch (err) {
    // Fall back to an older TLE if we have one.
    if (doc) return toTracked(doc);
    throw err;
  }
}

/* ------------------------------------------------------------------ */
/* Observer-based: passes and "above"                                  */
/* ------------------------------------------------------------------ */

export interface VisualPass {
  startAz: number;
  startAzCompass: string;
  startEl: number;
  startUTC: number;
  maxAz: number;
  maxAzCompass: string;
  maxEl: number;
  maxUTC: number;
  endAz: number;
  endAzCompass: string;
  endEl: number;
  endUTC: number;
  /** Visual magnitude (lower = brighter); 100000 when unknown. */
  mag: number;
  /** Visible seconds. */
  duration: number;
}

export interface AboveSatellite {
  satid: number;
  satname: string;
  intDesignator: string;
  launchDate: string;
  satlat: number;
  satlng: number;
  satalt: number;
}

// Locations are coarsened before they leave our server — enough precision for
// pass times, and it lets nearby viewers share a cache entry.
const roundTo = (v: number, step: number) => Math.round(v / step) * step;

async function cached<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
  await connectDB();
  const hit = await N2yoCache.findOne({ key, expiresAt: { $gt: new Date() } }).lean();
  if (hit) return hit.payload as T;
  const payload = await load();
  await N2yoCache.updateOne(
    { key },
    { $set: { payload, expiresAt: new Date(Date.now() + ttlMs) } },
    { upsert: true }
  );
  return payload;
}

export async function getVisualPasses(id: string, lat: number, lng: number): Promise<VisualPass[]> {
  if (!isValidNoradId(id)) throw new Error('Invalid NORAD id');
  const la = roundTo(lat, 0.25);
  const lo = roundTo(lng, 0.25);
  const passes = await cached(`passes:${id}:${la}:${lo}`, PASSES_TTL_MS, async () => {
    const data = await n2yoGet<{ passes?: VisualPass[] }>(
      'visualpasses',
      `visualpasses/${id}/${la}/${lo}/0/${PASSES_DAYS}/${PASSES_MIN_VISIBLE_SEC}`
    );
    return data.passes ?? [];
  });
  const nowSec = Date.now() / 1000;
  return passes.filter((p) => p.endUTC > nowSec);
}

export async function getSatellitesAbove(
  lat: number,
  lng: number,
  category: string
): Promise<{ category: string; at: string; satellites: AboveSatellite[] }> {
  if (!(category in ABOVE_CATEGORIES)) throw new Error('Unsupported category');
  const la = roundTo(lat, 1);
  const lo = roundTo(lng, 1);
  return cached(`above:${category}:${la}:${lo}`, ABOVE_TTL_MS, async () => {
    const data = await n2yoGet<{ above?: AboveSatellite[] }>(
      'above',
      `above/${la}/${lo}/0/${ABOVE_RADIUS_DEG}/${category}`
    );
    return {
      category: ABOVE_CATEGORIES[category],
      at: new Date().toISOString(),
      satellites: data.above ?? [],
    };
  });
}
