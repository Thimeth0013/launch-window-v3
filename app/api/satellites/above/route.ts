import { NextRequest, NextResponse } from 'next/server';
import { ABOVE_CATEGORIES, getSatellitesAbove, N2yoBudgetError } from '@/app/lib/services/n2yoService';
import { parseObserver } from '../observer';

export const dynamic = 'force-dynamic';

// GET /api/satellites/above?lat=6.9&lng=79.9&category=52
// Everything in one N2YO category currently above the viewer's horizon.
// Without `lat`, returns the list of supported categories.
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  if (!params.has('lat')) {
    return NextResponse.json({ categories: ABOVE_CATEGORIES });
  }

  const observer = parseObserver(params);
  const category = params.get('category') ?? '1';
  if (!observer || !(category in ABOVE_CATEGORIES)) {
    return NextResponse.json({ message: 'Expected lat, lng and a supported category' }, { status: 400 });
  }

  try {
    const result = await getSatellitesAbove(observer.lat, observer.lng, category);
    return NextResponse.json(result, { headers: { 'Cache-Control': 'private, max-age=120' } });
  } catch (err) {
    if (err instanceof N2yoBudgetError) {
      return NextResponse.json({ message: err.message }, { status: 429 });
    }
    console.error('❌ [ABOVE_ROUTE_ERROR]:', err instanceof Error ? err.message : err);
    return NextResponse.json({ message: 'Failed to load satellites overhead' }, { status: 502 });
  }
}
