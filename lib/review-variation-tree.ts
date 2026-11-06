import { Chess, type Square } from "chess.js";

/** PGN NAG suffixes: ! ? !! ?? !? ?! */
export type ReviewNag = 1 | 2 | 3 | 4 | 5 | 6;

export const REVIEW_NAGS: readonly ReviewNag[] = [1, 3, 5, 6, 2, 4];

export const NAG_GLYPH: Record<ReviewNag, string> = {
  1: "!",
  2: "?",
  3: "!!",
  4: "??",
  5: "!?",
  6: "?!",
};

export type ReviewVariationNode = {
  id: string;
  san: string;
  uci: string;
  nag?: ReviewNag;
  comment?: string;
  children: ReviewVariationNode[];
};

/** Variations branching from a mainline position. Key = plies already played. */
export type ReviewVariationTree = Record<number, ReviewVariationNode[]>;

export type ReviewCursor = {
  /** Plies played on the game. 0 = start position. */
  mainlineIndex: number;
  /** Indexes into the variation tree. Empty = on the game. */
  steps: number[];
};

export type ReviewLineContext = {
  startFen: string;
  mainlineSans: string[];
};

export type ReviewPositionView = {
  fen: string;
  lastUci: string | null;
  previousUci: string | null;
  ucis: string[];
};

export function emptyVariationTree(): ReviewVariationTree {
  return {};
}

export function startCursor(): ReviewCursor {
  return { mainlineIndex: 0, steps: [] };
}

export function sameCursor(a: ReviewCursor, b: ReviewCursor): boolean {
  if (a.mainlineIndex !== b.mainlineIndex || a.steps.length !== b.steps.length) {
    return false;
  }
  return a.steps.every((step, index) => step === b.steps[index]);
}

let variationSeq = 0;

function nextVariationId(): string {
  variationSeq += 1;
  return `rv${variationSeq}`;
}

function tryMove(fen: string, san: string) {
  try {
    const chess = new Chess(fen);
    return chess.move(san);
  } catch {
    return null;
  }
}

function trySquareMove(fen: string, from: string, to: string, promotion?: string) {
  try {
    const chess = new Chess(fen);
    return chess.move({
      from: from as Square,
      to: to as Square,
      promotion: promotion as "q" | "r" | "b" | "n" | undefined,
    });
  } catch {
    return null;
  }
}

export function nodeAt(
  tree: ReviewVariationTree,
  cursor: ReviewCursor
): ReviewVariationNode | null {
  if (cursor.steps.length === 0) return null;
  let nodes = tree[cursor.mainlineIndex] ?? [];
  let node: ReviewVariationNode | undefined;
  for (const step of cursor.steps) {
    node = nodes[step];
    if (!node) return null;
    nodes = node.children;
  }
  return node ?? null;
}

/** Moves that can be played from the cursor, already stored as variations. */
function childrenAt(
  tree: ReviewVariationTree,
  cursor: ReviewCursor
): ReviewVariationNode[] {
  if (cursor.steps.length === 0) return tree[cursor.mainlineIndex] ?? [];
  return nodeAt(tree, cursor)?.children ?? [];
}

function mapNodeAt(
  nodes: ReviewVariationNode[],
  steps: number[],
  fn: (node: ReviewVariationNode) => ReviewVariationNode
): ReviewVariationNode[] {
  if (steps.length === 0) return nodes;
  const [head, ...rest] = steps;
  return nodes.map((node, index) => {
    if (index !== head) return node;
    if (rest.length === 0) return fn(node);
    return { ...node, children: mapNodeAt(node.children, rest, fn) };
  });
}

