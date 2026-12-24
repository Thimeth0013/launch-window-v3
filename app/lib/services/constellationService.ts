import connectDB from '../db/mongodb';
import ConstellationTle, { type IConstellationTle } from '../db/models/ConstellationTle';
import { getLayer } from '../satellites/layers';

// Whole satellite layers (every Starlink, every GPS satellite…) come from
// CelesTrak, not N2YO: N2YO only serves elements one satellite at a time
// (1000/hour), and Starlink alone is 11,000+ satellites. CelesTrak publishes
// each group as a single file, updated every few hours, and refuses (403)
// clients that re-download too often — so each group is downloaded at most
// every 6 h and we serve our own copy.
//
// Format: OMM as CSV, not TLE. Objects catalogued since 2026 have 6-digit
// NORAD ids, which the TLE format can't hold, so CelesTrak leaves them out of
// TLE output entirely (600+ of the newest Starlinks, at the time of writing).
// The CSV carries the same OMM fields as the JSON at about TLE size, and
// satellite.js reads the rows directly (json2satrec).
//
// Cached per CelesTrak group (doc key = group name), so a refused group
// doesn't stop the rest of a layer refreshing. A layer is assembled per
// request, each row tagged with its group in an extra GROUP column — that's
// what the ledger's sub-filters use (OneWeb vs Qianfan vs Kuiper…).

const TTL_MS = 6 * 60 * 60 * 1000;
const RETRY_AFTER_MS = 30 * 60 * 1000; // after a failed download, wait before trying again
// CelesTrak answers 403 to a client that re-downloads too often; asking again
// soon only extends the block.
const RETRY_AFTER_403_MS = 2 * 60 * 60 * 1000;
const BETWEEN_DOWNLOADS_MS = 250; // multi-group layers: don't burst CelesTrak
const HEADER_START = 'OBJECT_NAME,OBJECT_ID,EPOCH,';
/** Extra column the layer response adds: the CelesTrak group each satellite came from. */
export const GROUP_COLUMN = 'GROUP';

export function isLayer(id: string): boolean {
  return Boolean(getLayer(id));
}

/** Split one CSV line, honouring double quotes (CelesTrak doesn't quote today, but names could). */
function splitCsv(line: string): string[] {
  if (!line.includes('"')) return line.split(',');
  const out: string[] = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') {
      if (quoted && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else quoted = !quoted;
    } else if (c === ',' && !quoted) {
      out.push(cur);
      cur = '';
    } else cur += c;
  }
  out.push(cur);
  return out;
}

