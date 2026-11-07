import type { DbGame } from "@/lib/supabase-storage";

const CLASS_COMMENT_RE =
  /\{(?:Brilliant|Great|Best|Excellent|Good|Inaccuracy|Mistake|Blunder|Miss)\b/i;

/** True when the stored PGN already carries our analysis comments (or NAGs). */
export function gamePgnLooksAnalyzed(pgn: string | null | undefined): boolean {
  if (!pgn) return false;
  if (CLASS_COMMENT_RE.test(pgn)) return true;
  // Mainline NAGs after SAN: e4!! / e5?? / Nf3?!
  if (/\b[O0]-[O0](?:-[O0])?[!?]+|\b[NBRQK]?[a-h]?[1-8]?x?[a-h][1-8](?:=[NBRQ])?[+#]?[!?]{1,2}\b/.test(pgn)) {
    // Require at least one classification-like nag density to avoid false positives
    const nags = pgn.match(/[!?]{1,2}/g);
    return (nags?.length ?? 0) >= 3;
  }
  return false;
}

export function isDbGameAnalyzed(game: Pick<DbGame, "pgn">): boolean {
  return gamePgnLooksAnalyzed(game.pgn);
}
