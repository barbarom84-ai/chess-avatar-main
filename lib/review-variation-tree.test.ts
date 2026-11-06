import { describe, expect, it } from "vitest";
import { Chess } from "chess.js";
import {
  annotateAt,
  deleteBranch,
  emptyVariationTree,
  exitVariation,
  jumpMainline,
  NAG_GLYPH,
  nodeAt,
  extendEditableMainline,
  playEditableSequence,
  playEditableSquares,
  playSan,
  playSanSequence,
  playSquares,
  promoteBranch,
  startCursor,
  stepBack,
  stepForward,
  viewAt,
  type ReviewLineContext,
} from "@/lib/review-variation-tree";

const START = new Chess().fen();

const GAME: ReviewLineContext = {
  startFen: START,
  mainlineSans: ["e4", "e5", "Nf3"],
};

describe("review variation tree", () => {
  it("advances the game when the dropped move is the next mainline move", () => {
    const played = playSquares(emptyVariationTree(), startCursor(), GAME, "e2", "e4");
    expect(played).not.toBeNull();
    expect(played!.tree).toEqual({});
    expect(played!.cursor).toEqual({ mainlineIndex: 1, steps: [] });
    expect(viewAt(GAME, played!.tree, played!.cursor)?.fen).toContain("4P3");
  });

  it("opens a sibling line, continues it, and keeps the game intact", () => {
    const afterE4 = playSan(emptyVariationTree(), startCursor(), GAME, "e4")!;
    const c5 = playSan(afterE4.tree, afterE4.cursor, GAME, "c5")!;
    expect(c5.cursor).toEqual({ mainlineIndex: 1, steps: [0] });
    expect(c5.tree[1]?.[0]?.san).toBe("c5");

    const nf3 = playSan(c5.tree, c5.cursor, GAME, "Nf3")!;
    expect(nf3.cursor.steps).toEqual([0, 0]);
    expect(nodeAt(nf3.tree, nf3.cursor)?.san).toBe("Nf3");

    const back = { ...nf3, cursor: stepBack(nf3.cursor) };
    const nc3 = playSan(back.tree, back.cursor, GAME, "Nc3")!;
    expect(nc3.tree[1]?.[0]?.children.map((node) => node.san)).toEqual(["Nf3", "Nc3"]);
    expect(nc3.cursor.steps).toEqual([0, 1]);

    const promoted = promoteBranch(nc3.tree, nc3.cursor);
    expect(promoted.tree[1]?.[0]?.children.map((node) => node.san)).toEqual(["Nc3", "Nf3"]);
    expect(promoted.cursor.steps).toEqual([0, 0]);
    expect(viewAt(GAME, promoted.tree, promoted.cursor)?.lastUci).toBe("b1c3");
  });

  it("follows an existing variation instead of duplicating it", () => {
    const afterE4 = playSan(emptyVariationTree(), startCursor(), GAME, "e4")!;
    const first = playSan(afterE4.tree, afterE4.cursor, GAME, "c5")!;
    const again = playSan(afterE4.tree, afterE4.cursor, GAME, "c5")!;
    expect(again.tree[1]).toHaveLength(1);
    expect(again.cursor).toEqual(first.cursor);
  });

  it("deletes a branch and returns to its parent", () => {
    const afterE4 = playSan(emptyVariationTree(), startCursor(), GAME, "e4")!;
    const withC5 = playSan(afterE4.tree, afterE4.cursor, GAME, "c5")!;
    const d5 = playSan(withC5.tree, afterE4.cursor, GAME, "d5")!;
    const removed = deleteBranch(d5.tree, { mainlineIndex: 1, steps: [0] });
    expect(removed.cursor.steps).toEqual([]);
    expect(removed.tree[1]?.map((node) => node.san)).toEqual(["d5"]);
  });

  it("stores a glyph and a comment on the variation move", () => {
    const afterE4 = playSan(emptyVariationTree(), startCursor(), GAME, "e4")!;
    const c5 = playSan(afterE4.tree, afterE4.cursor, GAME, "c5")!;
    const noted = annotateAt(c5.tree, c5.cursor, { nag: 5, comment: "  Sicilienne  " });
    const node = nodeAt(noted, c5.cursor);
    expect(node?.nag).toBe(5);
    expect(NAG_GLYPH[node!.nag!]).toBe("!?");
    expect(node?.comment).toBe("Sicilienne");
    const cleared = annotateAt(noted, c5.cursor, { nag: null, comment: "  " });
    expect(nodeAt(cleared, c5.cursor)?.nag).toBeUndefined();
    expect(nodeAt(cleared, c5.cursor)?.comment).toBeUndefined();
  });

  it("plays an engine line until it leaves the game", () => {
    const played = playSanSequence(emptyVariationTree(), startCursor(), GAME, [
      "e4",
      "c5",
      "Nf3",
    ]);
    expect(played?.cursor).toEqual({ mainlineIndex: 1, steps: [0, 0] });
    expect(nodeAt(played!.tree, played!.cursor)?.san).toBe("Nf3");
  });

  it("steps along the active line and escapes back to the branch point", () => {
    const afterE4 = playSan(emptyVariationTree(), startCursor(), GAME, "e4")!;
    const line = playSanSequence(afterE4.tree, afterE4.cursor, GAME, ["c5", "Nf3"])!;
    const backOne = stepBack(line.cursor);
    expect(backOne.steps).toEqual([0]);
    const forward = stepForward(line.tree, backOne, GAME.mainlineSans.length);
    expect(forward.steps).toEqual([0, 0]);
    expect(exitVariation(forward)).toEqual({ mainlineIndex: 1, steps: [] });
    expect(jumpMainline(GAME.mainlineSans.length).mainlineIndex).toBe(3);
    expect(stepForward(line.tree, startCursor(), GAME.mainlineSans.length).mainlineIndex).toBe(1);
  });

  it("rejects an illegal move and a promotion defaults to queen", () => {
    expect(playSan(emptyVariationTree(), startCursor(), GAME, "Qh5")).toBeNull();
    const fen = "8/P7/8/8/8/8/8/4K2k w - - 0 1";
    const ctx: ReviewLineContext = { startFen: fen, mainlineSans: [] };
    const promoted = playSquares(emptyVariationTree(), startCursor(), ctx, "a7", "a8");
    expect(promoted?.tree[0]?.[0]?.san).toBe("a8=Q+");
    expect(promoted?.tree[0]?.[0]?.uci).toBe("a7a8q");
  });
});

