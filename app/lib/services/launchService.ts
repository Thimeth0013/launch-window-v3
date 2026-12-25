// lib/services/launchService.ts
import axios from 'axios';
import { after } from 'next/server';
import connectDB from '../db/mongodb';
import Launch from '../db/models/Launch';
import LaunchDetailed from '../db/models/LaunchDetailed';
import LaunchSync from '../db/models/LaunchSync';
import StreamSync from '../db/models/StreamSync';

const LAUNCH_LIBRARY_API = 'https://ll.thespacedevs.com/2.3.0';

// Hourly throttle on the global manifest sync.
const GLOBAL_SYNC_TTL_MS = 60 * 60 * 1000;
// LaunchDetailed normal refresh window — re-fetch on next visit if older than this.
const DETAILED_REFRESH_TTL_MS = 60 * 60 * 1000;
// Inside the T-2h → T+10min critical window, refresh much more aggressively
// since dates/status can change minute-to-minute.
const CRITICAL_REFRESH_TTL_MS = 5 * 60 * 1000;
// How many launches to keep in the list manifest.
const MANIFEST_LIMIT = 30;

// --- Idle-time prefetch tuning -------------------------------------------
// Reserve this many API calls per hour for user-triggered detail fetches.
// The prefetch only spends `remaining - PREFETCH_RESERVE_CALLS` of the
// hourly budget so a spike of real visitors doesn't run into the limit.
const PREFETCH_RESERVE_CALLS = 5;
// Hard upper bound on how many launches one prefetch run will warm, even if
// the budget is huge — keeps the warm-up bounded and predictable.
const PREFETCH_MAX_PER_RUN = 10;
// Small delay between prefetch fetches to be polite to the API.
const PREFETCH_INTER_CALL_MS = 500;

interface ApiLaunchList {
  id: string;
  slug: string;
  name: string;
  net?: string;
  last_updated?: string;
  window_start?: string;
  window_end?: string;
  status?: { name?: string; abbrev?: string };
  image?: any;
  infographic?: string;
  [k: string]: any;
}

// Visitors never wait on the upstream API when we have something to show:
// stale data is served at once and refreshed after the response (see
// runInBackground). Only an empty database blocks — and then briefly.
const UPSTREAM_TIMEOUT_MS = 15_000; // background refreshes
const BLOCKING_TIMEOUT_MS = 8_000; // a visitor is waiting (nothing cached at all)
// After a failed sync, don't try again for this long. Without it, an upstream
// outage made every single visit re-run (and wait out) the failing sync.
const SYNC_FAILURE_COOLDOWN_MS = 10 * 60 * 1000;
const SYNC_ATTEMPT_ID = 'GLOBAL_LAUNCH_SYNC_ATTEMPT'; // LaunchSync doc: last attempt, successful or not

/**
 * Run `task` after the response has been sent (Next's `after()`), so a slow
 * or failing upstream never delays the page. Outside a request (scripts, the
 * cron route's own awaits) `after` throws — then just start it unawaited.
 */
function runInBackground(label: string, task: () => Promise<unknown>) {
  const run = () =>
    task().catch((err: unknown) => console.warn(`⚠️  [BACKGROUND] ${label} failed: ${err instanceof Error ? err.message : 'unknown'}`));
  try {
    after(run);
  } catch {
    void run();
  }
}

const fetchWithRetry = async (url: string, config: any, maxRetries = 2) => {
  let lastError: any;
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      return await axios.get(url, config);
    } catch (error: any) {
      lastError = error;
      // 4xx errors won't get better with retries — bail immediately.
      if (error.response?.status >= 400 && error.response?.status < 500) {
        throw error;
      }
      if (attempt < maxRetries) {
        await new Promise((r) => setTimeout(r, 1000 * attempt));
      }
    }
  }
  throw lastError;
};

// Detect significant change between cached list doc and new list-mode payload.
// Triggers stream-cache cleanup and detailed-cache invalidation.
const detectSignificantChanges = (oldLaunch: any, apiLaunch: ApiLaunchList): boolean => {
  if (!oldLaunch?.date || !apiLaunch?.net) return false;
  const oldDate = new Date(oldLaunch.date);
  const newDate = new Date(apiLaunch.net);
  const delayHours = (newDate.getTime() - oldDate.getTime()) / (1000 * 60 * 60);
  const isSignificantDelay = delayHours > 24;
  const oldStatus = oldLaunch.status?.name || '';
  const newStatus = apiLaunch.status?.name || '';
  const statusLost =
    oldStatus.includes('Go') && (newStatus.includes('TBD') || newStatus.includes('TBC'));
  return isSignificantDelay || statusLost;
};

