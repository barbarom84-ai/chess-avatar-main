import { describe, expect, it } from "vitest";
import { buildAnnotatedPgn } from "@/lib/pgn-annotated-export";
import type { ParsedGameForReview } from "@/lib/game-review";
import {
  emptyVariationTree,
  playSan,
  startCursor,
  type ReviewVariationTree,
} from "@/lib/review-variation-tree";
import { Chess } from "chess.js";

function game(): ParsedGameForReview {
  return {
    fenBefore: [new Chess().fen()],
    fenAfter: [],
    san: ["e4", "e5"],
    uci: ["e2e4", "e7e5"],
    sideToMove: ["white", "black"],
    headers: { Result: "*" },
  };
}

function movetext(pgn: string): string {
  const parts = pgn.trim().split(/\r?\n\r?\n/);
  return parts[parts.length - 1] ?? "";
}

describe("buildAnnotatedPgn variations", () => {
  it("keeps a game without variations as a flat mainline", () => {
    expect(movetext(buildAnnotatedPgn(game(), []))).toBe("1. e4 e5 *");
  });

  it("writes alternatives in parentheses and continuations after the game", () => {
    const start = new Chess().fen();
    const ctx = { startFen: start, mainlineSans: ["e4", "e5"] };
    const afterE4 = playSan(emptyVariationTree(), startCursor(), ctx, "e4")!;
    const c5 = playSan(afterE4.tree, afterE4.cursor, ctx, "c5")!;
    const noted = {
      ...c5.tree,
      1: c5.tree[1]!.map((node, index) =>
        index === 0 ? { ...node, nag: 5 as const, comment: "Sicilienne" } : node
      ),
    } satisfies ReviewVariationTree;
    const withLine = playSan(noted, c5.cursor, ctx, "Nf3")!;
    const end = playSan(
      withLine.tree,
      { mainlineIndex: 2, steps: [] },
      ctx,
      "Nc3"
    )!;

    const text = movetext(buildAnnotatedPgn(game(), [], end.tree));
    expect(text).toBe("1. e4 e5 (1... c5!? {Sicilienne} 2. Nf3) 2. Nc3 *");
  });
});
