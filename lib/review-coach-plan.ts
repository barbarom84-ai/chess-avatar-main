import type { ReviewedMove, GameReviewResult } from "@/lib/game-review";
import { computeSwingMoments } from "@/lib/review-phases";

export type CoachPlanPoint = {
  id: "idea" | "critical" | "plan";
  /** Stable i18n key suffix under review.coachPlan.* */
  titleKey: "mainIdea" | "criticalFault" | "nextPlan";
  /** Interpolation values for the body string. */
  params: Record<string, string | number>;
};

/**
 * Deterministic 3-point post-mortem from engine review (no LLM required).
 */
export function buildCoachPlan(
  result: GameReviewResult,
  playerColor: "white" | "black" | null
): CoachPlanPoint[] {
  const side = playerColor ?? "white";
  const mine = result.moves.filter((m) => m.sideToMove === side && !m.isBook);
  const accuracy = side === "white" ? result.white.accuracy : result.black.accuracy;
  const swings = computeSwingMoments(
    playerColor ? mine : result.moves,
    1
  );
  const criticalPly = swings[0]?.ply;
  const fromSwing =
    criticalPly != null
      ? result.moves.find((m) => m.ply === criticalPly) ?? null
      : null;
  const worst: ReviewedMove | null =
    fromSwing ??
    [...mine].sort((a, b) => b.cpl - a.cpl)[0] ??
    null;

  const bestCount = mine.filter(
    (m) =>
      m.classification === "best" ||
      m.classification === "excellent" ||
      m.classification === "brilliant" ||
      m.classification === "great"
  ).length;
  const errCount = mine.filter((m) =>
    ["inaccuracy", "mistake", "blunder", "miss"].includes(m.classification)
  ).length;

  const moveLabel = (m: ReviewedMove) => {
    const n = Math.floor(m.ply / 2) + 1;
    return m.sideToMove === "white" ? `${n}. ${m.san}` : `${n}... ${m.san}`;
  };

  return [
    {
      id: "idea",
      titleKey: "mainIdea",
      params: {
        accuracy: Math.round(accuracy),
        goodMoves: bestCount,
        errors: errCount,
      },
    },
    {
      id: "critical",
      titleKey: "criticalFault",
      params: {
        move: worst ? moveLabel(worst) : "—",
        classification: worst?.classification ?? "good",
        swing: worst
          ? Math.abs(worst.playerEval - worst.evalBefore).toFixed(1)
          : "0",
        best: worst?.bestSan || "—",
      },
    },
    {
      id: "plan",
      titleKey: "nextPlan",
      params: {
        focus:
          worst?.classification === "blunder" || worst?.classification === "miss"
            ? "tactics"
            : worst?.classification === "mistake" ||
                worst?.classification === "inaccuracy"
              ? "calculation"
              : "consistency",
        move: worst ? moveLabel(worst) : "—",
      },
    },
  ];
}
