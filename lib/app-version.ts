import packageJson from "../package.json";

export const APP_NAME = "Chess Avatar";
export const APP_VERSION = packageJson.version;

/** Short git SHA in production (Vercel), or `dev` locally. */
export const APP_BUILD =
  process.env.NEXT_PUBLIC_BUILD_ID ??
  process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ??
  "dev";

/** ISO timestamp injected by next.config.ts at build time. */
export const APP_BUILD_TIME: string | null = process.env.NEXT_PUBLIC_BUILD_TIME ?? null;

export type AppEnv = "production" | "preview" | "development";

export const APP_ENV: AppEnv = (() => {
  const vercelEnv = process.env.NEXT_PUBLIC_VERCEL_ENV;
  if (vercelEnv === "production" || vercelEnv === "preview") return vercelEnv;
  return process.env.NODE_ENV === "production" && !vercelEnv ? "production" : "development";
})();

export function formatBuildTime(lang: string, iso: string | null = APP_BUILD_TIME): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleString(lang === "fr" ? "fr-FR" : "en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

/** Plain-text technical summary for bug reports (client-side only fields are optional). */
export function getDiagnostics(lang: string): string {
  const lines = [
    `${APP_NAME} ${APP_VERSION}`,
    `Build: ${APP_BUILD}`,
    `Build date: ${APP_BUILD_TIME ?? "unknown"}`,
    `Environment: ${APP_ENV}`,
    `Language: ${lang}`,
  ];
  if (typeof window !== "undefined") {
    lines.push(`Screen: ${window.innerWidth}x${window.innerHeight}`);
    lines.push(`User agent: ${navigator.userAgent}`);
  }
  return lines.join("\n");
}
