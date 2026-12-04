import { describe, expect, it } from "vitest";
import {
  pvpResyncIntervalMs,
  realtimeRetryDelayMs,
  REALTIME_RETRY_BASE_MS,
  REALTIME_RETRY_MAX_MS,
} from "./pvp-realtime-policy";

describe("realtimeRetryDelayMs", () => {
  const noJitter = () => 0;

  it("doubles from the base delay", () => {
    expect(realtimeRetryDelayMs(0, noJitter)).toBe(REALTIME_RETRY_BASE_MS);
    expect(realtimeRetryDelayMs(1, noJitter)).toBe(REALTIME_RETRY_BASE_MS * 2);
    expect(realtimeRetryDelayMs(3, noJitter)).toBe(REALTIME_RETRY_BASE_MS * 8);
  });

  it("caps the delay and keeps jitter bounded", () => {
    expect(realtimeRetryDelayMs(20, noJitter)).toBe(REALTIME_RETRY_MAX_MS);
    const withJitter = realtimeRetryDelayMs(20, () => 0.999);
    expect(withJitter).toBeGreaterThan(REALTIME_RETRY_MAX_MS);
    expect(withJitter).toBeLessThan(REALTIME_RETRY_MAX_MS + 500);
  });
});

describe("pvpResyncIntervalMs", () => {
  it("polls rarely while realtime is healthy", () => {
    expect(pvpResyncIntervalMs("timed", true)).toBe(20_000);
    expect(pvpResyncIntervalMs("correspondence", true)).toBe(300_000);
    expect(pvpResyncIntervalMs("unlimited", true)).toBeNull();
  });

  it("falls back to fast polling when realtime is down, even without a clock", () => {
    expect(pvpResyncIntervalMs("timed", false)).toBe(4_000);
    expect(pvpResyncIntervalMs("correspondence", false)).toBe(15_000);
    expect(pvpResyncIntervalMs(null, false)).toBe(15_000);
  });
});