function updateChildren(
  tree: ReviewVariationTree,
  cursor: ReviewCursor,
  updater: (children: ReviewVariationNode[]) => ReviewVariationNode[]
): ReviewVariationTree {
  if (cursor.steps.length === 0) {
    const key = cursor.mainlineIndex;
    const next = updater(tree[key] ?? []);
    const copy: ReviewVariationTree = { ...tree };
    if (next.length === 0) delete copy[key];
    else copy[key] = next;
    return copy;
  }
  const key = cursor.mainlineIndex;
  const roots = tree[key];
  if (!roots) return tree;
  return {
    ...tree,
    [key]: mapNodeAt(roots, cursor.steps, (node) => ({
      ...node,
      children: updater(node.children),
    })),
  };
}

function replay(
  ctx: ReviewLineContext,
  tree: ReviewVariationTree,
  cursor: ReviewCursor
): { chess: Chess; ucis: string[] } | null {
  let chess: Chess;
  try {
    chess = new Chess(ctx.startFen);
  } catch {
    return null;
  }
  const ucis: string[] = [];
  const mainlineCount = Math.min(
    Math.max(0, cursor.mainlineIndex),
    ctx.mainlineSans.length
  );
  for (let i = 0; i < mainlineCount; i++) {
    const played = chess.move(ctx.mainlineSans[i]);
    if (!played) return null;
    ucis.push(`${played.from}${played.to}${played.promotion ?? ""}`);
  }
  if (cursor.steps.length === 0) return { chess, ucis };

  let nodes = tree[mainlineCount] ?? [];
  for (const step of cursor.steps) {
    const node = nodes[step];
    if (!node) return null;
    const played = chess.move(node.san);
    if (!played) return null;
    ucis.push(`${played.from}${played.to}${played.promotion ?? ""}`);
    nodes = node.children;
  }
  return { chess, ucis };
}

export function viewAt(
  ctx: ReviewLineContext,
  tree: ReviewVariationTree,
  cursor: ReviewCursor
): ReviewPositionView | null {
  const played = replay(ctx, tree, cursor);
  if (!played) return null;
  const { ucis } = played;
  return {
    fen: played.chess.fen(),
    lastUci: ucis.length > 0 ? ucis[ucis.length - 1] : null,
    previousUci: ucis.length > 1 ? ucis[ucis.length - 2] : null,
    ucis,
  };
}

export type ReviewPlayResult = {
  tree: ReviewVariationTree;
  cursor: ReviewCursor;
};

/**
 * Play a SAN from the cursor.
 * The next game move advances the mainline. Any other legal move opens or
 * extends a variation. An existing matching variation is followed.
 */
export function playSan(
  tree: ReviewVariationTree,
  cursor: ReviewCursor,
  ctx: ReviewLineContext,
  san: string
): ReviewPlayResult | null {
  const view = viewAt(ctx, tree, cursor);
  if (!view) return null;
  const played = tryMove(view.fen, san);
  if (!played) return null;
  const canonical = played.san;
  const uci = `${played.from}${played.to}${played.promotion ?? ""}`;

  if (
    cursor.steps.length === 0 &&
    ctx.mainlineSans[cursor.mainlineIndex] === canonical
  ) {
    return {
      tree,
      cursor: { mainlineIndex: cursor.mainlineIndex + 1, steps: [] },
    };
  }

  const siblings = childrenAt(tree, cursor);
  const existing = siblings.findIndex((node) => node.san === canonical);
  if (existing >= 0) {
    return {
      tree,
      cursor: { ...cursor, steps: [...cursor.steps, existing] },
    };
  }

  const node: ReviewVariationNode = {
    id: nextVariationId(),
    san: canonical,
    uci,
    children: [],
  };
  return {
    tree: updateChildren(tree, cursor, (list) => [...list, node]),
    cursor: { ...cursor, steps: [...cursor.steps, siblings.length] },
  };
}

/** Drag/click a piece. Queen is the default promotion. */
export function playSquares(
  tree: ReviewVariationTree,
  cursor: ReviewCursor,
  ctx: ReviewLineContext,
  from: string,
  to: string
): ReviewPlayResult | null {
  const view = viewAt(ctx, tree, cursor);
  if (!view) return null;
  const played =
    trySquareMove(view.fen, from, to) ??
    trySquareMove(view.fen, from, to, "q");
  if (!played) return null;
  return playSan(tree, cursor, ctx, played.san);
}

