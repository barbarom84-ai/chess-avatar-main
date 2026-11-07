import type { ParsedGameForReview, ReviewedMove } from "./game-review";
import { classificationToNag } from "./classification-nag";
import {
  NAG_GLYPH,
  type ReviewVariationNode,
  type ReviewVariationTree,
} from "./review-variation-tree";

export type AnnotatedPgnExportOptions = {
  /** Append !, ?, !!, ??, ?! on mainline moves from classification. Default true. */
  includeNags?: boolean;
  /**
   * Add `{[%eval …]}` comments (ChessBase / Lichess style). Off by default —
   * some older Fritz builds choke on `%` inside comments.
   */
  includeEvalTag?: boolean;
  /** Keep desktop-friendly `{Best +0.29}` comments. Default true. */
  includeClassComments?: boolean;
};

/**
 * PGN seven-tag / header value escaping: backslash and double-quote must be escaped.
 * @see https://www.saremba.de/chessgml/standards/pgn/pgn-complete.htm#c16.1.1
 */
export function escapePgnHeaderValue(value: string): string {
  return String(value ?? "").replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

/** Seven-tag roster defaults when a tag was absent or stripped as invalid. */
const DEFAULT_ROSTER: Record<string, string> = {
  Event: "?",
  Site: "?",
  Date: "????.??.??",
  Round: "?",
  White: "?",
  Black: "?",
  Result: "*",
};

const ROSTER_ORDER = [
  "Event",
  "Site",
  "Date",
  "Round",
  "White",
  "Black",
  "Result",
] as const;

function isGarbageHeaderValue(v: unknown): boolean {
  if (v === undefined || v === null) return true;
  const s = String(v).trim();
  if (!s) return true;
  const lower = s.toLowerCase();
  if (lower === "null" || lower === "undefined") return true;
  return false;
}

/**
 * PGN standard date is YYYY.MM.DD ; sources often use ISO YYYY-MM-DD (ChessBase/Fritz reject it).
 */
export function normalizePgnDateField(value: string): string {
  const t = value.trim();
  const iso = t.match(/^(\d{4})[-.](\d{2})[-.](\d{2})$/);
  if (iso) return `${iso[1]}.${iso[2]}.${iso[3]}`;
  return t;
}

/**
 * Drop unusable header values (literal "null" from JSON/API dumps) so desktop importers do not crash.
 */
export function sanitizeHeadersForDesktopExport(
  headers: Record<string, string>
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [rawKey, rawVal] of Object.entries(headers)) {
    const key = rawKey.trim();
    if (!key || isGarbageHeaderValue(rawVal)) continue;
    let val = String(rawVal).trim();
    const kl = key.toLowerCase();
    if (kl === "date" || kl === "utcdate" || kl === "eventdate") {
      val = normalizePgnDateField(val);
      if (isGarbageHeaderValue(val)) continue;
    }
    out[key] = val;
  }
  return out;
}

function finalizeHeadersForExport(
  headers: Record<string, string>
): Record<string, string> {
  const cleaned = sanitizeHeadersForDesktopExport(headers);
  return { ...DEFAULT_ROSTER, ...cleaned };
}

function orderedHeaderEntries(h: Record<string, string>): [string, string][] {
  const rosterSet = new Set<string>([...ROSTER_ORDER]);
  const roster = ROSTER_ORDER.map(
    (k): [string, string] => [k, h[k] ?? DEFAULT_ROSTER[k] ?? "?"]
  );
  const rest = Object.entries(h)
    .filter(([k]) => !rosterSet.has(k))
    .sort(([a], [b]) => a.localeCompare(b));
  return [...roster, ...rest];
}

/**
 * Single plain-text comment per move for ChessBase / Fritz / older desktop importers.
 * Avoids `%eval`, brackets, and `%` — those commonly crash or confuse legacy PGN scanners.
 */
function buildDesktopFriendlyComment(rm: ReviewedMove): string {
  const cls =
    rm.classification.charAt(0).toUpperCase() + rm.classification.slice(1);
  if (
    rm.isMatePlayer &&
    rm.playerMateInMoves !== undefined &&
    rm.playerMateInMoves !== 0
  ) {
    const n = Math.abs(rm.playerMateInMoves);
    const matePhrase =
      rm.playerMateInMoves > 0
        ? `White mates in ${n}`
        : `Black mates in ${n}`;
    return `{${cls} -- ${matePhrase}}`;
  }
  const v = clamp(rm.playerEval, -99, 99);
  const num = v >= 0 ? `+${v.toFixed(2)}` : v.toFixed(2);
  return `{${cls} ${num}}`;
}

