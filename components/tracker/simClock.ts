// Simulation time for the tracker: live server time plus an offset that grows
// while the clock plays faster (or backwards). Everything on the globe and in
// the panels reads `now()`, so scrubbing moves satellites, Earth's rotation
// and the launch trajectory together.

export const MAX_OFFSET_MS = 3 * 24 * 60 * 60 * 1000; // TLEs stay reasonable for a few days either way

export class SimClock {
  private offsetMs = 0;
  private rateValue = 1;
  private lastPerf = typeof performance !== 'undefined' ? performance.now() : 0;

  private liveNow: () => number = () => Date.now();

  /** Where "live" time comes from (the server-synced clock). */
  setLiveSource(fn: () => number) {
    this.liveNow = fn;
  }

  /** Advance the offset by the time since the last tick (call once per frame). */
  tick() {
    const p = performance.now();
    const dt = p - this.lastPerf;
    this.lastPerf = p;
    if (this.rateValue !== 1) {
      this.offsetMs += (this.rateValue - 1) * dt;
      if (Math.abs(this.offsetMs) >= MAX_OFFSET_MS) {
        this.offsetMs = Math.sign(this.offsetMs) * MAX_OFFSET_MS;
        this.rateValue = 1; // stop at the edge rather than spin past it
      }
    }
  }

  now(): Date {
    return new Date(this.liveNow() + this.offsetMs);
  }

  get offset() {
    return this.offsetMs;
  }

  get rate() {
    return this.rateValue;
  }

  setOffset(ms: number) {
    this.offsetMs = Math.max(-MAX_OFFSET_MS, Math.min(MAX_OFFSET_MS, ms));
  }

  setRate(rate: number) {
    this.lastPerf = performance.now();
    this.rateValue = rate;
  }

  goLive() {
    this.offsetMs = 0;
    this.setRate(1);
  }

  get isLive() {
    return this.rateValue === 1 && Math.abs(this.offsetMs) < 1000;
  }
}
