import type { ParsedGameForReview, ReviewedMove } from "@/lib/game-review";

export type BlunderPuzzleChallenge = {
  ply: number;
  fen: string;
  sideToMove: "white" | "black";
  playedSan: string;
  playedUci: string;
  solutionSan: string;
  solutionUci: string;
  classification: ReviewedMove["classification"];
  cpl: number;
};

const TRAINABLE = new Set(["mistake", "blunder", "miss"]);

/**
 * Build mini-puzzles from costly misses: position before the move, find engine best.
 */
export function pickTrainableBlunders(
  parsed: ParsedGameForReview,
  moves: ReviewedMove[],
  playerColor: "white" | "black" | null,
  limit = 8
): BlunderPuzzleChallenge[] {
  const out: BlunderPuzzleChallenge[] = [];
  for (const m of moves) {
    if (m.isBook || !TRAINABLE.has(m.classification)) continue;
    if (playerColor && m.sideToMove !== playerColor) continue;
    if (!m.bestMove || !m.bestSan) continue;
    if (m.bestMove === m.uci) continue;
    const fen = parsed.fenBefore[m.ply];
    if (!fen) continue;
    out.push({
      ply: m.ply,
      fen,
      sideToMove: m.sideToMove,
      playedSan: m.san,
      playedUci: m.uci,
      solutionSan: m.bestSan,
      solutionUci: m.bestMove,
      classification: m.classification,
      cpl: m.cpl,
    });
  }
  return out.sort((a, b) => b.cpl - a.cpl).slice(0, limit);
}
