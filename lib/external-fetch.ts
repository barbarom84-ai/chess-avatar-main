/** Default budget for calls to third-party APIs (Lichess, Chess.com, Resend...). */
export const EXTERNAL_FETCH_TIMEOUT_MS = 10_000;

type FetchInit = RequestInit & { next?: { revalidate?: number | false; tags?: string[] } };

function withTimeout(init: FetchInit | undefined, timeoutMs: number): FetchInit {
  const timeout = AbortSignal.timeout(timeoutMs);
  const signal = init?.signal ? AbortSignal.any([init.signal, timeout]) : timeout;
  return { ...init, signal };
}

/**
 * `fetch` with a timeout so a slow upstream cannot hold a serverless function until its
 * platform limit. Rejects like `fetch` on network errors and on timeout.
 */
export function fetchWithTimeout(
  url: string | URL,
  init?: FetchInit,
  timeoutMs = EXTERNAL_FETCH_TIMEOUT_MS
): Promise<Response> {
  return fetch(url, withTimeout(init, timeoutMs));
}

/**
 * Fetches JSON from a third-party API. Returns null instead of throwing when the request
 * fails, times out, returns a non-2xx status, or the body is not a JSON object/array.
 */
export async function fetchJsonSafe<T = unknown>(
  url: string | URL,
  init?: FetchInit,
  timeoutMs = EXTERNAL_FETCH_TIMEOUT_MS
): Promise<T | null> {
  try {
    const res = await fetchWithTimeout(url, init, timeoutMs);
    if (!res.ok) return null;
    const data: unknown = await res.json().catch(() => null);
    if (data === null || typeof data !== "object") return null;
    return data as T;
  } catch {
    return null;
  }
}

const CHESSCOM_API_HOST = "api.chess.com";

/** Archive URLs come from Chess.com's own response: only follow them if they stay on its API. */
export function isChessComApiUrl(raw: unknown): raw is string {
  if (typeof raw !== "string") return false;
  try {
    const url = new URL(raw);
    return url.protocol === "https:" && url.host === CHESSCOM_API_HOST;
  } catch {
    return false;
  }
}
