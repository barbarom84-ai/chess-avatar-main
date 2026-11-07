import { describe, expect, it } from "vitest";
import { pickTrainableBlunders } from "./review-blunder-puzzle";
import type { ParsedGameForReview, ReviewedMove } from "./game-review";

describe("pickTrainableBlunders", () => {
  it("returns puzzles for blunders with a different best move", () => {
    const parsed = {
      fenBefore: [
        "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
        "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1",
      ],
      fenAfter: [],
      san: ["e4", "e5"],
      uci: ["e2e4", "e7e5"],
      sideToMove: ["white", "black"],
      headers: {},
    } as ParsedGameForReview;

    const moves: ReviewedMove[] = [
      {
        ply: 0,
        san: "e4",
        uci: "e2e4",
        sideToMove: "white",
        evalBefore: 0.2,
        bestMove: "e2e4",
        bestSan: "e4",
        bestEval: 0.2,
        playerEval: 0.2,
        cpl: 0,
        classification: "best",
      },
      {
        ply: 1,
        san: "f6",
        uci: "f7f6",
        sideToMove: "black",
        evalBefore: 0.2,
        bestMove: "e7e5",
        bestSan: "e5",
        bestEval: 0.2,
        playerEval: -1.5,
        cpl: 170,
        classification: "blunder",
      },
    ];

    const puzzles = pickTrainableBlunders(parsed, moves, "black");
    expect(puzzles).toHaveLength(1);
    expect(puzzles[0]?.solutionSan).toBe("e5");
    expect(puzzles[0]?.fen).toContain(" b ");
  });
});