/**
 * Pull the upcoming-launches manifest in NORMAL mode and upsert into Launch.
 *
 * Normal mode is ~5× smaller than detailed (no launcher_stage/spacecraft_stage
 * payloads, no timeline/updates/mission_patches, no agency history). But unlike
 * list mode it still ships `launch_service_provider`, `pad`, `mission`, and
 * `rocket.configuration` — the fields the list cards actually display. We save
 * the heavy detailed payload for the per-launch lazy fetch (fetchLaunchDetailed).
 */
export const fetchUpcomingLaunches = async () => {
  try {
    await connectDB();
    console.log('📡 [SYNC_LIST] Fetching launches in NORMAL mode...');

    const response = await fetchWithRetry(
      `${LAUNCH_LIBRARY_API}/launches/upcoming/`,
      { params: { limit: MANIFEST_LIMIT, mode: 'normal' }, timeout: UPSTREAM_TIMEOUT_MS }
    );

    const apiLaunches: ApiLaunchList[] = response.data.results || [];
    console.log(`📡 [SYNC_LIST] Processing ${apiLaunches.length} launches`);
    if (!apiLaunches.length) return apiLaunches;

    // Two round trips instead of ~60: Mongo is remote (~80 ms each), and the
    // old per-launch findOne + findOneAndUpdate loop cost ~5 s on its own.
    const existing = await Launch.find({ id: { $in: apiLaunches.map((l) => l.id) } })
      .select('id date status')
      .lean<Array<{ id: string; date?: Date; status?: { name?: string } }>>();
    const existingById = new Map(existing.map((d) => [d.id, d]));

    const changed = apiLaunches.filter((l) => {
      const old = existingById.get(l.id);
      return old && detectSignificantChanges(old, l);
    });
    if (changed.length) {
      // Delayed/regressed launches: stale livestream cards and detailed
      // payloads must go, so the next visit fetches fresh ones.
      changed.forEach((l) => console.log(`🗑️  [CLEANUP] "${l.name}" delayed/changed — wiping streams + detailed cache.`));
      const ids = changed.map((l) => l.id);
      await Promise.all([StreamSync.deleteMany({ launchId: { $in: ids } }), LaunchDetailed.deleteMany({ id: { $in: ids } })]);
    }

    // Cast: the spread upstream payload doesn't fit ILaunch's update type.
    const ops = apiLaunches.map((apiLaunch) => ({
        updateOne: {
          filter: { id: apiLaunch.id },
          update: {
            $set: {
              // Normal mode brings provider/pad/mission/rocket-config along
              // with the list essentials; spread the payload and normalise the
              // dates (Mongo rejects the upsert otherwise). Legacy detailed
              // fields on old docs are left alone — LaunchDetailed is the
              // source of truth for detail data.
              ...apiLaunch,
              date: apiLaunch.net ? new Date(apiLaunch.net) : null,
              net: apiLaunch.net ? new Date(apiLaunch.net) : null,
              last_updated: apiLaunch.last_updated ? new Date(apiLaunch.last_updated) : null,
              window_end: apiLaunch.window_end ? new Date(apiLaunch.window_end) : null,
              window_start: apiLaunch.window_start ? new Date(apiLaunch.window_start) : null,
              // Legacy denormalised field used by some UI components
              provider: apiLaunch.launch_service_provider?.name || 'Unknown',
            },
          },
          upsert: true,
        },
      }));
    const result = await Launch.bulkWrite(ops as unknown as Parameters<typeof Launch.bulkWrite>[0], { ordered: false }); // one bad doc doesn't stop the rest
    if (result.hasWriteErrors?.()) {
      console.error(`❌ [SYNC_LIST] ${result.getWriteErrors().length} launches failed to save`);
    }

    console.log(`✅ [SYNC_LIST] Done — ${apiLaunches.length} launches updated`);
    return apiLaunches;
  } catch (error: any) {
    console.error('❌ [SYNC_LIST] Error:', error.message);
    throw error;
  }
};

