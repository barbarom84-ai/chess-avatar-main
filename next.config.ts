import path from "node:path";
import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";

const projectRoot = path.dirname(fileURLToPath(import.meta.url));

/** Defense-in-depth; tuned for Next.js, Supabase, Stripe redirect, Lichess/Chess.com fetches, Stockfish WASM. */
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' https://va.vercel-scripts.com https://eu-assets.i.posthog.com",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "connect-src 'self' https://*.supabase.co https://*.supabase.io wss://*.supabase.co https://api.stripe.com https://r.stripe.com https://lichess.org https://lichess1.org https://api.chess.com https://www.chess.com https://images.chesscomfiles.com https://api.resend.com https://*.ingest.sentry.io https://eu.i.posthog.com https://eu-assets.i.posthog.com https://vitals.vercel-insights.com https://va.vercel-scripts.com",
  "worker-src 'self' blob:",
  "frame-src https://js.stripe.com https://hooks.stripe.com https://checkout.stripe.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self' https://checkout.stripe.com https://billing.stripe.com",
  "frame-ancestors 'none'",
  "upgrade-insecure-requests",
].join("; ");

const nextConfig: NextConfig = {
  /** Avoid inferring workspace root from a parent-folder package-lock.json (e.g. under the user profile). */
  outputFileTracingRoot: projectRoot,
  env: {
    NEXT_PUBLIC_BUILD_TIME: new Date().toISOString(),
  },
  webpack(config) {
    config.module.rules.push({
      test: /\.pgn$/i,
      type: "asset/source",
    });
    return config;
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'images.chesscomfiles.com',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'lichess1.org',
        pathname: '/**',
      },
    ],
  },
  headers: async () => {
    // Static assets keep stable URLs (no content hash), so they are not marked immutable:
    // a long max-age plus stale-while-revalidate avoids re-validating them on every visit
    // while still picking up a new engine build within a week.
    const engineCache = "public, max-age=604800, stale-while-revalidate=2592000";
    const imageCache = "public, max-age=2592000, stale-while-revalidate=2592000";
    return [
      {
        // Headers pour les fichiers WASM
        source: '/:path*.wasm',
        headers: [
          {
            key: 'Content-Type',
            value: 'application/wasm',
          },
        ],
      },
      { source: '/:file(stockfish.*)', headers: [{ key: 'Cache-Control', value: engineCache }] },
      { source: '/chessavatar/:path*', headers: [{ key: 'Cache-Control', value: engineCache }] },
      { source: '/pieces/:path*', headers: [{ key: 'Cache-Control', value: imageCache }] },
      { source: '/personalities/:path*', headers: [{ key: 'Cache-Control', value: imageCache }] },
      { source: '/:file(knight-logo.*)', headers: [{ key: 'Cache-Control', value: imageCache }] },
      {
        // Headers de sécurité pour toutes les routes
        source: '/:path*',
        headers: [
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
          {
            key: 'X-Frame-Options',
            value: 'DENY',
          },
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin',
          },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=()',
          },
          {
            key: 'Content-Security-Policy',
            value: CONTENT_SECURITY_POLICY,
          },
        ],
      },
    ];
  },
};

export default nextConfig;
