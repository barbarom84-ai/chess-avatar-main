import { describe, expect, it } from "vitest";
import {
  computePhaseAccuracy,
  computeSwingMoments,
  reviewPhaseForPly,
} from "./review-phases";
import type { ReviewedMove } from "./game-review";

function mk(partial: Partial<ReviewedMove> & Pick<ReviewedMove, "ply" | "sideToMove">): ReviewedMove {
  return {
    san: "e4",
    uci: "e2e4",
    evalBefore: 0,
    bestMove: "e2e4",
    bestSan: "e4",
    bestEval: 0.2,
    playerEval: 0.1,
    cpl: 10,
    classification: "good",
    ...partial,
  };
}

describe("review phases", () => {
  it("bands plies into opening/middle/end", () => {
    expect(reviewPhaseForPly(0, 40)).toBe("opening");
    expect(reviewPhaseForPly(20, 40)).toBe("middlegame");
    expect(reviewPhaseForPly(35, 40)).toBe("endgame");
  });

  it("computes phase accuracy slices", () => {
    const moves = Array.from({ length: 30 }, (_, ply) =>
      mk({
        ply,
        sideToMove: ply % 2 === 0 ? "white" : "black",
        classification: ply === 20 ? "blunder" : "best",
        cpl: ply === 20 ? 200 : 0,
        playerEval: ply === 20 ? -2 : 0.2,
        evalBefore: 0.2,
      })
    );
    const phases = computePhaseAccuracy(moves);
    expect(phases.some((p) => p.phase === "opening")).toBe(true);
    expect(phases.some((p) => p.phase === "middlegame")).toBe(true);
  });

  it("finds swing moments", () => {
    const moves = [
      mk({ ply: 0, sideToMove: "white", classification: "best", cpl: 0 }),
      mk({
        ply: 1,
        sideToMove: "black",
        classification: "blunder",
        cpl: 300,
        evalBefore: 0.5,
        playerEval: -2.5,
      }),
    ];
    const swings = computeSwingMoments(moves, 2);
    expect(swings[0]?.ply).toBe(1);
  });
});
