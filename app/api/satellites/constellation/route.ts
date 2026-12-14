import { NextRequest, NextResponse } from 'next/server';
import { getConstellation, isConstellationGroup } from '@/app/lib/services/constellationService';

export const dynamic = 'force-dynamic';

// GET /api/satellites/constellation?group=starlink
// The whole group as 3-line TLE text (name / line 1 / line 2), ~2 MB for
// Starlink before compression. The browser propagates every satellite itself.
export async function GET(request: NextRequest) {
  const group = request.nextUrl.searchParams.get('group') ?? '';
  if (!isConstellationGroup(group)) {
    return NextResponse.json({ message: 'Unknown constellation' }, { status: 400 });
  }

  try {
    const data = await getConstellation(group);
    if (!data) return NextResponse.json({ message: 'Constellation data unavailable' }, { status: 503 });
    return new NextResponse(data.text, {
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=7200',
        'X-Satellite-Count': String(data.count),
        'X-Fetched-At': data.fetchedAt.toISOString(),
      },
    });
  } catch (err) {
    console.error('❌ [CONSTELLATION_ROUTE_ERROR]:', err instanceof Error ? err.message : err);
    return NextResponse.json({ message: 'Failed to load constellation' }, { status: 502 });
  }
}
