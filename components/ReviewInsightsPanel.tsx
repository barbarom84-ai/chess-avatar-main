"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/lib/language-context";
import type { GameReviewResult, ParsedGameForReview, ReviewedMove } from "@/lib/game-review";
import {
  computePhaseAccuracy,
  computeSwingMoments,
} from "@/lib/review-phases";
import { buildCoachPlan } from "@/lib/review-coach-plan";
import {
  detectThemesForMoves,
  summarizeThemes,
  type ReviewThemeId,
} from "@/lib/review-themes";
import { recordReviewThemesForMonth } from "@/lib/review-themes-month";
import { compareReviewDepths } from "@/lib/review-depth-compare";
import {
  pickTrainableBlunders,
  type BlunderPuzzleChallenge,
} from "@/lib/review-blunder-puzzle";
import type { AnalysisStrictnessId } from "@/lib/analysis-profiles";
import { loadCachedReview } from "@/lib/game-review-storage";
import { hashReviewCacheKey } from "@/lib/game-review";
import type { StockfishEngineId } from "@/lib/stockfish-engine-preference";

type Props = {
  result: GameReviewResult;
  parsed: ParsedGameForReview;
  playerColor: "white" | "black" | null;
  currentMove: ReviewedMove | null;
  analysisStrictness: AnalysisStrictnessId;
  pgn: string;
  engineDepth: number;
  stockfishEngine: StockfishEngineId;
  cacheUserId?: string | null;
  onGoToPly: (ply: number) => void;
  onStartPuzzle: (challenge: BlunderPuzzleChallenge) => void;
};

