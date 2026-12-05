import type { Language } from "@/lib/i18n";

export type ChangeKind = "feature" | "improvement" | "fix" | "known-issue";

export interface ReleaseChange {
  kind: ChangeKind;
  fr: string;
  en: string;
}

export interface Release {
  version: string;
  /** YYYY-MM-DD */
  date: string;
  title: { fr: string; en: string };
  changes: ReleaseChange[];
}

/** Newest first. Add an entry here for every version bump in package.json. */
export const RELEASES: Release[] = [
  {
    version: "0.1.0",
    date: "2026-12-05",
    title: {
      fr: "Première version publique",
      en: "First public release",
    },
    changes: [
      {
        kind: "feature",
        fr: "Analyse de profil Lichess et Chess.com et création d'un avatar qui reproduit votre style de jeu.",
        en: "Lichess and Chess.com profile analysis and creation of an avatar that mimics your playing style.",
      },
      {
        kind: "feature",
        fr: "Installation en un clic de ChessAvatarSetup pour Fritz, avec des packs de moteur UCI selon la force.",
        en: "One-click ChessAvatarSetup for Fritz, with UCI engine packs mapped to strength.",
      },
      {
        kind: "feature",
        fr: "Revue de partie enrichie : Stockfish 19, analyses détaillées et sauvegardes annotées dans le cloud.",
        en: "Richer game review: Stockfish 19, detailed insights and annotated cloud saves.",
      },
      {
        kind: "feature",
        fr: "Arène refondue : adversaires humains, plusieurs formats et revue des parties.",
        en: "Arena overhaul: human opponents, multiple formats and game review.",
      },
      {
        kind: "feature",
        fr: "Mode Ascension avec revue des puzzles réussis et import des coups brillants.",
        en: "Ascension mode with solved-puzzle review and brilliant-move import.",
      },
      {
        kind: "feature",
        fr: "Quatre packs de pièces Premium avec échiquiers et sons assortis.",
        en: "Four premium piece packs with matching boards and sounds.",
      },
      {
        kind: "improvement",
        fr: "Nouvelles pages Apprendre (ouvertures) et Puzzles, centrées sur l'échiquier.",
        en: "Redesigned Learn (openings) and Puzzles pages, built around the board.",
      },
      {
        kind: "improvement",
        fr: "Taille d'échiquier globale réglable et affichage adapté aux portables et téléphones.",
        en: "Global board size preference and layouts fitted to laptops and phones.",
      },
      {
        kind: "improvement",
        fr: "Tableau de bord « Mon compte » repensé, avec statistiques et succès.",
        en: "Redesigned \"My account\" dashboard with stats and achievements.",
      },
      {
        kind: "fix",
        fr: "Messages d'erreur de connexion plus clairs et réinitialisation du mot de passe.",
        en: "Clearer sign-in errors and password reset.",
      },
      {
        kind: "fix",
        fr: "Parties en ligne : prémoves, coups au doigt, reprises de coup et noms des joueurs fiabilisés.",
        en: "Online games: reliable premoves, touch moves, takebacks and player names.",
      },
    ],
  },
];

export const LATEST_RELEASE: Release | undefined = RELEASES[0];

export function knownIssues(): ReleaseChange[] {
  return RELEASES.flatMap((r) => r.changes.filter((c) => c.kind === "known-issue"));
}

export function formatReleaseDate(date: string, lang: Language): string {
  const parsed = new Date(`${date}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return date;
  return parsed.toLocaleDateString(lang === "fr" ? "fr-FR" : "en-US", { dateStyle: "long" });
}
