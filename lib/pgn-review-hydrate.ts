import { Chess } from "chess.js";
import type { MoveClassification } from "@/lib/analysis-engine";
import {
  aggregateReview,
  type GameReviewResult,
  type ReviewedMove,
} from "@/lib/game-review";

const CLASSIFICATIONS: readonly MoveClassification[] = [
  "brilliant",
  "great",
  "best",
  "excellent",
  "good",
  "inaccuracy",
  "mistake",
  "blunder",
  "miss",
] as const;

const CLASS_RE = new RegExp(
  `^(${CLASSIFICATIONS.map((c) => c[0].toUpperCase() + c.slice(1)).join("|")})\\b`,
  "i"
);

function parseClassificationComment(
  comment: string
): {
  classification: MoveClassification;
  playerEval: number;
  isMatePlayer?: boolean;
  playerMateInMoves?: number;
} | null {
  const text = comment.replace(/\s+/g, " ").trim();
  if (!text) return null;
  const classMatch = text.match(CLASS_RE);
  if (!classMatch) return null;
  const classification = classMatch[1].toLowerCase() as MoveClassification;
  if (!CLASSIFICATIONS.includes(classification)) return null;

  const mate = text.match(/mates in (\d+)/i);
  if (mate) {
    const n = Number(mate[1]);
    const blackMates = /black mates/i.test(text);
    return {
      classification,
      playerEval: 0,
      isMatePlayer: true,
      playerMateInMoves: blackMates ? -n : n,
    };
  }

  const evalMatch = text.match(/([+-]?\d+(?:\.\d+)?)/);
  const playerEval = evalMatch ? Number(evalMatch[1]) : 0;
  return { classification, playerEval };
}

/**
 * Rebuild a lightweight GameReviewResult from `{Classification ±eval}` comments
 * previously written by `buildAnnotatedPgn`. Used when cloud review cache misses
 * so reopening a saved annotated game still shows badges.
 */
export function hydrateReviewFromAnnotatedPgn(
  pgn: string
): GameReviewResult | null {
  if (!pgn || typeof pgn !== "string" || !pgn.includes("{")) return null;

  let game: Chess;
  try {
    game = new Chess();
    game.loadPgn(pgn);
  } catch {
    return null;
  }

  const verbose = game.history({ verbose: true });
  if (verbose.length === 0) return null;

  const commentsByFen = new Map(
    game.getComments().map((c) => [c.fen, c.comment] as const)
  );

  const replay = new Chess();
  const moves: ReviewedMove[] = [];
  let annotatedCount = 0;

  for (let ply = 0; ply < verbose.length; ply++) {
    const mv = verbose[ply];
    const sideToMove = replay.turn() === "w" ? "white" : "black";
    const uci = `${mv.from}${mv.to}${mv.promotion ?? ""}`;
    replay.move({
      from: mv.from,
      to: mv.to,
      promotion: mv.promotion,
    });
    const fenAfter = replay.fen();
    const rawComment = commentsByFen.get(fenAfter);
    const parsed = rawComment ? parseClassificationComment(rawComment) : null;
    if (parsed) annotatedCount++;

    const evalAfter = parsed?.playerEval ?? 0;
    moves.push({
      ply,
      san: mv.san,
      uci,
      sideToMove,
      evalBefore: evalAfter,
      bestMove: "",
      bestSan: "",
      bestEval: evalAfter,
      playerEval: evalAfter,
      cpl: 0,
      classification: parsed?.classification ?? "good",
      isMatePlayer: parsed?.isMatePlayer,
      playerMateInMoves: parsed?.playerMateInMoves,
      isBook: !parsed,
    });
  }

  // Require a real share of annotated plies so plain PGN with one stray
  // comment does not fake a full review.
  if (annotatedCount < Math.max(3, Math.floor(moves.length * 0.25))) {
    return null;
  }

  return aggregateReview(moves);
}