// One manifest sync at a time per server instance: concurrent visitors share it.
let manifestSyncInFlight: Promise<void> | null = null;

async function syncManifest(): Promise<void> {
  if (manifestSyncInFlight) return manifestSyncInFlight;
  manifestSyncInFlight = (async () => {
    const startedAt = new Date();
    // Record the attempt first, so other instances (and this one, if it
    // fails) respect the cool-down instead of piling onto the upstream API.
    await LaunchSync.updateOne({ syncId: SYNC_ATTEMPT_ID }, { lastUpdated: startedAt }, { upsert: true });
    console.log('⏱️  [LAZY_SYNC] Manifest stale. Refreshing...');
    await fetchUpcomingLaunches();
    await LaunchSync.updateOne({ syncId: 'GLOBAL_LAUNCH_SYNC' }, { lastUpdated: startedAt }, { upsert: true });
    console.log(`✅ [SYNC_COMPLETE] List manifest updated in ${Date.now() - startedAt.getTime()} ms`);
  })().finally(() => {
    manifestSyncInFlight = null;
  });
  return manifestSyncInFlight;
}

/**
 * Keeps the launch manifest fresh (hourly) without making visitors wait:
 * when it's stale, whatever is in Mongo is served and the sync runs after
 * the response. Only an empty database (first deploy) blocks on the sync.
 * After a failed attempt, no retry for SYNC_FAILURE_COOLDOWN_MS. Safe to call
 * from any page or route; never throws.
 */
export const ensureFreshLaunches = async () => {
  try {
    await connectDB();
    const [sync, attempt] = await Promise.all([
      LaunchSync.findOne({ syncId: 'GLOBAL_LAUNCH_SYNC' }).lean<{ lastUpdated?: Date }>(),
      LaunchSync.findOne({ syncId: SYNC_ATTEMPT_ID }).lean<{ lastUpdated?: Date }>(),
    ]);
    const now = Date.now();
    const age = sync?.lastUpdated ? now - new Date(sync.lastUpdated).getTime() : Infinity;
    if (age <= GLOBAL_SYNC_TTL_MS) return;
    const sinceAttempt = attempt?.lastUpdated ? now - new Date(attempt.lastUpdated).getTime() : Infinity;
    if (sinceAttempt < SYNC_FAILURE_COOLDOWN_MS && !manifestSyncInFlight) return; // recent attempt (failed or running elsewhere)

    if (age === Infinity && !(await Launch.exists({}))) {
      await syncManifest(); // nothing to show yet: this one visitor has to wait
      return;
    }
    runInBackground('manifest sync', syncManifest);
  } catch (err: unknown) {
    console.warn(`⚠️  [SYNC_ERROR] ${err instanceof Error ? err.message : String(err)} — serving cached data`);
  }
};

// --- Throttle status & idle-time prefetch --------------------------------

interface ThrottleStatus {
  limit: number;
  remaining: number;
  nextUseSecs?: number;
}

// Calling /api-throttle/ does NOT count against the budget itself (TSD
// excludes monitoring queries). The endpoint returns:
//   {
//     your_request_limit: 15,
//     limit_frequency_secs: 3600,
//     current_use: 12,
//     next_use_secs: 0,
//     ident: "..."
//   }
async function fetchThrottleStatus(): Promise<ThrottleStatus | null> {
  try {
    const res = await axios.get(`${LAUNCH_LIBRARY_API}/api-throttle/`, {
      timeout: 10000,
    });
    const data: any = res.data;
    const limit = data?.your_request_limit;
    const currentUse = data?.current_use;
    const nextUseSecs = data?.next_use_secs;
    if (typeof limit !== 'number' || typeof currentUse !== 'number') {
      console.warn('⚠️  [THROTTLE] Unexpected response shape:', data);
      return null;
    }
    return {
      limit,
      remaining: Math.max(0, limit - currentUse),
      nextUseSecs: typeof nextUseSecs === 'number' ? nextUseSecs : undefined,
    };
  } catch (err: any) {
    console.warn(`⚠️  [THROTTLE] Failed to read throttle: ${err?.message || 'unknown'}`);
    return null;
  }
}

