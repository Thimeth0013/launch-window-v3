'use client';

import { useCallback, useEffect, useState } from 'react';

export interface Observer {
  lat: number;
  lng: number;
}

export type GeoStatus = 'idle' | 'locating' | 'denied' | 'unavailable';

/**
 * The viewer's location, for pass predictions and "what's above me". Only
 * requested when the viewer asks (or when the browser already has permission
 * granted). Rounded to ~1 km here; the server coarsens further before calling
 * N2YO. Never stored.
 */
export function useObserver() {
  const [observer, setObserver] = useState<Observer | null>(null);
  const [status, setStatus] = useState<GeoStatus>('idle');

  const locate = useCallback(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setStatus('unavailable');
      return;
    }
    setStatus('locating');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setObserver({
          lat: Math.round(pos.coords.latitude * 100) / 100,
          lng: Math.round(pos.coords.longitude * 100) / 100,
        });
        setStatus('idle');
      },
      (err) => setStatus(err.code === err.PERMISSION_DENIED ? 'denied' : 'unavailable'),
      { enableHighAccuracy: false, timeout: 15_000, maximumAge: 30 * 60 * 1000 }
    );
  }, []);

  // If permission was granted on an earlier visit, don't make them click again.
  useEffect(() => {
    let cancelled = false;
    navigator.permissions
      ?.query({ name: 'geolocation' as PermissionName })
      .then((p) => {
        if (!cancelled && p.state === 'granted') locate();
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [locate]);

  return { observer, status, locate };
}
