import { NextRequest, NextResponse } from 'next/server';
import { ensureFreshTles, getTleForId, getTrackedSatellites, N2yoBudgetError } from '@/app/lib/services/n2yoService';
import { isValidNoradId } from '@/app/lib/satellites/catalog';

export const dynamic = 'force-dynamic';

// GET /api/satellites/tle           → the default catalogue (refreshing stale TLEs)
// GET /api/satellites/tle?id=25544  → one satellite by NORAD id (used to add a
//                                     satellite from "What's above me" to the globe)
export async function GET(request: NextRequest) {
  const id = request.nextUrl.searchParams.get('id');

  try {
    if (id !== null) {
      if (!isValidNoradId(id)) {
        return NextResponse.json({ message: 'Invalid NORAD id' }, { status: 400 });
      }
      const satellite = await getTleForId(id);
      if (!satellite) return NextResponse.json({ message: 'No TLE for this object' }, { status: 404 });
      return NextResponse.json({ satellite }, { headers: { 'Cache-Control': 'public, s-maxage=3600' } });
    }

    try {
      await ensureFreshTles();
    } catch (err) {
      console.warn(`⚠️ [TLE_ROUTE] refresh failed: ${err instanceof Error ? err.message : 'unknown'}`);
    }
    const satellites = await getTrackedSatellites();
    return NextResponse.json(
      { satellites, fetchedAt: new Date().toISOString() },
      { headers: { 'Cache-Control': 'public, s-maxage=1800, stale-while-revalidate=600' } }
    );
  } catch (err) {
    if (err instanceof N2yoBudgetError) {
      return NextResponse.json({ message: err.message }, { status: 429 });
    }
    console.error('❌ [TLE_ROUTE_ERROR]:', err instanceof Error ? err.message : err);
    return NextResponse.json({ message: 'Failed to load TLE' }, { status: 502 });
  }
}
