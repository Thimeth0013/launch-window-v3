// NASA moved APOD to science.nasa.gov; the old api.nasa.gov/planetary/apod
// endpoint stopped working. The new one still takes an api.nasa.gov key.
// Its shape differs from the old API:
// - `url` is the article page, not the picture; the picture is `hdurl`
//   (full resolution, often several MB).
// - `explanation` / `credit` / `copyright` are HTML.
// - `thumbs` is disabled, so videos have no thumbnail (and no slide).
const APOD_URL = 'https://science.nasa.gov/wp-json/wp/v2/apod-basic/';
const APOD_CACHE_SECONDS = 60 * 60; // 1h — APOD changes once daily
const APOD_DISPLAY_WIDTH = 1920; // resized rendition for the carousel background

/** Normalised APOD, in the shape the homepage carousel reads. */
export interface Apod {
  date: string;
  title: string;
  /** Plain text. */
  explanation: string;
  /** Image to display — a resized rendition when available. Empty for non-image posts. */
  url: string;
  /** Full-resolution image (the "View HD" link). */
  hdurl?: string;
  /** NASA's article page for the post. */
  permalink?: string;
  media_type: 'image' | 'video' | string;
  copyright?: string;
  alt?: string;
  /** No longer provided by NASA; kept so callers that check it compile. */
  thumbnail_url?: string;
}

interface RawApod {
  date?: string;
  title?: string;
  permalink?: string;
  media_type?: string;
  explanation?: string;
  credit?: string;
  copyright?: string;
  alt?: string;
  url?: string;
  hdurl?: string;
}

// Fetched server-side with Next.js fetch caching. A failure (rate limit,
// network, key missing) returns null so the homepage drops the APOD slide
// instead of breaking the layout.
export async function getApod(): Promise<Apod | null> {
  const apiKey = process.env.NASA_API_KEY;
  if (!apiKey) {
    console.warn('⚠️  [APOD] NASA_API_KEY not set — skipping fetch');
    return null;
  }

  try {
    const res = await fetch(`${APOD_URL}?api_key=${apiKey}`, {
      next: { revalidate: APOD_CACHE_SECONDS },
    });

    if (!res.ok) {
      console.warn(`⚠️  [APOD] ${res.status} ${res.statusText}`);
      return null;
    }

    const body = (await res.json()) as RawApod | RawApod[];
    const apod = normalise(Array.isArray(body) ? body[0] : body);
    const problem = apodProblem(apod);
    if (problem) {
      console.warn(`⚠️  [APOD] ignoring response: ${problem}`);
      return null;
    }
    return apod;
  } catch (err: unknown) {
    console.warn(`⚠️  [APOD] fetch failed: ${err instanceof Error ? err.message : 'unknown'}`);
    return null;
  }
}

function normalise(raw: RawApod | undefined): Apod | null {
  if (!raw || typeof raw !== 'object') return null;
  const isImage = raw.media_type === 'image';
  const full = raw.hdurl || '';
  return {
    date: raw.date ?? '',
    title: htmlToText(raw.title ?? ''),
    explanation: htmlToText(raw.explanation ?? '').replace(/^Explanation:\s*/i, ''),
    url: isImage ? displayRendition(full) : '',
    hdurl: full || undefined,
    permalink: raw.permalink || raw.url || undefined,
    media_type: raw.media_type ?? '',
    copyright: raw.copyright ? htmlToText(raw.copyright) : undefined,
    alt: raw.alt ? htmlToText(raw.alt) : undefined,
  };
}

// assets.science.nasa.gov serves resized copies under /dynamicimage/ — the
// same file at 1920px wide is ~0.5 MB instead of ~4 MB. Anything that isn't a
// recognisable asset URL is used as-is.
function displayRendition(src: string): string {
  try {
    const u = new URL(src);
    if (u.hostname !== 'assets.science.nasa.gov') return src;
    if (u.pathname.startsWith('/content/dam/')) {
      u.pathname = u.pathname.replace('/content/dam/', '/dynamicimage/assets/');
    } else if (!u.pathname.startsWith('/dynamicimage/')) {
      return src;
    }
    u.search = '';
    u.searchParams.set('w', String(APOD_DISPLAY_WIDTH));
    u.searchParams.set('fit', 'clip');
    return u.toString();
  } catch {
    return src;
  }
}

const ENTITIES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
  rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', ndash: '–', mdash: '—', hellip: '…',
};

function htmlToText(html: string): string {
  return html
    .replace(/<[^>]*>/g, '')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, name) => ENTITIES[name.toLowerCase()] ?? m)
    .replace(/\s+/g, ' ')
    .trim();
}

// APOD is a "today" feature, but the Next.js fetch cache keeps serving the
// last good response for as long as revalidation keeps failing, so a dead
// upstream used to leave production showing a weeks-old entry. A broken
// scrape can also come back with a generic "NASA Science" title. This check
// runs on every read, cached or not, so a stale or broken entry hides the
// slide instead.
const APOD_MAX_AGE_DAYS = 2; // APOD dates are US Eastern; allow for that plus a late post
const PLACEHOLDER_TITLES = new Set(['nasa science', 'nasa', 'astronomy picture of the day']);

function apodProblem(apod: Apod | null): string | null {
  if (!apod) return 'empty payload';
  if (!apod.title || PLACEHOLDER_TITLES.has(apod.title.toLowerCase())) {
    return `placeholder title "${apod.title}"`;
  }
  if (!apod.url) return `no displayable image (media_type "${apod.media_type}")`;

  const published = Date.parse(`${apod.date}T00:00:00Z`);
  if (Number.isNaN(published)) return `bad date "${apod.date}"`;
  const ageDays = (Date.now() - published) / 86_400_000;
  if (ageDays > APOD_MAX_AGE_DAYS) return `stale (dated ${apod.date})`;

  return null;
}
