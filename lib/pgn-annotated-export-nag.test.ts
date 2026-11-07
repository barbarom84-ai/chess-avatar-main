import { describe, expect, it } from "vitest";
import { buildAnnotatedPgn } from "./pgn-annotated-export";
import { parsePgnForReview, type ReviewedMove } from "./game-review";

describe("buildAnnotatedPgn NAG + eval", () => {
  it("appends NAG glyphs and optional [%eval]", () => {
    const parsed = parsePgnForReview(
      `[White "A"]\n[Black "B"]\n[Result "*"]\n\n1. e4 e5 *\n`
    )!;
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
        san: "e5",
        uci: "e7e5",
        sideToMove: "black",
        evalBefore: 0.2,
        bestMove: "e7e5",
        bestSan: "e5",
        bestEval: 0.2,
        playerEval: -0.8,
        cpl: 100,
        classification: "mistake",
      },
    ];
    const withNag = buildAnnotatedPgn(parsed, moves, undefined, {
      includeNags: true,
      includeEvalTag: true,
    });
    expect(withNag).toMatch(/e4!/);
    expect(withNag).toMatch(/e5\?/);
    expect(withNag).toContain("[%eval");
    expect(withNag).toContain("{Best");
  });
});
