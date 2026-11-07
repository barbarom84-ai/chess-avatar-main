import { Chess, type Square } from "chess.js";
import type { ReviewedMove } from "@/lib/game-review";

export type ReviewThemeId =
  | "king_safety"
  | "tactics"
  | "endgame"
  | "hanging_piece"
  | "pawn_structure"
  | "missed_mate";

export type ReviewThemeHit = {
  theme: ReviewThemeId;
  ply: number;
  san: string;
  classification: ReviewedMove["classification"];
  cpl: number;
};

export type ReviewThemeSummary = {
  theme: ReviewThemeId;
  count: number;
  totalCpl: number;
  samples: ReviewThemeHit[];
};

const ERRORS = new Set(["inaccuracy", "mistake", "blunder", "miss"]);

function pieceCount(fen: string): number {
  const board = fen.split(" ")[0] ?? "";
  return (board.match(/[pnbrqkPNBRQK]/g) || []).length;
}

function kingFilesOpen(fen: string, side: "w" | "b"): boolean {
  try {
    const c = new Chess(fen);
    const king = c.board().flat().find((p) => p && p.type === "k" && p.color === side);
    if (!king) return false;
    const file = king.square.charCodeAt(0) - 97;
    const rank = side === "w" ? 1 : 6;
    // Missing pawn shield on file or adjacent
    let pawns = 0;
    for (let f = Math.max(0, file - 1); f <= Math.min(7, file + 1); f++) {
      const sq = `${String.fromCharCode(97 + f)}${rank + 1}` as Square;
      const p = c.get(sq);
      if (p && p.type === "p" && p.color === side) pawns++;
    }
    return pawns <= 1;
  } catch {
    return false;
  }
}

/**
 * Tag costly moves with recurring motifs for monthly theme reports.
 */
export function detectThemesForMoves(
  moves: ReviewedMove[],
  fenBefore: string[]
): ReviewThemeHit[] {
  const hits: ReviewThemeHit[] = [];
  for (const m of moves) {
    if (m.isBook || !ERRORS.has(m.classification)) continue;
    const fen = fenBefore[m.ply];
    if (!fen) continue;
    const pieces = pieceCount(fen);
    const side = m.sideToMove === "white" ? "w" : "b";

    if (m.isMatePlayer === false && m.bestMateInMoves && Math.abs(m.bestMateInMoves) <= 3) {
      hits.push({
        theme: "missed_mate",
        ply: m.ply,
        san: m.san,
        classification: m.classification,
        cpl: m.cpl,
      });
    }
    if (m.classification === "blunder" || m.classification === "miss") {
      hits.push({
        theme: "tactics",
        ply: m.ply,
        san: m.san,
        classification: m.classification,
        cpl: m.cpl,
      });
    }
    if (pieces <= 12) {
      hits.push({
        theme: "endgame",
        ply: m.ply,
        san: m.san,
        classification: m.classification,
        cpl: m.cpl,
      });
    }
    if (kingFilesOpen(fen, side) && m.cpl >= 50) {
      hits.push({
        theme: "king_safety",
        ply: m.ply,
        san: m.san,
        classification: m.classification,
        cpl: m.cpl,
      });
    }
    if (m.cpl >= 150 && (m.classification === "blunder" || m.classification === "mistake")) {
      hits.push({
        theme: "hanging_piece",
        ply: m.ply,
        san: m.san,
        classification: m.classification,
        cpl: m.cpl,
      });
    }
    if (/[abcdefgh][2-7]/.test(m.san) && m.san[0] === m.san[0].toLowerCase()) {
      // pawn move that was a mistake — coarse pawn-structure tag
      if (m.cpl >= 40) {
        hits.push({
          theme: "pawn_structure",
          ply: m.ply,
          san: m.san,
          classification: m.classification,
          cpl: m.cpl,
        });
      }
    }
  }
  return hits;
}

export function summarizeThemes(hits: ReviewThemeHit[], limit = 5): ReviewThemeSummary[] {
  const map = new Map<ReviewThemeId, ReviewThemeSummary>();
  for (const h of hits) {
    const cur = map.get(h.theme) ?? {
      theme: h.theme,
      count: 0,
      totalCpl: 0,
      samples: [],
    };
    cur.count += 1;
    cur.totalCpl += h.cpl;
    if (cur.samples.length < 3) cur.samples.push(h);
    map.set(h.theme, cur);
  }
  return [...map.values()]
    .sort((a, b) => b.totalCpl - a.totalCpl || b.count - a.count)
    .slice(0, limit);
}
