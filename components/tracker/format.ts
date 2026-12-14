export function formatKm(km: number): string {
  return `${Math.round(km).toLocaleString('en-US')} km`;
}

export function formatSpeed(kmS: number): string {
  return `${kmS.toFixed(2)} km/s`;
}

export function formatLatLon(lat: number, lon: number): string {
  const ns = lat >= 0 ? 'N' : 'S';
  const ew = lon >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(2)}°${ns} ${Math.abs(lon).toFixed(2)}°${ew}`;
}

/** Minutes → "92 min", "11 h 58 min", "2 d 15 h". */
export function formatPeriod(min: number): string {
  if (min < 120) return `${min.toFixed(1)} min`;
  const h = Math.floor(min / 60);
  if (h < 48) return `${h} h ${Math.round(min - h * 60)} min`;
  return `${Math.floor(h / 24)} d ${h % 24} h`;
}

/** Signed offset from live, e.g. "+2 h 13 min", "−45 min". */
export function formatOffset(ms: number): string {
  const sign = ms < 0 ? '−' : '+';
  const totalMin = Math.round(Math.abs(ms) / 60_000);
  const d = Math.floor(totalMin / 1440);
  const h = Math.floor((totalMin % 1440) / 60);
  const m = totalMin % 60;
  const parts = [d ? `${d} d` : '', h ? `${h} h` : '', `${m} min`].filter(Boolean);
  return `${sign}${parts.join(' ')}`;
}

export function formatUtc(date: Date): string {
  return `${date.toISOString().slice(0, 10)} ${date.toISOString().slice(11, 19)} UTC`;
}

/** "Tonight 19:42" / "Tomorrow 05:10" / "Wed 17 Dec 20:01" in the viewer's zone. */
export function formatPassTime(unixSec: number, now = new Date()): string {
  const d = new Date(unixSec * 1000);
  const time = d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  const dayDiff = Math.round(
    (new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() -
      new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) /
      86_400_000
  );
  if (dayDiff === 0) return `${d.getHours() >= 17 ? 'Tonight' : 'Today'} ${time}`;
  if (dayDiff === 1) return `Tomorrow ${time}`;
  return `${d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })} ${time}`;
}

/** TLE age, e.g. "6 h old", "3 d old". */
export function formatAge(from: Date, now: Date): string {
  const h = (now.getTime() - from.getTime()) / 3_600_000;
  if (h < 1) return 'under 1 h old';
  if (h < 48) return `${Math.round(h)} h old`;
  return `${Math.round(h / 24)} d old`;
}
