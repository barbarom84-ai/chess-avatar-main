"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { ReviewStatus } from "@/hooks/useGameReview";
import type { GameAccuracyResult } from "@/lib/analysis-engine";
import {
  CLASSIFICATION_COLORS,
  type GameReviewResult,
  type ParsedGameForReview,
} from "@/lib/game-review";
import { useLanguage } from "@/lib/language-context";

export function SummaryCard({
  parsed,
  review,
  status,
  compact = false,
}: {
  parsed: ParsedGameForReview;
  review: GameReviewResult | null;
  status: ReviewStatus;
  compact?: boolean;
}) {
  const { t } = useLanguage();
  const whiteName = parsed.headers.White ?? t.review.white;
  const blackName = parsed.headers.Black ?? t.review.black;
  const result = parsed.headers.Result ?? "*";
  const event = parsed.headers.Event;

  if (compact) {
    return (
      <Card className="bg-slate-900/60 border-cyan-500/20">
        <CardContent className="py-1.5 px-2 space-y-1 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[10px] uppercase tracking-wider text-slate-500 font-bold shrink-0">
              {t.review.summaryTitle}
            </span>
            <span className="text-slate-200 truncate">{whiteName}</span>
            <span className="text-cyan-300 font-mono shrink-0">{result}</span>
            <span className="text-slate-200 truncate">{blackName}</span>
          </div>
          {review ? (
            <div className="flex items-center gap-3 text-[11px] text-slate-400">
              <span className="truncate">
                {whiteName}:{" "}
                <strong className="text-cyan-300">{review.white.accuracy.toFixed(0)}%</strong>
              </span>
              <span className="truncate">
                {blackName}:{" "}
                <strong className="text-cyan-300">{review.black.accuracy.toFixed(0)}%</strong>
              </span>
            </div>
          ) : (
            <div className="text-[11px] text-slate-500">
              {status === "running" ? t.review.computing : t.review.notYetAvailable}
            </div>
          )}
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="bg-slate-900/60 border-cyan-500/20">
      <CardHeader className="py-2 pb-1">
        <CardTitle className="text-xs uppercase tracking-wider text-slate-400 font-bold">
          {t.review.summaryTitle}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-2 text-sm pt-0 pb-3">
        <div className="flex items-center justify-between text-xs">
          <span className="text-slate-200 font-medium truncate">{whiteName}</span>
          <span className="text-cyan-300 font-mono">{result}</span>
          <span className="text-slate-200 font-medium truncate">{blackName}</span>
        </div>
        {event && (
          <div className="text-[11px] text-slate-500 truncate">{event}</div>
        )}

        {review ? (
          <>
            <SideStat
              label={whiteName}
              accuracy={review.white.accuracy}
              avgCpl={review.white.averageCpl}
              counts={review.white.classifications}
            />
            <SideStat
              label={blackName}
              accuracy={review.black.accuracy}
              avgCpl={review.black.averageCpl}
              counts={review.black.classifications}
            />
          </>
        ) : (
          <div className="text-xs text-slate-500">
            {status === "running" ? t.review.computing : t.review.notYetAvailable}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function SideStat({
  label,
  accuracy,
  avgCpl,
  counts,
}: {
  label: string;
  accuracy: number;
  avgCpl: number;
  counts: GameAccuracyResult["classifications"];
}) {
  const { t } = useLanguage();
  const items: Array<{ key: keyof typeof counts; label: string }> = [
    { key: "brilliant", label: t.review.classBrilliant },
    { key: "great", label: t.review.classGreat },
    { key: "best", label: t.review.classBest },
    { key: "excellent", label: t.review.classExcellent },
    { key: "good", label: t.review.classGood },
    { key: "inaccuracy", label: t.review.classInaccuracy },
    { key: "mistake", label: t.review.classMistake },
    { key: "blunder", label: t.review.classBlunder },
    { key: "miss", label: t.review.classMiss },
  ];
  return (
    <div className="rounded border border-slate-800 bg-slate-950/40 p-2 space-y-1">
      <div className="flex items-center justify-between">
        <span className="text-xs text-slate-300 truncate">{label}</span>
        <div className="flex items-center gap-2 text-xs">
          <span>
            <span className="text-slate-400">{t.review.accuracy}:</span>{" "}
            <strong className="text-cyan-300">{accuracy.toFixed(1)}%</strong>
          </span>
          <span>
            <span className="text-slate-400">CPL:</span>{" "}
            <strong className="text-slate-200">{avgCpl}</strong>
          </span>
        </div>
      </div>
      <div className="grid grid-cols-5 sm:grid-cols-9 gap-0.5">
        {items.map((it) => {
          const c = CLASSIFICATION_COLORS[it.key];
          const n = counts[it.key] ?? 0;
          return (
            <div
              key={it.key}
              title={`${it.label}: ${n}`}
              className={`text-center text-[10px] py-0.5 rounded border ${c.bg} ${c.text} ${c.border}`}
            >
              {n}
            </div>
          );
        })}
      </div>
    </div>
  );
}