export type EditablePlayResult = ReviewPlayResult & {
  mainlineSans: string[];
};

/**
 * Sandbox only: a move played at the end of the editable line lengthens that
 * line. A matching continuation already stored there is absorbed, so it does
 * not remain as a duplicate variation. Returns null when the cursor is not at
 * that end, or when the move is illegal.
 */
export function extendEditableMainline(
  tree: ReviewVariationTree,
  cursor: ReviewCursor,
  mainlineSans: string[],
  startFen: string,
  san: string
): EditablePlayResult | null {
  if (cursor.steps.length > 0 || cursor.mainlineIndex !== mainlineSans.length) {
    return null;
  }
  const ctx: ReviewLineContext = { startFen, mainlineSans };
  const view = viewAt(ctx, tree, cursor);
  if (!view) return null;
  const played = tryMove(view.fen, san);
  if (!played) return null;
  const canonical = played.san;
  const index = cursor.mainlineIndex;
  const siblings = tree[index] ?? [];
  const match = siblings.findIndex((node) => node.san === canonical);
  const nextTree: ReviewVariationTree = { ...tree };
  if (match >= 0) {
    const node = siblings[match]!;
    const rest = siblings.filter((_, i) => i !== match);
    if (rest.length === 0) delete nextTree[index];
    else nextTree[index] = rest;
    if (node.children.length > 0) {
      const existing = nextTree[index + 1] ?? [];
      const absorbed = new Set(node.children.map((child) => child.san));
      nextTree[index + 1] = [
        ...node.children,
        ...existing.filter((child) => !absorbed.has(child.san)),
      ];
    }
  }
  return {
    tree: nextTree,
    cursor: { mainlineIndex: index + 1, steps: [] },
    mainlineSans: [...mainlineSans, canonical],
  };
}

/** Extend the editable line when at its end; otherwise the usual variation rules. */
export function playEditableSan(
  tree: ReviewVariationTree,
  cursor: ReviewCursor,
  ctx: ReviewLineContext,
  san: string
): EditablePlayResult | null {
  const extended = extendEditableMainline(
    tree,
    cursor,
    ctx.mainlineSans,
    ctx.startFen,
    san
  );
  if (extended) return extended;
  const played = playSan(tree, cursor, ctx, san);
  if (!played) return null;
  return { ...played, mainlineSans: ctx.mainlineSans };
}

/** Drag/click on the editable line. Queen is the default promotion. */
export function playEditableSquares(
  tree: ReviewVariationTree,
  cursor: ReviewCursor,
  ctx: ReviewLineContext,
  from: string,
  to: string
): EditablePlayResult | null {
  const view = viewAt(ctx, tree, cursor);
  if (!view) return null;
  const played =
    trySquareMove(view.fen, from, to) ??
    trySquareMove(view.fen, from, to, "q");
  if (!played) return null;
  return playEditableSan(tree, cursor, ctx, played.san);
}

/** Play several SAN moves, extending the editable line while the cursor stays at its end. */
export function playEditableSequence(
  tree: ReviewVariationTree,
  cursor: ReviewCursor,
  ctx: ReviewLineContext,
  sans: string[]
): EditablePlayResult | null {
  if (sans.length === 0) return null;
  let state: EditablePlayResult = {
    tree,
    cursor,
    mainlineSans: ctx.mainlineSans,
  };
  let playedAny = false;
  for (const san of sans) {
    const next = playEditableSan(state.tree, state.cursor, {
      startFen: ctx.startFen,
      mainlineSans: state.mainlineSans,
    }, san);
    if (!next) return playedAny ? state : null;
    state = next;
    playedAny = true;
  }
  return state;
}

