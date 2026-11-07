import type { MoveClassification } from "@/lib/analysis-engine";
import type { GameReviewResult, ReviewedMove } from "@/lib/game-review";

export type DepthCompareRow = {
  ply: number;
  san: string;
  sideToMove: "white" | "black";
  shallow: MoveClassification;
  deep: MoveClassification;
  changed: boolean;
};

export type DepthCompareSummary = {
  compared: number;
  changed: number;
  upgraded: number;
  downgraded: number;
  rows: DepthCompareRow[];
};

const RANK: Record<MoveClassification, number> = {
  brilliant: 8,
  great: 7,
  best: 6,
  excellent: 5,
  good: 4,
  inaccuracy: 3,
  mistake: 2,
  miss: 1,
  blunder: 0,
};

/**
 * Diff two reviews of the same game (typically different Stockfish depths).
 */
export function compareReviewDepths(
  shallow: GameReviewResult,
  deep: GameReviewResult
): DepthCompareSummary {
  const n = Math.min(shallow.moves.length, deep.moves.length);
  const rows: DepthCompareRow[] = [];
  let changed = 0;
  let upgraded = 0;
  let downgraded = 0;

  for (let i = 0; i < n; i++) {
    const a = shallow.moves[i] as ReviewedMove;
    const b = deep.moves[i] as ReviewedMove;
    const didChange = a.classification !== b.classification;
    if (didChange) {
      changed++;
      if (RANK[b.classification] > RANK[a.classification]) upgraded++;
      else downgraded++;
    }
    rows.push({
      ply: a.ply,
      san: a.san,
      sideToMove: a.sideToMove,
      shallow: a.classification,
      deep: b.classification,
      changed: didChange,
    });
  }

  return {
    compared: n,
    changed,
    upgraded,
    downgraded,
    rows: rows.filter((r) => r.changed),
  };
}
