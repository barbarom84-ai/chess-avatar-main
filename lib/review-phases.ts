import type { MoveClassification } from "@/lib/analysis-engine";
import { computeGameAccuracy } from "@/lib/analysis-engine";
import type { ReviewedMove, SideAccuracy } from "@/lib/game-review";
import type { AnalysisStrictnessId } from "@/lib/analysis-profiles";
import { DEFAULT_ANALYSIS_STRICTNESS } from "@/lib/analysis-profiles";

export type ReviewPhaseId = "opening" | "middlegame" | "endgame";

export type PhaseAccuracySlice = {
  phase: ReviewPhaseId;
  moveCount: number;
  white: SideAccuracy;
  black: SideAccuracy;
};

export type SwingMoment = {
  ply: number;
  sideToMove: "white" | "black";
  classification: MoveClassification;
  /** Eval swing in pawns (white POV), absolute. */
  swing: number;
  evalBefore: number;
  evalAfter: number;
};

/** Heuristic phase bands by ply (aligned with adaptiveDepthForPly). */
export function reviewPhaseForPly(ply: number, totalPlies: number): ReviewPhaseId {
  if (ply < 16) return "opening";
  if (ply >= Math.max(totalPlies - 16, 24)) return "endgame";
  return "middlegame";
}

function sideAccuracyFor(
  moves: ReviewedMove[],
  side: "white" | "black",
  strictness: AnalysisStrictnessId
): SideAccuracy {
  const inputs = moves
    .filter((m) => m.sideToMove === side && !m.isBook)
    .map((m) => ({
      bestEvalPawns: m.bestEval,
      playerEvalPawns: m.playerEval,
      sideToMove: m.sideToMove,
      evalBeforePawns: m.evalBefore,
      classification: m.classification,
    }));
  const cplSum = moves
    .filter((m) => m.sideToMove === side && !m.isBook)
    .reduce((s, m) => s + m.cpl, 0);
  const acc = computeGameAccuracy(inputs, strictness);
  return {
    ...acc,
    averageCpl: inputs.length > 0 ? Math.round(cplSum / inputs.length) : 0,
  };
}

export function computePhaseAccuracy(
  moves: ReviewedMove[],
  strictness: AnalysisStrictnessId = DEFAULT_ANALYSIS_STRICTNESS
): PhaseAccuracySlice[] {
  const total = moves.length;
  const buckets: Record<ReviewPhaseId, ReviewedMove[]> = {
    opening: [],
    middlegame: [],
    endgame: [],
  };
  for (const m of moves) {
    buckets[reviewPhaseForPly(m.ply, total)].push(m);
  }
  return (["opening", "middlegame", "endgame"] as const)
    .map((phase) => ({
      phase,
      moveCount: buckets[phase].filter((m) => !m.isBook).length,
      white: sideAccuracyFor(buckets[phase], "white", strictness),
      black: sideAccuracyFor(buckets[phase], "black", strictness),
    }))
    .filter((s) => s.moveCount > 0);
}

/**
 * Moments where the evaluation swung hardest (where the game tipped).
 * Prefers blunders/misses; falls back to largest |Δeval|.
 */
export function computeSwingMoments(
  moves: ReviewedMove[],
  limit = 3
): SwingMoment[] {
  const scored = moves
    .filter((m) => !m.isBook)
    .map((m) => {
      const swing = Math.abs(m.playerEval - m.evalBefore);
      const severity =
        m.classification === "blunder" || m.classification === "miss"
          ? 2
          : m.classification === "mistake"
            ? 1.2
            : 1;
      return {
        ply: m.ply,
        sideToMove: m.sideToMove,
        classification: m.classification,
        swing,
        evalBefore: m.evalBefore,
        evalAfter: m.playerEval,
        score: swing * severity + (m.cpl / 100) * 0.5,
      };
    })
    .sort((a, b) => b.score - a.score);

  const out: SwingMoment[] = [];
  const seen = new Set<number>();
  for (const s of scored) {
    if (seen.has(s.ply)) continue;
    if (s.swing < 0.4 && s.classification === "best") continue;
    seen.add(s.ply);
    out.push({
      ply: s.ply,
      sideToMove: s.sideToMove,
      classification: s.classification,
      swing: s.swing,
      evalBefore: s.evalBefore,
      evalAfter: s.evalAfter,
    });
    if (out.length >= limit) break;
  }
  return out.sort((a, b) => a.ply - b.ply);
}
