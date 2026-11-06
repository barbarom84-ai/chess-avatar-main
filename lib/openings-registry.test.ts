import { describe, expect, it, beforeEach } from "vitest";
import {
  clearAggregatedOpeningsCache,
  computeOpeningByPly,
  ensureOpeningsPartitionsLoaded,
  findBestOpeningByPrefix,
  findCompletedOpening,
  isStrictBookPly,
  openingBriefAt,
  setPartitionOpeningsForTests,
} from "./openings-registry";
import type { Opening } from "./openings-library";

const italianLine: Opening = {
  id: "test-italian",
  name: "Italian Test",
  eco: "C50",
  moves: "1. e4 e5 2. Nf3 Nc6 3. Bc4",
  uciMoves: ["e2e4", "e7e5", "g1f3", "b8c6", "f1c4"],
  character: "classical",
  difficulty: 2,
  popularity: 3,
  color: "white",
  description: "test",
  tags: ["test"],
};

const evansLine: Opening = {
  ...italianLine,
  id: "test-evans",
  name: "Evans Test",
  eco: "C51",
  moves: "1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. b4",
  uciMoves: [...italianLine.uciMoves, "f8c5", "b2b4"],
  popularity: 2,
};

describe("findCompletedOpening", () => {
  beforeEach(() => {
    clearAggregatedOpeningsCache();
    setPartitionOpeningsForTests([italianLine, evansLine]);
  });

  it("names the completed line, not a longer continuation", () => {
    expect(findCompletedOpening(italianLine.uciMoves)?.id).toBe("test-italian");
  });

  it("names the longer line once its extra moves are played", () => {
    expect(findCompletedOpening(evansLine.uciMoves)?.id).toBe("test-evans");
  });
});

describe("computeOpeningByPly", () => {
  beforeEach(() => {
    clearAggregatedOpeningsCache();
    setPartitionOpeningsForTests([italianLine]);
  });

  it("matches incremental plies when still in book", () => {
    const uci = ["e2e4", "e7e5", "g1f3"];
    const byPly = computeOpeningByPly(uci);
    expect(byPly[2]).toEqual(italianLine);
  });

  it("isStrictBookPly rejects wrong move at same prefix depth", () => {
    const uci = ["e2e4", "e7e5", "g1f3", "b8c6", "f1b5"];
    const byPly = computeOpeningByPly(uci);
    expect(byPly[4]).toBeNull();
    expect(isStrictBookPly(italianLine, uci, 4)).toBe(false);
  });

  it("returns nulls after leaving book", () => {
    const uci = ["e2e4", "e7e5", "g1f3", "b8c6", "f1b5"];
    const byPly = computeOpeningByPly(uci);
    expect(byPly[4]).toBeNull();
    expect(byPly.slice(5).every((o) => o === null)).toBe(true);
  });
});

describe("openingBriefAt", () => {
  const queensPawn: Opening = {
    id: "test-qp",
    name: "Queen Pawn Test",
    eco: "D00",
    moves: "1. d4 d5",
    uciMoves: ["d2d4", "d7d5"],
    character: "positional",
    difficulty: 1,
    popularity: 4,
    color: "white",
    description: "qp",
    tags: ["test"],
  };

  beforeEach(() => {
    clearAggregatedOpeningsCache();
    setPartitionOpeningsForTests([italianLine, evansLine, queensPawn]);
  });

  it("names the completed line and groups the next theoretical moves", () => {
    const start = openingBriefAt([]);
    expect(start.opening).toBeNull();
    expect(start.outOfBook).toBe(false);
    expect(start.continuations.map((c) => c.san).sort()).toEqual(["d4", "e4"]);
    expect(start.continuations.find((c) => c.san === "e4")?.opening.id).toBe(
      "test-italian"
    );

    const italian = openingBriefAt(italianLine.uciMoves);
    expect(italian.opening?.id).toBe("test-italian");
    expect(italian.outOfBook).toBe(false);
    expect(italian.continuations).toEqual([
      expect.objectContaining({ san: "Bc5", uci: "f8c5" }),
    ]);
    expect(italian.continuations[0]?.opening.id).toBe("test-evans");
  });

  it("does not invent a name once the line has left the catalog", () => {
    const stillNamed = openingBriefAt([...italianLine.uciMoves, "a7a6"]);
    expect(stillNamed.opening?.id).toBe("test-italian");
    expect(stillNamed.continuations).toEqual([]);
    expect(stillNamed.outOfBook).toBe(false);

    const left = openingBriefAt(["e2e4", "a7a6"]);
    expect(left.opening).toBeNull();
    expect(left.continuations).toEqual([]);
    expect(left.outOfBook).toBe(true);
  });
});

describe("lichess partition load", () => {
  beforeEach(() => {
    clearAggregatedOpeningsCache();
  });

  it("loads full catalog when ensureOpeningsPartitionsLoaded resolves", async () => {
    await ensureOpeningsPartitionsLoaded();
    const { opening, matchedPlies } = findBestOpeningByPrefix([
      "e2e4",
      "e7e5",
      "g1f3",
      "b8c6",
      "f1c4",
    ]);
    expect(matchedPlies).toBe(5);
    expect(opening).not.toBeNull();
  }, 30_000);
});
