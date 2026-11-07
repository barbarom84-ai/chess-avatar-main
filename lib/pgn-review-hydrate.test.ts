import { describe, expect, it } from "vitest";
import { hydrateReviewFromAnnotatedPgn } from "./pgn-review-hydrate";
import { buildAnnotatedPgn } from "./pgn-annotated-export";
import { parsePgnForReview, type ReviewedMove } from "./game-review";

describe("hydrateReviewFromAnnotatedPgn", () => {
  it("restores classifications from buildAnnotatedPgn comments", () => {
    const raw = `[White "A"]\n[Black "B"]\n[Result "*"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 *\n`;
    const parsed = parsePgnForReview(raw)!;
    const moves: ReviewedMove[] = parsed.san.map((san, ply) => ({
      ply,
      san,
      uci: "e2e4",
      sideToMove: ply % 2 === 0 ? "white" : "black",
      evalBefore: 0.1,
      bestMove: "",
      bestSan: "",
      bestEval: 0.1,
      playerEval: ply === 2 ? -0.5 : 0.2,
      cpl: ply === 2 ? 50 : 0,
      classification: ply === 2 ? "inaccuracy" : "best",
    }));
    const annotated = buildAnnotatedPgn(parsed, moves);
    const hydrated = hydrateReviewFromAnnotatedPgn(annotated);
    expect(hydrated).not.toBeNull();
    expect(hydrated!.moves).toHaveLength(6);
    expect(hydrated!.moves[0].classification).toBe("best");
    expect(hydrated!.moves[2].classification).toBe("inaccuracy");
  });

  it("returns null when comments are sparse", () => {
    const pgn = `[White "A"]\n[Black "B"]\n[Result "*"]\n\n1. e4 {note} e5 Nf3 Nc6 *\n`;
    expect(hydrateReviewFromAnnotatedPgn(pgn)).toBeNull();
  });
});
