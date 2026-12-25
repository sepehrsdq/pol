/**
 * Smoothed transfer rate for the progress UI.
 *
 * Progress events arrive in bursts: a sender fills its data-channel buffer at
 * once and then waits for it to drain, and a receiver sees data arrive in
 * bursts over a relay. Computing speed from the last 300 ms let one quiet
 * window turn a healthy transfer's ETA into hours. This meter only commits a
 * new rate after at least a second, averages over the whole interval (quiet
 * time included), and blends each window into the previous one.
 */

export const SPEED_WINDOW_MS = 1000;
/** Weight of the newest window in the smoothed rate. */
const BLEND = 0.45;

export class SpeedMeter {
  private started = false;
  private anchorTime = 0;
  private anchorBytes = 0;
  private rate = 0;

  /** Forget the current file; the next file starts with an unknown rate. */
  reset(): void {
    this.started = false;
    this.anchorTime = 0;
    this.anchorBytes = 0;
    this.rate = 0;
  }

  /** Feed a progress reading; returns bytes per second, or 0 until known. */
  sample(done: number, now: number): number {
    if (!Number.isFinite(done) || !Number.isFinite(now)) return this.rate;
    if (!this.started) {
      this.started = true;
      this.anchorTime = now;
      this.anchorBytes = done;
      return this.rate;
    }
    const elapsed = now - this.anchorTime;
    if (elapsed < SPEED_WINDOW_MS) return this.rate;
    const gained = Math.max(0, done - this.anchorBytes);
    const instant = (gained * 1000) / elapsed;
    this.rate = this.rate > 0 ? this.rate * (1 - BLEND) + instant * BLEND : instant;
    this.anchorTime = now;
    this.anchorBytes = done;
    return this.rate;
  }
}
