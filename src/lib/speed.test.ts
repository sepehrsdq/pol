import { describe, expect, it } from 'vitest';
import { SPEED_WINDOW_MS, SpeedMeter } from './speed';

const KB = 1024;
const MB = 1024 * 1024;

describe('SpeedMeter', () => {
  it('returns 0 until a full window has passed', () => {
    const meter = new SpeedMeter();
    expect(meter.sample(0, 0)).toBe(0);
    expect(meter.sample(512 * KB, 500)).toBe(0);
    expect(meter.sample(1024 * KB, 999)).toBe(0);
  });

  it('computes bytes per second after one window', () => {
    const meter = new SpeedMeter();
    meter.sample(0, 1000);
    expect(meter.sample(1024 * KB, 1000 + SPEED_WINDOW_MS)).toBe(MB);
  });

  it('keeps the previous rate through a short quiet gap instead of showing a tiny speed', () => {
    const meter = new SpeedMeter();
    meter.sample(0, 0);
    const first = meter.sample(2 * MB, 1000);
    expect(first).toBe(2 * MB);
    // The old 300 ms sampler would divide a few KB by the new tiny interval.
    expect(meter.sample(2 * MB + 4 * KB, 1100)).toBe(first);
  });

  it('blends a faster window without jumping to its raw value', () => {
    const meter = new SpeedMeter();
    meter.sample(0, 0);
    meter.sample(MB, 1000); // 1 MB/s
    const blended = meter.sample(MB + 4 * MB, 2000); // 4 MB/s this second
    expect(blended).toBeCloseTo(MB * 0.55 + 4 * MB * 0.45, 5);
    expect(blended).toBeGreaterThan(MB);
    expect(blended).toBeLessThan(4 * MB);
  });

  it('averages over a stall instead of counting the catch-up burst as peak speed', () => {
    const meter = new SpeedMeter();
    meter.sample(0, 0);
    meter.sample(MB, 1000);
    // Silence for 4 s, then the buffered burst arrives with the next sample.
    expect(meter.sample(5 * MB, 5000)).toBeCloseTo(MB, 5);
  });

  it('reset forgets the previous file', () => {
    const meter = new SpeedMeter();
    meter.sample(0, 0);
    expect(meter.sample(MB, 1000)).toBe(MB);
    meter.reset();
    expect(meter.sample(0, 5000)).toBe(0);
    expect(meter.sample(512 * KB, 6000)).toBe(512 * KB);
  });

  it('ignores non-finite readings', () => {
    const meter = new SpeedMeter();
    meter.sample(0, 0);
    const first = meter.sample(MB, 1000);
    expect(meter.sample(Number.NaN, 2000)).toBe(first);
    expect(meter.sample(2 * MB, Number.POSITIVE_INFINITY)).toBe(first);
  });
});
