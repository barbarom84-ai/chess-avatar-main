export const REALTIME_RETRY_BASE_MS = 1_000;
export const REALTIME_RETRY_MAX_MS = 30_000;
const REALTIME_RETRY_JITTER_MS = 500;

/** Exponential backoff (capped) with jitter for re-subscribing a dropped realtime channel. */
export function realtimeRetryDelayMs(attempt: number, random: () => number = Math.random): number {
  const exp = Math.min(REALTIME_RETRY_MAX_MS, REALTIME_RETRY_BASE_MS * 2 ** Math.max(0, attempt));
  return exp + Math.floor(random() * REALTIME_RETRY_JITTER_MS);
}

/**
 * Background resync period for a game in progress. With realtime healthy polling only
 * re-anchors clocks; without it polling is the transport. `null` means no polling.
 */
export function pvpResyncIntervalMs(
  clockMode: string | null | undefined,
  realtimeHealthy: boolean
): number | null {
  const timed = clockMode === "timed";
  const clocked = timed || clockMode === "correspondence";
  if (realtimeHealthy) {
    if (!clocked) return null;
    return timed ? 20_000 : 300_000;
  }
  return timed ? 4_000 : 15_000;
}