/**
 * Spend any unused hourly API budget warming detailed payloads for the
 * upcoming launches closest to T-0 (most likely to be opened next). Without
 * this the unused calls expire silently at the hour boundary; with this they
 * pre-build the cache so a real-traffic spike doesn't have to.
 *
 * Skips launches whose `LaunchDetailed` cache is still inside the normal TTL.
 * Reserves `PREFETCH_RESERVE_CALLS` for user-triggered detail fetches during
 * the rest of the hour.
 */
export const prefetchDetailedLaunches = async () => {
  await connectDB();

  const throttle = await fetchThrottleStatus();
  if (!throttle) {
    console.log('🎯 [PREFETCH] Throttle status unavailable — skipping prefetch');
    return;
  }

  const budget = Math.max(0, throttle.remaining - PREFETCH_RESERVE_CALLS);
  const resetIn =
    throttle.nextUseSecs !== undefined ? ` (resets in ${throttle.nextUseSecs}s)` : '';

  if (budget === 0) {
    console.log(
      `🎯 [PREFETCH] Budget ${throttle.remaining}/${throttle.limit} − reserve ${PREFETCH_RESERVE_CALLS} = 0${resetIn}. Skipping.`
    );
    return;
  }

  const slots = Math.min(budget, PREFETCH_MAX_PER_RUN);
  console.log(
    `🎯 [PREFETCH] ${throttle.remaining}/${throttle.limit} remaining${resetIn}, reserving ${PREFETCH_RESERVE_CALLS}, prefetching up to ${slots} launches`
  );

  // Closest-to-T0 upcoming launches first. Over-fetch the list so we can skip
  // launches that already have fresh cache without running out of candidates.
  const candidates = await Launch.find({ date: { $gte: new Date() } })
    .sort({ date: 1 })
    .limit(PREFETCH_MAX_PER_RUN * 3)
    .select('id name')
    .lean();

  let fetched = 0;
  let skipped = 0;

  for (const candidate of candidates) {
    if (fetched >= slots) break;

    const cached: any = await LaunchDetailed.findOne({ id: candidate.id })
      .select('lastFetchedAt')
      .lean();
    if (cached?.lastFetchedAt) {
      const ageMs = Date.now() - new Date(cached.lastFetchedAt).getTime();
      if (ageMs < DETAILED_REFRESH_TTL_MS) {
        skipped++;
        continue;
      }
    }

    try {
      await fetchLaunchDetailed(candidate.id);
      fetched++;
      await new Promise((r) => setTimeout(r, PREFETCH_INTER_CALL_MS));
    } catch (err: any) {
      console.warn(
        `⚠️  [PREFETCH] Failed for ${candidate.id} (${candidate.name}): ${err?.message || 'unknown'}`
      );
    }
  }

  console.log(
    `✅ [PREFETCH] Done — fetched ${fetched}, skipped ${skipped} (cache still fresh)`
  );
};


/**
 * Fetch a single launch in DETAILED mode and upsert into LaunchDetailed.
 * Called lazily when a user opens a launch detail page. Also pushes any
 * date/status updates back into the Launch list doc so the manifest stays
 * accurate when scrubs happen.
 */
