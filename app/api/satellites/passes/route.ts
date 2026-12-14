import { NextRequest, NextResponse } from 'next/server';
import { getVisualPasses, N2yoBudgetError } from '@/app/lib/services/n2yoService';
import { isValidNoradId } from '@/app/lib/satellites/catalog';
import { parseObserver } from '../observer';

export const dynamic = 'force-dynamic';

// GET /api/satellites/passes?id=25544&lat=6.9&lng=79.9
// Visible passes over the next few days for one satellite. The location is
// rounded before it's sent to N2YO (see n2yoService).
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const id = params.get('id') ?? '';
  const observer = parseObserver(params);
  if (!isValidNoradId(id) || !observer) {
    return NextResponse.json({ message: 'Expected id, lat and lng' }, { status: 400 });
  }

  try {
    const passes = await getVisualPasses(id, observer.lat, observer.lng);
    return NextResponse.json({ passes }, { headers: { 'Cache-Control': 'private, max-age=600' } });
  } catch (err) {
    if (err instanceof N2yoBudgetError) {
      return NextResponse.json({ message: err.message }, { status: 429 });
    }
    console.error('❌ [PASSES_ROUTE_ERROR]:', err instanceof Error ? err.message : err);
    return NextResponse.json({ message: 'Failed to load passes' }, { status: 502 });
  }
}
