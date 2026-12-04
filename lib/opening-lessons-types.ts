/**
 * Lesson types and the localization helper, without the lesson data.
 * Client components that only need these should import from here: importing
 * `@/lib/opening-lessons` pulls the whole lesson catalog and the PGN loader into the bundle.
 */

export type LocalizedString = { fr: string; en: string };

export interface ModelMoveComment {
  uci: string;
  comment: LocalizedString;
}

/** Coup à deviner : position après uciMoves[0..afterMoveCount-1], le coup joué dans la partie est uciMoves[afterMoveCount]. */
export interface MoveChallenge {
  id: string;
  afterMoveCount: number;
  prompt: LocalizedString;
  correctUci: string;
  wrongChoices: string[];
  hints: LocalizedString[];
  insight: LocalizedString;
}

export interface HistoricalGame {
  id: string;
  white: string;
  black: string;
  result: string;
  date: string;
  event: LocalizedString;
  uciMoves: string[];
  annotations: { afterMoveIndex: number; text: LocalizedString }[];
  /** Contexte ou anecdote sur le cadre de la partie. */
  anecdote?: LocalizedString;
  challenges?: MoveChallenge[];
}

export interface OpeningVariant {
  id: string;
  title: LocalizedString;
  description?: LocalizedString;
  line: ModelMoveComment[];
}

export interface OpeningLesson {
  openingId: string;
  hook: LocalizedString;
  recommendedFor: LocalizedString;
  overview: LocalizedString;
  mainIdeas: LocalizedString[];
  typicalPlans: LocalizedString[];
  traps: LocalizedString[];
  whatToRemember: LocalizedString[];
  modelLine: ModelMoveComment[];
  /** Branches nommées (Giuoco Piano, Evans, etc.). */
  variants?: OpeningVariant[];
  historicalGames: HistoricalGame[];
}

export function pickLocalized(s: LocalizedString, lang: "fr" | "en"): string {
  return lang === "en" ? s.en : s.fr;
}