describe("editable sandbox line", () => {
  const blank: ReviewLineContext = { startFen: START, mainlineSans: [] };

  it("extends the line at its end and keeps an earlier departure as a variation", () => {
    const extended = playEditableSequence(emptyVariationTree(), startCursor(), blank, [
      "e4",
      "e5",
    ]);
    expect(extended?.mainlineSans).toEqual(["e4", "e5"]);
    expect(extended?.cursor).toEqual({ mainlineIndex: 2, steps: [] });
    expect(extended?.tree).toEqual({});

    const ctx: ReviewLineContext = {
      startFen: START,
      mainlineSans: extended!.mainlineSans,
    };
    const branched = playEditableSquares(extended!.tree, jumpMainline(1), ctx, "c7", "c5");
    expect(branched?.mainlineSans).toEqual(["e4", "e5"]);
    expect(branched?.cursor).toEqual({ mainlineIndex: 1, steps: [0] });
    expect(branched?.tree[1]?.[0]?.san).toBe("c5");
  });

  it("absorbs a matching continuation and keeps a different one as an alternative", () => {
    const stored = {
      0: [
        {
          id: "e4",
          san: "e4",
          uci: "e2e4",
          children: [
            { id: "c5", san: "c5", uci: "c7c5", children: [] },
          ],
        },
      ],
    };
    const absorbed = extendEditableMainline(stored, startCursor(), [], START, "e4");
    expect(absorbed?.mainlineSans).toEqual(["e4"]);
    expect(absorbed?.tree[0]).toBeUndefined();
    expect(absorbed?.tree[1]?.[0]?.san).toBe("c5");

    const alternative = extendEditableMainline(stored, startCursor(), [], START, "d4");
    expect(alternative?.mainlineSans).toEqual(["d4"]);
    expect(alternative?.tree[0]?.[0]?.san).toBe("e4");
    expect(alternative?.tree[1]).toBeUndefined();
  });

  it("does not extend when the cursor is before the end", () => {
    expect(
      extendEditableMainline(emptyVariationTree(), startCursor(), ["e4"], START, "e4")
    ).toBeNull();
  });
});