export default function ReviewInsightsPanel({
  result,
  parsed,
  playerColor,
  currentMove,
  analysisStrictness,
  pgn,
  engineDepth,
  stockfishEngine,
  cacheUserId,
  onGoToPly,
  onStartPuzzle,
}: Props) {
  const { t } = useLanguage();
  const rp = t.review;
  const [compareBusy, setCompareBusy] = useState(false);
  const [compareText, setCompareText] = useState<string | null>(null);

  const phases = useMemo(
    () => computePhaseAccuracy(result.moves, analysisStrictness),
    [result.moves, analysisStrictness]
  );
  const swings = useMemo(
    () => computeSwingMoments(result.moves, 3),
    [result.moves]
  );
  const plan = useMemo(
    () => buildCoachPlan(result, playerColor),
    [result, playerColor]
  );
  const themes = useMemo(() => {
    const hits = detectThemesForMoves(result.moves, parsed.fenBefore);
    const scoped = playerColor
      ? hits.filter((h) => {
          const m = result.moves[h.ply];
          return m && m.sideToMove === playerColor;
        })
      : hits;
    return summarizeThemes(scoped, 5);
  }, [result.moves, parsed.fenBefore, playerColor]);

  const recordedThemesKey = useRef<string | null>(null);
  useEffect(() => {
    if (themes.length === 0) return;
    const key = `${result.white.accuracy}-${result.black.accuracy}-${themes.map((t) => `${t.theme}:${t.count}`).join("|")}`;
    if (recordedThemesKey.current === key) return;
    recordedThemesKey.current = key;
    recordReviewThemesForMonth(themes);
  }, [themes, result.white.accuracy, result.black.accuracy]);

  const puzzles = useMemo(
    () => pickTrainableBlunders(parsed, result.moves, playerColor).slice(0, 5),
    [parsed, result.moves, playerColor]
  );

  const alts = currentMove?.playableAlternatives ?? [];

  const themeLabel = (id: ReviewThemeId) => {
    const map = rp.themes as Record<string, string> | undefined;
    return map?.[id] ?? id;
  };

  const phaseLabel = (phase: string) => {
    const map = rp.phases as Record<string, string> | undefined;
    return map?.[phase] ?? phase;
  };

  const planBody = (titleKey: string, params: Record<string, string | number>) => {
    const templates = rp.coachPlan as Record<string, string> | undefined;
    let s = templates?.[`${titleKey}Body`] ?? templates?.[titleKey] ?? "";
    for (const [k, v] of Object.entries(params)) {
      s = s.replaceAll(`{${k}}`, String(v));
    }
    return s;
  };

  const runDepthCompare = async () => {
    if (!cacheUserId) {
      setCompareText(rp.depthCompareNeedCache);
      return;
    }
    const otherDepth = engineDepth >= 18 ? 14 : 18;
    setCompareBusy(true);
    setCompareText(null);
    try {
      const otherHash = hashReviewCacheKey(
        pgn,
        analysisStrictness,
        otherDepth,
        stockfishEngine
      );
      const other = await loadCachedReview({
        userId: cacheUserId,
        pgnHash: otherHash,
        depth: otherDepth,
      });
      if (!other) {
        setCompareText(
          rp.depthCompareMissing.replace("{depth}", String(otherDepth))
        );
        return;
      }
      const shallow = engineDepth <= otherDepth ? result : other;
      const deep = engineDepth <= otherDepth ? other : result;
      const summary = compareReviewDepths(shallow, deep);
      setCompareText(
        rp.depthCompareResult
          .replace("{changed}", String(summary.changed))
          .replace("{up}", String(summary.upgraded))
          .replace("{down}", String(summary.downgraded))
          .replace("{depthA}", String(Math.min(engineDepth, otherDepth)))
          .replace("{depthB}", String(Math.max(engineDepth, otherDepth)))
      );
    } finally {
      setCompareBusy(false);
    }
  };

  return (
    <Card className="bg-slate-950/70 border-slate-700/80">
      <CardHeader className="py-1.5 px-2 pb-0">
        <CardTitle className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">
          {rp.coachPlan.title}
        </CardTitle>
      </CardHeader>
      <CardContent className="py-1.5 px-2 space-y-1.5">
        {plan.map((p) => (
          <div key={p.id} className="text-[11px] text-slate-200 leading-snug">
            <span className="text-cyan-400 font-semibold">
              {(rp.coachPlan as Record<string, string>)[p.titleKey] ?? p.titleKey}
              {" · "}
            </span>
            {planBody(p.titleKey, p.params)}
          </div>
        ))}

        {alts.length > 0 && currentMove ? (
          <div className="flex flex-wrap items-center gap-1 pt-0.5">
            <span className="text-[10px] uppercase tracking-wider text-slate-500 font-bold">
              {rp.playableAlternativesTitle}
            </span>
            {alts.map((a) => (
              <span
                key={a.uci}
                className="rounded bg-emerald-950/50 border border-emerald-500/30 px-1.5 py-0.5 text-[10px] text-emerald-200"
              >
                {a.san}{" "}
                <span className="text-slate-400">
                  {a.evalPawns >= 0 ? "+" : ""}
                  {a.evalPawns.toFixed(2)}
                </span>
              </span>
            ))}
          </div>
        ) : null}

        <details className="rounded border border-slate-800 bg-slate-900/40 open:bg-slate-900/60">
          <summary className="cursor-pointer select-none px-2 py-1 text-[10px] uppercase tracking-wider text-slate-400 font-bold">
            {rp.insightsMore}
          </summary>
          <div className="space-y-2 border-t border-slate-800 px-2 py-1.5">
            {phases.length > 0 ? (
              <div>
                <div className="mb-1 text-[10px] uppercase tracking-wider text-slate-500 font-bold">
                  {rp.phases.title}
                </div>
                <div className="grid grid-cols-3 gap-1.5 text-[10px]">
                  {phases.map((ph) => (
                    <div key={ph.phase} className="rounded bg-slate-950/80 px-1.5 py-1">
                      <div className="text-slate-400 font-semibold">
                        {phaseLabel(ph.phase)}
                      </div>
                      <div className="text-slate-200">
                        W {Math.round(ph.white.accuracy)}%
                      </div>
                      <div className="text-slate-200">
                        B {Math.round(ph.black.accuracy)}%
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            {swings.length > 0 ? (
              <div>
                <div className="mb-1 text-[10px] uppercase tracking-wider text-slate-500 font-bold">
                  {rp.swingMomentsTitle}
                </div>
                <div className="flex flex-wrap gap-1">
                  {swings.map((s) => (
                    <Button
                      key={s.ply}
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-6 px-1.5 text-[10px] border-amber-500/40 text-amber-200"
                      onClick={() => onGoToPly(s.ply + 1)}
                    >
                      {Math.floor(s.ply / 2) + 1}
                      {s.sideToMove === "black" ? "…" : "."} Δ
                      {s.swing.toFixed(1)}
                    </Button>
                  ))}
                </div>
              </div>
            ) : null}

            {themes.length > 0 ? (
              <div className="space-y-1">
                <div className="text-[10px] uppercase tracking-wider text-slate-500 font-bold">
                  {rp.themes.title}
                </div>
                {themes.map((th) => (
                  <div
                    key={th.theme}
                    className="flex items-center justify-between text-[11px] text-slate-200"
                  >
                    <span>{themeLabel(th.theme)}</span>
                    <span className="text-slate-400">
                      ×{th.count} · {th.totalCpl} cpl
                    </span>
                  </div>
                ))}
              </div>
            ) : null}

            {puzzles.length > 0 ? (
              <div>
                <div className="mb-1 text-[10px] uppercase tracking-wider text-slate-500 font-bold">
                  {rp.trainBlunderTitle}
                </div>
                <div className="flex flex-wrap gap-1">
                  {puzzles.map((p) => (
                    <Button
                      key={`${p.ply}-${p.solutionUci}`}
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-6 px-1.5 text-[10px] border-violet-500/40 text-violet-200"
                      onClick={() => {
                        onGoToPly(p.ply);
                        onStartPuzzle(p);
                      }}
                    >
                      {Math.floor(p.ply / 2) + 1}
                      {p.sideToMove === "black" ? "…" : "."} {p.playedSan}
                    </Button>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="space-y-1">
              <div className="text-[10px] uppercase tracking-wider text-slate-500 font-bold">
                {rp.depthCompareTitle}
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={compareBusy}
                className="h-7 text-[11px] border-cyan-500/40 text-cyan-200"
                onClick={() => void runDepthCompare()}
              >
                {compareBusy ? rp.computing : rp.depthCompareButton}
              </Button>
              {compareText ? (
                <p className="text-[11px] text-slate-300 leading-snug">{compareText}</p>
              ) : null}
            </div>
          </div>
        </details>
      </CardContent>
    </Card>
  );
}