function buildEvalTagComment(rm: ReviewedMove): string {
  if (
    rm.isMatePlayer &&
    rm.playerMateInMoves !== undefined &&
    rm.playerMateInMoves !== 0
  ) {
    const n = Math.abs(rm.playerMateInMoves);
    const sign = rm.playerMateInMoves > 0 ? "" : "-";
    return `{[%eval #${sign}${n}]}`;
  }
  const v = clamp(rm.playerEval, -99, 99);
  return `{[%eval ${v.toFixed(2)}]}`;
}

function pgnUserComment(text: string | undefined): string {
  if (!text) return "";
  const clean = text.replace(/[{}]/g, "").replace(/\s+/g, " ").trim();
  return clean ? `{${clean}}` : "";
}

function pushSan(
  tokens: string[],
  ply: number,
  san: string,
  opts: { ravStart: boolean; nag?: ReviewVariationNode["nag"]; comment?: string }
) {
  const moveNumber = Math.floor(ply / 2) + 1;
  if (ply % 2 === 0) tokens.push(`${moveNumber}.`);
  else if (opts.ravStart) tokens.push(`${moveNumber}...`);
  tokens.push(`${san}${opts.nag ? NAG_GLYPH[opts.nag] : ""}`);
  const comment = pgnUserComment(opts.comment);
  if (comment) tokens.push(comment);
}

/** One variation line, with nested alternatives in parentheses. */
function emitVariationLine(
  node: ReviewVariationNode,
  ply: number,
  ravStart: boolean
): string {
  const tokens: string[] = [];
  pushSan(tokens, ply, node.san, {
    ravStart,
    nag: node.nag,
    comment: node.comment,
  });
  const rest = emitVariationChildren(node.children, ply + 1);
  return [tokens.join(" "), rest].filter(Boolean).join(" ");
}

function emitVariationChildren(children: ReviewVariationNode[], ply: number): string {
  if (children.length === 0) return "";
  const [primary, ...alts] = children;
  if (!primary) return "";
  const tokens: string[] = [];
  pushSan(tokens, ply, primary.san, {
    ravStart: false,
    nag: primary.nag,
    comment: primary.comment,
  });
  const altText = alts
    .map((alt) => `(${emitVariationLine(alt, ply, true)})`)
    .join(" ");
  const continuation = emitVariationChildren(primary.children, ply + 1);
  return [tokens.join(" "), altText, continuation].filter(Boolean).join(" ");
}

/**
 * Rebuild the PGN with per-move annotations. Headers are filtered (no literal "null" spam),
 * dates normalized to YYYY.MM.DD, then seven-tag roster first — for ChessBase / Fritz.
 * Variation trees are written as parenthesized lines and do not replace the played game.
 */
export function buildAnnotatedPgn(
  parsed: ParsedGameForReview,
  moves: ReviewedMove[],
  variations?: ReviewVariationTree,
  options?: AnnotatedPgnExportOptions
): string {
  const includeNags = options?.includeNags !== false;
  const includeEvalTag = options?.includeEvalTag === true;
  const includeClassComments = options?.includeClassComments !== false;

  const nl = "\r\n";
  const exportHeaders = finalizeHeadersForExport(parsed.headers);
  const headerLines = orderedHeaderEntries(exportHeaders).map(
    ([k, v]) => `[${k} "${escapePgnHeaderValue(v)}"]`
  );
  const headerBlock = headerLines.join(nl);

  const tokens: string[] = [];
  for (let i = 0; i < parsed.san.length; i++) {
    const moveNum = Math.floor(i / 2) + 1;
    if (i % 2 === 0) tokens.push(`${moveNum}.`);
    const rm = moves[i];
    const nag =
      includeNags && rm ? classificationToNag(rm.classification) : undefined;
    tokens.push(`${parsed.san[i]}${nag ? NAG_GLYPH[nag] : ""}`);
    if (rm) {
      if (includeClassComments) {
        tokens.push(buildDesktopFriendlyComment(rm));
      }
      if (includeEvalTag) {
        tokens.push(buildEvalTagComment(rm));
      }
    }
    const branches = variations?.[i] ?? [];
    for (const branch of branches) {
      tokens.push(`(${emitVariationLine(branch, i, true)})`);
    }
  }

  const continuation = variations?.[parsed.san.length];
  if (continuation && continuation.length > 0) {
    const tail = emitVariationChildren(continuation, parsed.san.length);
    if (tail) tokens.push(tail);
  }

  const result = exportHeaders.Result ?? "*";
  tokens.push(result);

  const moveText = tokens.join(" ");
  return `${headerBlock}${nl}${nl}${moveText}${nl}`;
}

export function sanitizeForPgnFilenameSegment(s: string): string {
  const t = s.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").replace(/\s+/g, "_").trim();
  return (t.length > 0 ? t : "game").slice(0, 80);
}
