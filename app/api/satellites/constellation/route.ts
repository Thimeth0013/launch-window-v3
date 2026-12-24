import { NextRequest, NextResponse } from 'next/server';
import { getConstellation, isLayer } from '@/app/lib/services/constellationService';

export const dynamic = 'force-dynamic';
// A multi-group layer's first download makes several CelesTrak requests.
export const maxDuration = 60;

// GET /api/satellites/constellation?layer=starlink
// Every satellite in the layer (see app/lib/satellites/layers.ts) as OMM CSV:
// a header row, then one row per satellite, with a trailing GROUP column (the
// CelesTrak group it came from) when available. ~1.7 MB for Starlink before
// compression. The browser propagates every satellite itself.
//
// 503 when CelesTrak hasn't given us the layer yet; `retryAt` says when the
// server will ask again (it backs off after a refusal rather than retrying).
export async function GET(request: NextRequest) {
  const layer = request.nextUrl.searchParams.get('layer') ?? '';
  if (!isLayer(layer)) {
    return NextResponse.json({ message: 'Unknown layer' }, { status: 400 });
  }

  try {
    const data = await getConstellation(layer);
    if (!data.ok) {
      const retryAt = data.retryAt?.toISOString() ?? null;
      return NextResponse.json(
        { message: 'Layer data unavailable — CelesTrak has not provided it yet', retryAt },
        {
          status: 503,
          headers: data.retryAt
            ? { 'Retry-After': String(Math.max(60, Math.round((data.retryAt.getTime() - Date.now()) / 1000))) }
            : undefined,
        }
      );
    }
    return new NextResponse(data.text, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=7200',
        'X-Satellite-Count': String(data.count),
        'X-Fetched-At': data.fetchedAt.toISOString(),
        'X-Missing-Groups': data.missingGroups.join(','),
      },
    });
  } catch (err) {
    console.error('❌ [CONSTELLATION_ROUTE_ERROR]:', err instanceof Error ? err.message : err);
    return NextResponse.json({ message: 'Failed to load layer' }, { status: 502 });
  }
}
