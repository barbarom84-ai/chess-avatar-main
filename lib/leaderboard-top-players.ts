import { fetchJsonSafe } from "@/lib/external-fetch";
/**
 * Top joueurs Lichess / Chess.com (classements publics API).
 */

const TOP_COUNT = 10;

export type TopPlayerEntry = {
  username: string;
  rating?: number;
  title?: string;
};

/** Fallback si l’API classement est indisponible. */
export const FALLBACK_LICHESS_TOP: TopPlayerEntry[] = [
  { username: "Hikaru", title: "GM" },
  { username: "DrNykterstein", title: "GM" },
  { username: "alireza2003", title: "GM" },
  { username: "Arjun2710", title: "GM" },
  { username: "DingLiren", title: "GM" },
  { username: "FabianoCaruana", title: "GM" },
  { username: "AnishGiri", title: "GM" },
  { username: "levy", title: "IM" },
  { username: "FairChess_on_YouTube" },
  { username: "TuanTuanTuanZi" },
];

export const FALLBACK_CHESSCOM_TOP: TopPlayerEntry[] = [
  { username: "Hikaru", title: "GM" },
  { username: "MagnusCarlsen", title: "GM" },
  { username: "nihalsarin", title: "GM" },
  { username: "HansOnTwitch", title: "GM" },
  { username: "GothamChess" },
  { username: "DanielNaroditsky", title: "GM" },
  { username: "FabianoCaruana", title: "GM" },
  { username: "AnishGiri", title: "GM" },
  { username: "DingLiren", title: "GM" },
  { username: "ArjunErigaisi", title: "GM" },
];

export async function fetchLichessTopPlayers(
  perf: "blitz" | "rapid" = "blitz",
  count = TOP_COUNT
): Promise<TopPlayerEntry[]> {
  try {
    const data = await fetchJsonSafe<{
      users?: {
        username?: unknown;
        title?: string;
        perfs?: Record<string, { rating?: number }>;
      }[];
    }>(`https://lichess.org/api/player/top/${count}/${perf}`);
    const users = Array.isArray(data?.users) ? data.users : [];
    if (users.length === 0) return FALLBACK_LICHESS_TOP.slice(0, count);
    return users
      .filter((u): u is typeof u & { username: string } => typeof u?.username === "string")
      .map((u) => ({
        username: u.username,
        title: u.title,
        rating: u.perfs?.[perf]?.rating,
      }));
  } catch {
    return FALLBACK_LICHESS_TOP.slice(0, count);
  }
}

export async function fetchChessComTopPlayers(
  count = TOP_COUNT
): Promise<TopPlayerEntry[]> {
  try {
    const data = await fetchJsonSafe<{ live_blitz?: { username?: unknown }[] }>(
      "https://api.chess.com/pub/leaderboards"
    );
    const rows = Array.isArray(data?.live_blitz) ? data.live_blitz : [];
    const players = rows
      .map((r) => r?.username)
      .filter((u): u is string => typeof u === "string")
      .slice(0, count)
      .map((username) => ({ username }));
    return players.length ? players : FALLBACK_CHESSCOM_TOP.slice(0, count);
  } catch {
    return FALLBACK_CHESSCOM_TOP.slice(0, count);
  }
}

export async function fetchAllFeaturedTopPlayers(): Promise<{
  lichess: TopPlayerEntry[];
  chesscom: TopPlayerEntry[];
}> {
  const [lichess, chesscom] = await Promise.all([
    fetchLichessTopPlayers("blitz", TOP_COUNT),
    fetchChessComTopPlayers(TOP_COUNT),
  ]);
  return { lichess, chesscom };
}
