import type { ReviewThemeId, ReviewThemeSummary } from "@/lib/review-themes";

const STORAGE_KEY = "chessavatar.reviewThemesMonth.v1";

type MonthBucket = {
  /** YYYY-MM */
  month: string;
  counts: Partial<Record<ReviewThemeId, number>>;
  cpl: Partial<Record<ReviewThemeId, number>>;
};

function currentMonth(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function readBucket(): MonthBucket {
  if (typeof window === "undefined") {
    return { month: currentMonth(), counts: {}, cpl: {} };
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { month: currentMonth(), counts: {}, cpl: {} };
    const parsed = JSON.parse(raw) as MonthBucket;
    if (!parsed || typeof parsed !== "object" || !parsed.month) {
      return { month: currentMonth(), counts: {}, cpl: {} };
    }
    if (parsed.month !== currentMonth()) {
      return { month: currentMonth(), counts: {}, cpl: {} };
    }
    return {
      month: parsed.month,
      counts: parsed.counts ?? {},
      cpl: parsed.cpl ?? {},
    };
  } catch {
    return { month: currentMonth(), counts: {}, cpl: {} };
  }
}

function writeBucket(bucket: MonthBucket): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(bucket));
  } catch {
    // ignore quota
  }
}

/** Merge theme hits from a finished review into this month's recurring report. */
export function recordReviewThemesForMonth(summaries: ReviewThemeSummary[]): void {
  if (summaries.length === 0) return;
  const bucket = readBucket();
  for (const s of summaries) {
    bucket.counts[s.theme] = (bucket.counts[s.theme] ?? 0) + s.count;
    bucket.cpl[s.theme] = (bucket.cpl[s.theme] ?? 0) + s.totalCpl;
  }
  writeBucket(bucket);
}

export type MonthThemeRow = {
  theme: ReviewThemeId;
  count: number;
  totalCpl: number;
};

export function getMonthThemeSummary(limit = 5): MonthThemeRow[] {
  const bucket = readBucket();
  return (Object.keys(bucket.counts) as ReviewThemeId[])
    .map((theme) => ({
      theme,
      count: bucket.counts[theme] ?? 0,
      totalCpl: bucket.cpl[theme] ?? 0,
    }))
    .filter((t) => t.count > 0)
    .sort((a, b) => b.totalCpl - a.totalCpl || b.count - a.count)
    .slice(0, limit);
}
