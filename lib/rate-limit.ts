import { NextResponse, type NextRequest } from "next/server";

type Bucket = { count: number; resetAt: number };
export type RateLimitResult = { ok: true } | { ok: false; retryAfterSec: number };

const buckets = new Map<string, Bucket>();
const CLEANUP_EVERY = 500;
const REDIS_TIMEOUT_MS = 800;

const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

function clientKey(req: NextRequest): string {
  const forwarded =
    req.headers.get("x-vercel-forwarded-for") ?? req.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0]?.trim() || "unknown";
  }
  return req.headers.get("x-real-ip") || "unknown";
}

/**
 * Each route gets its own bucket: with a single per-IP bucket, polling a game (max 180)
 * used up the allowance of game creation / rematch (max 10).
 */
function routeKey(req: NextRequest): string {
  const pathname = new URL(req.url).pathname.replace(UUID_RE, ":id");
  return `${req.method} ${pathname}`;
}

function memoryRateLimit(key: string, windowMs: number, max: number): RateLimitResult {
  const now = Date.now();
  let bucket = buckets.get(key);
  if (!bucket || now >= bucket.resetAt) {
    bucket = { count: 0, resetAt: now + windowMs };
    buckets.set(key, bucket);
  }

  bucket.count += 1;

  if (buckets.size > CLEANUP_EVERY) {
    for (const [k, b] of buckets) {
      if (now >= b.resetAt) buckets.delete(k);
    }
  }

  if (bucket.count > max) {
    const retryAfterSec = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
    return { ok: false, retryAfterSec };
  }
  return { ok: true };
}

function redisConfig(): { url: string; token: string } | null {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;
  return { url: url.replace(/\/+$/, ""), token };
}

/** Fixed window shared by every serverless instance (Upstash REST pipeline). */
async function redisRateLimit(
  cfg: { url: string; token: string },
  key: string,
  windowMs: number,
  max: number
): Promise<RateLimitResult | null> {
  try {
    const res = await fetch(`${cfg.url}/pipeline`, {
      method: "POST",
      headers: { Authorization: `Bearer ${cfg.token}`, "Content-Type": "application/json" },
      body: JSON.stringify([
        ["INCR", `rl:${key}`],
        ["PEXPIRE", `rl:${key}`, String(windowMs), "NX"],
        ["PTTL", `rl:${key}`],
      ]),
      signal: AbortSignal.timeout(REDIS_TIMEOUT_MS),
      cache: "no-store",
    });
    if (!res.ok) return null;
    const data = (await res.json().catch(() => null)) as
      | Array<{ result?: unknown; error?: unknown } | null>
      | null;
    if (!Array.isArray(data)) return null;
    const count = data[0]?.result;
    const pttl = data[2]?.result;
    if (typeof count !== "number") return null;
    if (count > max) {
      const ttlMs = typeof pttl === "number" && pttl > 0 ? pttl : windowMs;
      return { ok: false, retryAfterSec: Math.max(1, Math.ceil(ttlMs / 1000)) };
    }
    return { ok: true };
  } catch {
    return null;
  }
}

/**
 * Per-route, per-IP rate limit. Uses Upstash Redis when UPSTASH_REDIS_REST_URL/TOKEN are set
 * (global across instances); otherwise, or if Redis is unreachable, falls back to an
 * in-memory window that only holds per instance.
 */
export async function rateLimit(
  req: NextRequest,
  options: { windowMs: number; max: number }
): Promise<RateLimitResult> {
  return rateLimitKey(`${routeKey(req)}|${clientKey(req)}`, options);
}

/** Returns a 429 response when the caller is over the limit, otherwise null. */
export async function rateLimitOrResponse(
  req: NextRequest,
  options: { windowMs: number; max: number }
): Promise<NextResponse | null> {
  const limited = await rateLimit(req, options);
  if (limited.ok) return null;
  return NextResponse.json(
    { error: "Too many requests" },
    { status: 429, headers: { "Retry-After": String(limited.retryAfterSec) } }
  );
}

/** Same as rateLimit, keyed by an arbitrary identifier (e.g. a user id) instead of the IP. */
export async function rateLimitKey(
  key: string,
  options: { windowMs: number; max: number }
): Promise<RateLimitResult> {
  const cfg = redisConfig();
  if (cfg) {
    const shared = await redisRateLimit(cfg, key, options.windowMs, options.max);
    if (shared) return shared;
  }
  return memoryRateLimit(key, options.windowMs, options.max);
}