export const fetchLaunchDetailed = async (id: string, { blocking = false }: { blocking?: boolean } = {}) => {
  await connectDB();
  console.log(`📡 [SYNC_DETAILED] Fetching detailed data for ${id}...`);

  const response = await fetchWithRetry(
    // `/launches/{id}/`, not `/launches/upcoming/{id}/`: the upcoming route
    // stops serving a launch some time after liftoff, which would freeze
    // post-launch results (landings, deployment) at whatever we had cached.
    `${LAUNCH_LIBRARY_API}/launches/${id}/`,
    // A waiting visitor gets one short attempt; background refreshes retry.
    { params: { mode: 'detailed' }, timeout: blocking ? BLOCKING_TIMEOUT_MS : UPSTREAM_TIMEOUT_MS },
    blocking ? 1 : 2
  );

  const data = response.data;
  if (!data || !data.id) return null;

  const detailedDoc = await LaunchDetailed.findOneAndUpdate(
    { id: data.id },
    {
      ...data,
      id: data.id,
      slug: data.slug,
      date: data.net ? new Date(data.net) : null,
      lastFetchedAt: new Date(),
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  ).lean();

  // Reflect the most recent scrub/status update back into the list doc so the
  // manifest stays in sync without waiting on the hourly list refresh.
  await Launch.findOneAndUpdate(
    { id: data.id },
    {
      name: data.name,
      slug: data.slug,
      status: data.status,
      net_precision: data.net_precision,
      image: data.image,
      date: data.net ? new Date(data.net) : null,
      net: data.net ? new Date(data.net) : null,
      window_start: data.window_start ? new Date(data.window_start) : null,
      window_end: data.window_end ? new Date(data.window_end) : null,
      last_updated: data.last_updated ? new Date(data.last_updated) : null,
    },
    { new: true }
  );

  console.log(`✅ [SYNC_DETAILED] Cached detailed data for "${data.name}"`);
  return detailedDoc;
};

// Detailed refreshes: one per launch at a time, and a pause after a failure
// so a struggling upstream isn't hit on every visit (in-memory, per instance).
const detailedInFlight = new Map<string, Promise<unknown>>();
const detailedRetryAt = new Map<string, number>();

function refreshDetailed(id: string, opts: { blocking?: boolean } = {}) {
  const running = detailedInFlight.get(id);
  if (running) return running;
  const task = fetchLaunchDetailed(id, opts)
    .catch((err) => {
      detailedRetryAt.set(id, Date.now() + SYNC_FAILURE_COOLDOWN_MS);
      throw err;
    })
    .finally(() => detailedInFlight.delete(id));
  detailedInFlight.set(id, task);
  return task;
}

/**
 * Read a launch's detailed payload by slug. Fresh cache: served as is.
 * Stale cache: served at once, refreshed after the response (TTL 1 h, 5 min
 * inside the T-2h → T+10min critical window). No cache at all: one short
 * blocking fetch, falling back to the list doc so the page still renders.
 */
export const getOrFetchLaunchDetailedBySlug = async (slug: string) => {
  await connectDB();

  const listLaunch: any = await Launch.findOne({ slug }).lean();
  if (!listLaunch) return null;

  let detailed: any = await LaunchDetailed.findOne({ id: listLaunch.id }).lean();

  const now = Date.now();
  const launchTime = listLaunch.date ? new Date(listLaunch.date).getTime() : null;
  const hoursUntilLaunch = launchTime != null ? (launchTime - now) / (1000 * 60 * 60) : null;
  const inCriticalWindow =
    hoursUntilLaunch !== null && hoursUntilLaunch >= -0.167 && hoursUntilLaunch <= 2;

  const ttl = inCriticalWindow ? CRITICAL_REFRESH_TTL_MS : DETAILED_REFRESH_TTL_MS;
  const ageMs = detailed?.lastFetchedAt
    ? now - new Date(detailed.lastFetchedAt).getTime()
    : Infinity;
  const isStale = !detailed || ageMs > ttl;

  const coolingDown = (detailedRetryAt.get(listLaunch.id) ?? 0) > now;
  if (isStale && !coolingDown) {
    if (detailed) {
      runInBackground(`detailed refresh ${listLaunch.id}`, () => refreshDetailed(listLaunch.id));
    } else {
      try {
        const fresh = await refreshDetailed(listLaunch.id, { blocking: true });
        if (fresh) detailed = fresh;
      } catch (err: unknown) {
        console.warn(`⚠️  [DETAILED_FETCH] Failed for ${listLaunch.id}: ${err instanceof Error ? err.message : 'unknown'}. Serving list doc.`);
        // Try again properly once the response is out.
        detailedRetryAt.delete(listLaunch.id);
        runInBackground(`detailed retry ${listLaunch.id}`, () => refreshDetailed(listLaunch.id));
      }
    }
  } else if (!isStale) {
    const ageMin = Math.round(ageMs / 60000);
    console.log(
      `📦 [DETAILED_CACHE] HIT for "${listLaunch.name}" (age ${ageMin}min, critical=${inCriticalWindow})`
    );
  }

  // Graceful fallback: if we have no detailed doc at all (first visit + fetch
  // failed), return the list doc so the page still renders something.
  return detailed || listLaunch;
};

export const getUpcomingLaunches = async (limit = 30) => {
  await connectDB();
  const now = new Date();
  const launches = await Launch.find({ date: { $gte: now } })
    .sort({ date: 1 })
    .limit(limit)
    .lean();
  console.log(`📊 [QUERY] Returning ${launches.length} upcoming launches`);
  return launches;
};

export const getLaunchById = async (slug: string) => {
  await connectDB();
  return Launch.findOne({ slug }).lean();
};
