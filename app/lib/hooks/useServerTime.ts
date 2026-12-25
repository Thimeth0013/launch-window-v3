'use client';

import { useSyncExternalStore } from 'react';

interface ServerTimeData {
  serverTime: string;
  timestamp: number;
  /** server time − client time, in ms (half the round trip is credited to the trip back). */
  offset: number;
}

// One clock for the whole page. Every component that calls useServerTime()
// shares this sync: one /api/time request on load, then one every 5 minutes
// while anything is subscribed — not one per component (the launch page alone
// had two clocks, each fetching on mount).

const RESYNC_MS = 5 * 60 * 1000;

let data: ServerTimeData | null = null;
let syncedAt = 0;
let inFlight: Promise<void> | null = null;
let timer: ReturnType<typeof setInterval> | null = null;
const listeners = new Set<() => void>();

function sync(): Promise<void> {
  if (inFlight) return inFlight;
  inFlight = (async () => {
    try {
      const requestTime = Date.now();
      const response = await fetch('/api/time', { cache: 'no-store' });
      const receiveTime = Date.now();
      const body = await response.json();
      const roundTripTime = receiveTime - requestTime;
      const offset = body.timestamp + roundTripTime / 2 - receiveTime;
      data = { serverTime: body.serverTime, timestamp: body.timestamp, offset };
    } catch (error) {
      console.error('[TIME_SYNC_ERROR]', error);
      // Fall back to the client clock, but keep a good earlier offset.
      if (!data) data = { serverTime: new Date().toISOString(), timestamp: Date.now(), offset: 0 };
      else data = { ...data };
    } finally {
      syncedAt = Date.now();
      inFlight = null;
      listeners.forEach((l) => l());
    }
  })();
  return inFlight;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) {
    if (!data || Date.now() - syncedAt > RESYNC_MS) void sync();
    timer = setInterval(sync, RESYNC_MS);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && timer) {
      clearInterval(timer);
      timer = null;
    }
  };
}

const getSnapshot = () => data;
const getServerSnapshot = () => null;

/** Current time on the server's clock. Stable across renders — safe in effect deps. */
function getServerTime(): Date {
  return new Date(Date.now() + (data?.offset ?? 0));
}

export function useServerTime() {
  const timeData = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  return { timeData, isLoading: timeData === null, getServerTime };
}
