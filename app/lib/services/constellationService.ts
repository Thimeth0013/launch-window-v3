import connectDB from '../db/mongodb';
import ConstellationTle, { type IConstellationTle } from '../db/models/ConstellationTle';

// Whole constellations come from CelesTrak, not N2YO: N2YO only serves TLEs
// one satellite at a time (1000/hour), and Starlink alone is 10,000+
// satellites. CelesTrak publishes each group as a single file, updated every
// few hours, and asks clients not to re-download more often than that — so we
// download at most every 6 h and serve our own copy.

export const CONSTELLATIONS = {
  starlink: {
    label: 'Starlink',
    url: 'https://celestrak.org/NORAD/elements/gp.php?GROUP=starlink&FORMAT=tle',
  },
} as const;

export type ConstellationGroup = keyof typeof CONSTELLATIONS;

const TTL_MS = 6 * 60 * 60 * 1000;
const RETRY_AFTER_MS = 30 * 60 * 1000; // after a failed download, wait before trying again
const MIN_EXPECTED = 100; // sanity check: a real group file has far more entries

export function isConstellationGroup(g: string): g is ConstellationGroup {
  return Object.prototype.hasOwnProperty.call(CONSTELLATIONS, g);
}

async function download(group: ConstellationGroup): Promise<{ text: string; count: number }> {
  const res = await fetch(CONSTELLATIONS[group].url, {
    cache: 'no-store', // ~2 MB: too big for the Next.js data cache; Mongo is the cache
    headers: { 'User-Agent': 'LaunchWindow satellite tracker' },
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`CelesTrak ${res.status}`);
  const raw = await res.text();

  // Keep well-formed 3-line entries only; trim the padded names.
  const lines = raw.split(/\r?\n/);
  const out: string[] = [];
  for (let i = 0; i + 2 < lines.length; ) {
    const [name, l1, l2] = [lines[i], lines[i + 1], lines[i + 2]];
    if (l1?.startsWith('1 ') && l2?.startsWith('2 ')) {
      out.push(name.trim(), l1.trimEnd(), l2.trimEnd());
      i += 3;
    } else {
      i += 1;
    }
  }
  const count = out.length / 3;
  if (count < MIN_EXPECTED) throw new Error(`CelesTrak returned only ${count} entries`);
  return { text: out.join('\n'), count };
}

/**
 * The group's TLE file, refreshed when older than 6 h. Falls back to the last
 * good copy if CelesTrak is unreachable; null only if we've never had one.
 */
export async function getConstellation(
  group: ConstellationGroup
): Promise<{ text: string; count: number; fetchedAt: Date } | null> {
  await connectDB();
  const doc = await ConstellationTle.findOne({ group }).lean<IConstellationTle>();
  const now = Date.now();
  const fresh = doc?.fetchedAt && now - new Date(doc.fetchedAt).getTime() < TTL_MS;
  const recentlyFailed = doc?.lastAttempt && !fresh && now - new Date(doc.lastAttempt).getTime() < RETRY_AFTER_MS;

  if (!fresh && !recentlyFailed) {
    try {
      const { text, count } = await download(group);
      const fetchedAt = new Date();
      await ConstellationTle.updateOne(
        { group },
        { $set: { text, count, fetchedAt, lastAttempt: fetchedAt, lastError: null } },
        { upsert: true }
      );
      console.log(`🛰️  [CELESTRAK] ${group}: ${count} TLEs`);
      return { text, count, fetchedAt };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'download failed';
      console.warn(`💥 [CELESTRAK] ${group}: ${message}`);
      await ConstellationTle.updateOne(
        { group },
        { $set: { lastAttempt: new Date(), lastError: message } },
        { upsert: true }
      );
    }
  }

  if (doc?.text && doc.fetchedAt) return { text: doc.text, count: doc.count, fetchedAt: new Date(doc.fetchedAt) };
  return null;
}
