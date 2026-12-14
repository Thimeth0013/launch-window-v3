/// <reference lib="webworker" />
// Propagates a whole constellation (10,000+ Starlinks) off the main thread.
// The globe asks for positions a few times a second and extrapolates between
// answers with each satellite's velocity, so rendering never waits on SGP4.
import { twoline2satrec, propagate, type SatRec, type PositionAndVelocity } from 'satellite.js';

type InMsg =
  | { type: 'init'; lines: string[] } // line1, line2, line1, line2, …
  | { type: 'propagate'; t: number }; // simulated time, ms

let satrecs: (SatRec | null)[] = [];

self.onmessage = (e: MessageEvent<InMsg>) => {
  const msg = e.data;
  if (msg.type === 'init') {
    satrecs = [];
    for (let i = 0; i + 1 < msg.lines.length; i += 2) {
      try {
        satrecs.push(twoline2satrec(msg.lines[i], msg.lines[i + 1]));
      } catch {
        satrecs.push(null);
      }
    }
    (self as unknown as Worker).postMessage({ type: 'ready', count: satrecs.length });
    return;
  }

  if (msg.type === 'propagate') {
    const n = satrecs.length;
    // ECI km and km/s; NaN marks a satellite that couldn't be propagated (decayed etc.).
    const pos = new Float32Array(n * 3);
    const vel = new Float32Array(n * 3);
    const date = new Date(msg.t);
    for (let i = 0; i < n; i++) {
      const s = satrecs[i];
      let pv: PositionAndVelocity | null = null;
      if (s) {
        try {
          pv = propagate(s, date) as PositionAndVelocity | null;
        } catch {
          pv = null;
        }
      }
      const j = i * 3;
      if (pv && pv.position && typeof pv.position === 'object' && pv.velocity && typeof pv.velocity === 'object') {
        pos[j] = pv.position.x; pos[j + 1] = pv.position.y; pos[j + 2] = pv.position.z;
        vel[j] = pv.velocity.x; vel[j + 1] = pv.velocity.y; vel[j + 2] = pv.velocity.z;
      } else {
        pos[j] = pos[j + 1] = pos[j + 2] = NaN;
      }
    }
    (self as unknown as Worker).postMessage({ type: 'positions', t: msg.t, pos, vel }, [pos.buffer, vel.buffer]);
  }
};
