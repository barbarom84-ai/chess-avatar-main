/**
 * Registre fusionné : noyau [`OPENINGS_DATABASE`](./openings-library.ts) + partitions JSON.
 * Partitions chargées via `import()` dynamique — `npm run openings:refresh` pour régénérer.
 */

import { Chess, type Square } from "chess.js";
import {
  OPENINGS_DATABASE,
  type Opening,
} from "./openings-library";
import type { PrefixMatchResult } from "./openings-library";

let partitionOpenings: Opening[] = [];
let partitionsLoaded = false;
let partitionsLoadPromise: Promise<void> | null = null;
/** Vitest: use only injected partitions (no OPENINGS_DATABASE). */
let testOnlyPartitions = false;

let aggregatedCache: Opening[] | null = null;
let prefixIndexCache: Map<string, Opening> | null = null;
let exactIndexCache: Map<string, Opening> | null = null;

async function loadPartitionFiles(): Promise<void> {
  const [popular, e4, lichess] = await Promise.all([
    import("./data/openings/partitions/popular-mainlines.json"),
    import("./data/openings/partitions/e4-extended.json"),
    import("./data/openings/partitions/lichess-named-openings.json"),
  ]);
  partitionOpenings = [
    ...(popular.default as Opening[]),
    ...(e4.default as Opening[]),
    ...(lichess.default as Opening[]),
  ];
  partitionsLoaded = true;
  aggregatedCache = null;
  prefixIndexCache = null;
  exactIndexCache = null;
}

/**
 * Charge les partitions JSON (client). Sans await, seul le noyau OPENINGS_DATABASE est visible.
 */
export function ensureOpeningsPartitionsLoaded(): Promise<void> {
  if (partitionsLoaded) return Promise.resolve();
  if (!partitionsLoadPromise) {
    partitionsLoadPromise = loadPartitionFiles().catch((err) => {
      partitionsLoadPromise = null;
      console.warn("Openings partitions failed to load:", err);
    });
  }
  return partitionsLoadPromise;
}

export function getAggregatedOpenings(): Opening[] {
  if (aggregatedCache) return aggregatedCache;
  const merged = testOnlyPartitions
    ? [...partitionOpenings]
    : [...OPENINGS_DATABASE, ...partitionOpenings];
  const seen = new Set<string>();
  const out: Opening[] = [];
  for (const o of merged) {
    if (seen.has(o.id)) continue;
    seen.add(o.id);
    out.push(o);
  }
  aggregatedCache = out;
  return out;
}

function buildPrefixIndex(): Map<string, Opening> {
  const index = new Map<string, Opening>();
  for (const o of getAggregatedOpenings()) {
    for (let len = 1; len <= o.uciMoves.length; len++) {
      const key = o.uciMoves.slice(0, len).join(",");
      const prev = index.get(key);
      if (!prev || o.uciMoves.length > prev.uciMoves.length) {
        index.set(key, o);
      }
    }
  }
  return index;
}

function getPrefixIndex(): Map<string, Opening> {
  if (!prefixIndexCache) {
    prefixIndexCache = buildPrefixIndex();
  }
  return prefixIndexCache;
}

function buildExactIndex(): Map<string, Opening> {
  const index = new Map<string, Opening>();
  for (const o of getAggregatedOpenings()) {
    if (o.uciMoves.length === 0) continue;
    const key = o.uciMoves.join(",");
    const prev = index.get(key);
    if (!prev || (o.popularity ?? 0) > (prev.popularity ?? 0)) {
      index.set(key, o);
    }
  }
  return index;
}

function getExactIndex(): Map<string, Opening> {
  if (!exactIndexCache) {
    exactIndexCache = buildExactIndex();
  }
  return exactIndexCache;
}

/**
 * Deepest named opening whose full move list has actually been played.
 * Unlike prefix matching, this does not name a longer continuation (e.g. Evans)
 * before that continuation's extra moves appear.
 */
export function findCompletedOpening(uciMoves: string[]): Opening | null {
  if (uciMoves.length === 0) return null;
  const index = getExactIndex();
  for (let len = uciMoves.length; len >= 1; len--) {
    const hit = index.get(uciMoves.slice(0, len).join(","));
    if (hit) return hit;
  }
  return null;
}

/** Test helper — clears memoized opening pool. */
export function clearAggregatedOpeningsCache(): void {
  aggregatedCache = null;
  prefixIndexCache = null;
  exactIndexCache = null;
  partitionOpenings = [];
  partitionsLoaded = false;
  partitionsLoadPromise = null;
  testOnlyPartitions = false;
}

/** Test helper — inject partitions without dynamic import. */
export function setPartitionOpeningsForTests(openings: Opening[]): void {
  partitionOpenings = openings;
  partitionsLoaded = true;
  testOnlyPartitions = true;
  aggregatedCache = null;
  prefixIndexCache = null;
  exactIndexCache = null;
}

function findBestOpeningByPrefixLinear(uciMoves: string[]): PrefixMatchResult {
  const pool = getAggregatedOpenings();
  let best: Opening | null = null;
  let bestMatch = 0;

  for (const o of pool) {
    let m = 0;
    const lim = Math.min(o.uciMoves.length, uciMoves.length);
    for (; m < lim; m++) {
      if (o.uciMoves[m] !== uciMoves[m]) break;
    }
    if (m === 0) continue;

    if (!best || m > bestMatch) {
      bestMatch = m;
      best = o;
    } else if (m === bestMatch && best && o.uciMoves.length > best.uciMoves.length) {
      best = o;
    } else if (m === bestMatch && !best) {
      best = o;
    }
  }

  return { opening: best, matchedPlies: bestMatch };
}