/** One group as normalised CSV text: no quotes, no commas inside fields. Empty string = nothing catalogued. */
async function downloadGroup(group: string): Promise<{ text: string; count: number }> {
  const res = await fetch(`https://celestrak.org/NORAD/elements/gp.php?GROUP=${encodeURIComponent(group)}&FORMAT=csv`, {
    cache: 'no-store', // up to ~2 MB: too big for the Next.js data cache; Mongo is the cache
    headers: { 'User-Agent': 'LaunchWindow satellite tracker' },
    signal: AbortSignal.timeout(30_000),
  });
  const raw = (await res.text()).trim();
  if (/^No GP data found/i.test(raw)) return { text: '', count: 0 }; // sent with a 404
  if (!res.ok) throw new Error(`CelesTrak ${group}: ${res.status}`);
  if (!raw.startsWith(HEADER_START)) throw new Error(`CelesTrak ${group}: unexpected response "${raw.slice(0, 60)}"`);
  const [headerLine, ...lines] = raw.split(/\r?\n/);
  const header = headerLine.split(',');
  const nameCol = header.indexOf('OBJECT_NAME');
  if (!header.includes('NORAD_CAT_ID')) throw new Error(`CelesTrak ${group}: no NORAD_CAT_ID column`);
  const rows = lines
    .map(splitCsv)
    .filter((r) => r.length === header.length)
    .map((r) => {
      r[nameCol] = r[nameCol].replace(/[,"]/g, ' ').trim();
      return r.join(',');
    });
  return { text: [headerLine, ...rows].join('\n'), count: rows.length };
}

const retryAfter = (lastError: string | null | undefined) => (/ 403$/.test(lastError ?? '') ? RETRY_AFTER_403_MS : RETRY_AFTER_MS);
const isOmmCsv = (doc: IConstellationTle | null) => Boolean(doc?.text?.startsWith(HEADER_START) || (doc?.fetchedAt && doc.text === ''));

/**
 * One CelesTrak group, refreshed when older than 6 h; the last good copy if
 * CelesTrak refuses. `text` null = never had it (then `retryAt` says when
 * we'll ask again).
 */
async function getGroup(group: string): Promise<{ text: string | null; fetchedAt: Date | null; retryAt: Date | null; downloaded: boolean }> {
  const found = await ConstellationTle.findOne({ group }).lean<IConstellationTle>();
  // Recognised by its header, not a stored flag: a pre-OMM copy (TLE text)
  // counts as nothing. (A schema flag also breaks in dev, where hot reload
  // keeps the old model and strict mode drops the new field.)
  const doc = isOmmCsv(found) ? found : null;
  const now = Date.now();
  const fresh = doc?.fetchedAt && now - new Date(doc.fetchedAt).getTime() < TTL_MS;
  const nextTry = found?.lastError && found.lastAttempt ? new Date(found.lastAttempt).getTime() + retryAfter(found.lastError) : 0;

  if (!fresh && now >= nextTry) {
    try {
      const { text, count } = await downloadGroup(group);
      const fetchedAt = new Date();
      await ConstellationTle.updateOne(
        { group },
        { $set: { text, count, fetchedAt, lastAttempt: fetchedAt, lastError: null } },
        { upsert: true }
      );
      console.log(`🛰️  [CELESTRAK] ${group}: ${count} satellites`);
      return { text, fetchedAt, retryAt: null, downloaded: true };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'download failed';
      console.warn(`💥 [CELESTRAK] ${group}: ${message}`);
      const attempt = new Date();
      await ConstellationTle.updateOne({ group }, { $set: { lastAttempt: attempt, lastError: message } }, { upsert: true });
      if (doc) return { text: doc.text, fetchedAt: new Date(doc.fetchedAt!), retryAt: null, downloaded: true };
      return { text: null, fetchedAt: null, retryAt: new Date(attempt.getTime() + retryAfter(message)), downloaded: true };
    }
  }

  if (doc) return { text: doc.text, fetchedAt: new Date(doc.fetchedAt!), retryAt: null, downloaded: false };
  return { text: null, fetchedAt: null, retryAt: nextTry ? new Date(nextTry) : null, downloaded: false };
}

export type LayerResult =
  | { ok: true; text: string; count: number; fetchedAt: Date; missingGroups: string[] }
  | { ok: false; retryAt: Date | null };

/**
 * The layer as OMM CSV: header row (+ GROUP), then one row per satellite,
 * deduplicated — a satellite belongs to the first of the layer's groups that
 * lists it. Groups CelesTrak won't give us yet are left out and named in
 * `missingGroups`; if that's all of them, `ok: false` with when to try again.
 */
export async function getConstellation(layerId: string): Promise<LayerResult> {
  const layer = getLayer(layerId);
  if (!layer) return { ok: false, retryAt: null };
  await connectDB();

  let header: string | null = null;
  const rows: string[] = [];
  const seen = new Set<string>();
  const missingGroups: string[] = [];
  let oldest: Date | null = null;
  let retryAt: Date | null = null;
  let lastDownloaded = false;

  for (const { id: group } of layer.groups) {
    if (lastDownloaded) await new Promise((r) => setTimeout(r, BETWEEN_DOWNLOADS_MS));
    const got = await getGroup(group);
    lastDownloaded = got.downloaded;
    if (got.text === null) {
      missingGroups.push(group);
      if (got.retryAt && (!retryAt || got.retryAt < retryAt)) retryAt = got.retryAt;
      continue;
    }
    if (got.fetchedAt && (!oldest || got.fetchedAt < oldest)) oldest = got.fetchedAt;
    if (!got.text) continue; // nothing catalogued in this group
    const [groupHeader, ...lines] = got.text.split('\n');
    if (header === null) header = groupHeader;
    else if (groupHeader !== header) {
      console.warn(`💥 [CELESTRAK] ${group}: column layout differs from the rest of ${layerId} — skipped`);
      missingGroups.push(group);
      continue;
    }
    const idCol = header.split(',').indexOf('NORAD_CAT_ID');
    for (const line of lines) {
      const id = line.split(',', idCol + 1)[idCol];
      if (!id || seen.has(id)) continue;
      seen.add(id);
      rows.push(`${line},${group}`);
    }
  }

  // Groups missing, but an older whole-layer copy exists (cached before layers
  // were assembled per group): serve that, complete, without GROUP — the
  // ledger then just has no sub-filter until the groups come through.
  if (missingGroups.length && !layer.groups.some((g) => g.id === layerId)) {
    const legacy = await ConstellationTle.findOne({ group: layerId }).lean<IConstellationTle>();
    if (legacy?.text?.startsWith(HEADER_START) && legacy.fetchedAt && legacy.count > rows.length) {
      return { ok: true, text: legacy.text, count: legacy.count, fetchedAt: new Date(legacy.fetchedAt), missingGroups };
    }
  }

  if (!header || rows.length === 0) return { ok: false, retryAt };
  return {
    ok: true,
    text: [`${header},${GROUP_COLUMN}`, ...rows].join('\n'),
    count: rows.length,
    fetchedAt: oldest ?? new Date(),
    missingGroups,
  };
}