/** Play a principal variation from the cursor, up to and including `sans`. */
export function playSanSequence(
  tree: ReviewVariationTree,
  cursor: ReviewCursor,
  ctx: ReviewLineContext,
  sans: string[]
): ReviewPlayResult | null {
  if (sans.length === 0) return null;
  let state: ReviewPlayResult = { tree, cursor };
  for (const san of sans) {
    const next = playSan(state.tree, state.cursor, ctx, san);
    if (!next) return state.cursor === cursor && state.tree === tree ? null : state;
    state = next;
  }
  return state;
}

export function stepBack(cursor: ReviewCursor): ReviewCursor {
  if (cursor.steps.length > 0) {
    return { ...cursor, steps: cursor.steps.slice(0, -1) };
  }
  if (cursor.mainlineIndex <= 0) return cursor;
  return { mainlineIndex: cursor.mainlineIndex - 1, steps: [] };
}

export function stepForward(
  tree: ReviewVariationTree,
  cursor: ReviewCursor,
  mainlineLength: number
): ReviewCursor {
  if (cursor.steps.length === 0) {
    if (cursor.mainlineIndex >= mainlineLength) return cursor;
    return { mainlineIndex: cursor.mainlineIndex + 1, steps: [] };
  }
  const node = nodeAt(tree, cursor);
  if (!node || node.children.length === 0) return cursor;
  return { ...cursor, steps: [...cursor.steps, 0] };
}

export function exitVariation(cursor: ReviewCursor): ReviewCursor {
  if (cursor.steps.length === 0) return cursor;
  return { ...cursor, steps: [] };
}

export function jumpMainline(index: number): ReviewCursor {
  return { mainlineIndex: Math.max(0, index), steps: [] };
}

/** Remove the variation move under the cursor, and everything that follows it. */
export function deleteBranch(
  tree: ReviewVariationTree,
  cursor: ReviewCursor
): ReviewPlayResult {
  if (cursor.steps.length === 0) return { tree, cursor };
  const index = cursor.steps[cursor.steps.length - 1];
  const parent: ReviewCursor = {
    mainlineIndex: cursor.mainlineIndex,
    steps: cursor.steps.slice(0, -1),
  };
  return {
    tree: updateChildren(tree, parent, (list) => list.filter((_, i) => i !== index)),
    cursor: parent,
  };
}

/** Make the current variation the first line at its branch point. */
export function promoteBranch(
  tree: ReviewVariationTree,
  cursor: ReviewCursor
): ReviewPlayResult {
  if (cursor.steps.length === 0) return { tree, cursor };
  const index = cursor.steps[cursor.steps.length - 1];
  if (index <= 0) return { tree, cursor };
  const parent: ReviewCursor = {
    mainlineIndex: cursor.mainlineIndex,
    steps: cursor.steps.slice(0, -1),
  };
  const nextTree = updateChildren(tree, parent, (list) => {
    if (index >= list.length) return list;
    const copy = list.slice();
    const [node] = copy.splice(index, 1);
    if (!node) return list;
    copy.unshift(node);
    return copy;
  });
  return {
    tree: nextTree,
    cursor: { ...parent, steps: [...parent.steps, 0] },
  };
}

export function annotateAt(
  tree: ReviewVariationTree,
  cursor: ReviewCursor,
  patch: { nag?: ReviewNag | null; comment?: string }
): ReviewVariationTree {
  if (cursor.steps.length === 0) return tree;
  const roots = tree[cursor.mainlineIndex];
  if (!roots) return tree;
  return {
    ...tree,
    [cursor.mainlineIndex]: mapNodeAt(roots, cursor.steps, (node) => {
      const next: ReviewVariationNode = { ...node, children: node.children };
      if (patch.nag === null) delete next.nag;
      else if (patch.nag) next.nag = patch.nag;
      if (patch.comment !== undefined) {
        const comment = patch.comment.trim();
        if (!comment) delete next.comment;
        else next.comment = comment;
      }
      return next;
    }),
  };
}