export function findBestOpeningByPrefix(uciMoves: string[]): PrefixMatchResult {
  if (uciMoves.length === 0) {
    return { opening: null, matchedPlies: 0 };
  }

  const key = uciMoves.join(",");
  const hit = getPrefixIndex().get(key);
  if (hit) {
    let ok = true;
    for (let i = 0; i < uciMoves.length; i++) {
      if (hit.uciMoves[i] !== uciMoves[i]) {
        ok = false;
        break;
      }
    }
    if (ok) {
      return { opening: hit, matchedPlies: uciMoves.length };
    }
  }

  return findBestOpeningByPrefixLinear(uciMoves);
}

/**
 * Coup théorique strict : la ligne référence exige ce UCI à ce ply.
 */
export function isStrictBookPly(
  openingAtPly: Opening | null | undefined,
  uciMoves: string[],
  ply: number
): boolean {
  if (!openingAtPly) return false;
  if (ply < 0 || ply >= uciMoves.length) return false;
  if (ply >= openingAtPly.uciMoves.length) return false;
  return openingAtPly.uciMoves[ply] === uciMoves[ply];
}

export function computeOpeningByPly(uciMoves: string[]): Array<Opening | null> {
  const result: Array<Opening | null> = [];
  let stillInBook = true;
  let active: Opening | null = null;
  let activeMatched = 0;

  for (let i = 0; i < uciMoves.length; i++) {
    if (!stillInBook) {
      result.push(null);
      continue;
    }

    const move = uciMoves[i];
    if (active && activeMatched === i && active.uciMoves[i] === move) {
      activeMatched = i + 1;
      result.push(active);
      continue;
    }

    const slice = uciMoves.slice(0, i + 1);
    const { opening, matchedPlies } = findBestOpeningByPrefix(slice);
    if (opening && matchedPlies === slice.length && isStrictBookPly(opening, uciMoves, i)) {
      active = opening;
      activeMatched = matchedPlies;
      result.push(opening);
    } else {
      stillInBook = false;
      active = null;
      activeMatched = 0;
      result.push(null);
    }
  }

  return result;
}

export function detectOpening(uciMoves: string[]): Opening | null {
  return findBestOpeningByPrefix(uciMoves).opening;
}

/** Lookup by id across core + loaded partitions. */
export function getOpeningById(id: string): Opening | undefined {
  return getAggregatedOpenings().find((o) => o.id === id);
}

const OPENING_BRIEF_LIMIT = 8;

export type OpeningBriefContinuation = {
  uci: string;
  san: string;
  opening: Opening;
};

export type OpeningBrief = {
  /** Deepest catalog line whose moves have all been played. */
  opening: Opening | null;
  /** Catalog lines that continue this exact prefix, one per next move. */
  continuations: OpeningBriefContinuation[];
  /** The position matches no catalog prefix and completes no named line. */
  outOfBook: boolean;
};

function positionAfterUci(uciMoves: string[]): Chess | null {
  const chess = new Chess();
  for (const uci of uciMoves) {
    if (uci.length < 4) return null;
    const promotion = uci.length > 4 ? uci.slice(4, 5) : undefined;
    try {
      const move = chess.move({
        from: uci.slice(0, 2) as Square,
        to: uci.slice(2, 4) as Square,
        promotion: promotion as "q" | "r" | "b" | "n" | undefined,
      });
      if (!move) return null;
    } catch {
      return null;
    }
  }
  return chess;
}

function sanForUci(fen: string, uci: string): string | null {
  if (uci.length < 4) return null;
  try {
    const chess = new Chess(fen);
    const promotion = uci.length > 4 ? uci.slice(4, 5) : undefined;
    const move = chess.move({
      from: uci.slice(0, 2) as Square,
      to: uci.slice(2, 4) as Square,
      promotion: promotion as "q" | "r" | "b" | "n" | undefined,
    });
    return move?.san ?? null;
  } catch {
    return null;
  }
}

/**
 * Opening dossier for the line actually on the board.
 * Continuations are catalog openings that extend this exact prefix, grouped
 * by the next move. The shortest such line names the variation.
 */
export function openingBriefAt(uciMoves: string[]): OpeningBrief {
  const position = positionAfterUci(uciMoves);
  if (!position) {
    return { opening: null, continuations: [], outOfBook: uciMoves.length > 0 };
  }
  const opening = findCompletedOpening(uciMoves);
  const byNext = new Map<string, Opening>();
  for (const candidate of getAggregatedOpenings()) {
    if (candidate.uciMoves.length <= uciMoves.length) continue;
    let matches = true;
    for (let i = 0; i < uciMoves.length; i++) {
      if (candidate.uciMoves[i] !== uciMoves[i]) {
        matches = false;
        break;
      }
    }
    if (!matches) continue;
    const next = candidate.uciMoves[uciMoves.length];
    if (!next) continue;
    const prev = byNext.get(next);
    if (
      !prev ||
      candidate.uciMoves.length < prev.uciMoves.length ||
      (candidate.uciMoves.length === prev.uciMoves.length &&
        candidate.popularity > prev.popularity)
    ) {
      byNext.set(next, candidate);
    }
  }
  const fen = position.fen();
  const continuations: OpeningBriefContinuation[] = [];
  const ranked = [...byNext.entries()].sort((a, b) => {
    const byPopularity = b[1].popularity - a[1].popularity;
    if (byPopularity !== 0) return byPopularity;
    return a[1].name.localeCompare(b[1].name);
  });
  for (const [uci, named] of ranked) {
    if (continuations.length >= OPENING_BRIEF_LIMIT) break;
    const san = sanForUci(fen, uci);
    if (!san) continue;
    continuations.push({ uci, san, opening: named });
  }
  return {
    opening,
    continuations,
    outOfBook:
      uciMoves.length > 0 && opening === null && continuations.length === 0,
  };
}
