"use client";

import type { Move } from "chess.js";
import { BookOpen, Lock, LogOut, ShieldAlert, Skull } from "lucide-react";
import SanNotation from "@/components/SanNotation";
import { ReviewVariationBlock } from "@/components/ReviewVariationList";
import { useChessboardSettings } from "@/contexts/ChessboardSettingsContext";
import {
  CLASSIFICATION_COLORS,
  type ParsedGameForReview,
  type ReviewedMove,
} from "@/lib/game-review";
import { useLanguage } from "@/lib/language-context";
import type { buildVerboseHistoryFromSan } from "@/lib/move-history-verbose";
import type { Opening } from "@/lib/openings-library";
import type { ReviewCursor, ReviewVariationTree } from "@/lib/review-variation-tree";

export interface MoveFlags {
  isForced: boolean;
  isCheck: boolean;
  isCheckmate: boolean;
}

export function MovesList({
  parsed,
  moves,
  verboseMainline,
  currentIndex,
  openingByPly,
  moveFlagsByPly,
  exitTheoryPly,
  highlightPlies,
  onSelect,
  variationTree,
  cursor,
  onSelectVariation,
}: {
  parsed: ParsedGameForReview;
  moves: ReviewedMove[];
  verboseMainline: ReturnType<typeof buildVerboseHistoryFromSan>;
  currentIndex: number;
  openingByPly: Array<Opening | null>;
  moveFlagsByPly: MoveFlags[];
  exitTheoryPly: number;
  /** When set, dim non-listed plies (error filter). */
  highlightPlies?: number[] | null;
  onSelect: (idx: number) => void;
  variationTree: ReviewVariationTree;
  cursor: ReviewCursor;
  onSelectVariation: (position: number, steps: number[]) => void;
}) {
  const highlightSet =
    highlightPlies && highlightPlies.length > 0
      ? new Set(highlightPlies)
      : null;
  const { t } = useLanguage();
  const rows: Array<{
    moveNumber: number;
    white: {
      san: string;
      ply: number;
      reviewed?: ReviewedMove;
      opening: Opening | null;
      flags: MoveFlags | null;
      isExitTheory: boolean;
    };
    black?: {
      san: string;
      ply: number;
      reviewed?: ReviewedMove;
      opening: Opening | null;
      flags: MoveFlags | null;
      isExitTheory: boolean;
    };
  }> = [];

  for (let i = 0; i < parsed.san.length; i += 2) {
    const moveNumber = Math.floor(i / 2) + 1;
    const whiteSan = parsed.san[i];
    const blackSan = parsed.san[i + 1];
    rows.push({
      moveNumber,
      white: {
        san: whiteSan,
        ply: i,
        reviewed: moves[i],
        opening: openingByPly[i] ?? null,
        flags: moveFlagsByPly[i] ?? null,
        isExitTheory: exitTheoryPly === i,
      },
      black: blackSan
        ? {
            san: blackSan,
            ply: i + 1,
            reviewed: moves[i + 1],
            opening: openingByPly[i + 1] ?? null,
            flags: moveFlagsByPly[i + 1] ?? null,
            isExitTheory: exitTheoryPly === i + 1,
          }
        : undefined,
    });
  }

  const visibleRows = highlightSet
    ? rows.filter(
        (row) =>
          highlightSet.has(row.white.ply) ||
          (row.black && highlightSet.has(row.black.ply))
      )
    : rows;

  return (
    <div className="text-sm font-mono">
      {visibleRows.map((row) => (
        <div
          key={row.moveNumber}
          className="grid grid-cols-[2.2rem_1fr_1fr] gap-1 py-0.5 border-b border-slate-800/60"
        >
          <span className="text-slate-500 text-right pr-1">
            {row.moveNumber}.
          </span>
          <MoveCell
            sanPly={row.white}
            verboseMove={verboseMainline?.[row.white.ply] ?? null}
            isActive={cursor.steps.length === 0 && currentIndex === row.white.ply + 1}
            dimmed={!!highlightSet && !highlightSet.has(row.white.ply)}
            t={t}
            onSelect={onSelect}
          />
          {row.black ? (
            <MoveCell
              sanPly={row.black}
              verboseMove={verboseMainline?.[row.black.ply] ?? null}
              isActive={cursor.steps.length === 0 && currentIndex === row.black.ply + 1}
              dimmed={!!highlightSet && !highlightSet.has(row.black.ply)}
              t={t}
              onSelect={onSelect}
            />
          ) : (
            <span />
          )}
          <ReviewVariationBlock
            nodes={variationTree[row.white.ply] ?? []}
            ply={row.white.ply}
            activeSteps={currentIndex === row.white.ply ? cursor.steps : null}
            onSelect={(steps) => onSelectVariation(row.white.ply, steps)}
          />
          {row.black ? (
            <ReviewVariationBlock
              nodes={variationTree[row.black.ply] ?? []}
              ply={row.black.ply}
              activeSteps={currentIndex === row.black.ply ? cursor.steps : null}
              onSelect={(steps) => {
                const ply = row.black?.ply;
                if (ply === undefined) return;
                onSelectVariation(ply, steps);
              }}
            />
          ) : null}
        </div>
      ))}
      <ReviewVariationBlock
        nodes={variationTree[parsed.san.length] ?? []}
        ply={parsed.san.length}
        activeSteps={currentIndex === parsed.san.length ? cursor.steps : null}
        onSelect={(steps) => onSelectVariation(parsed.san.length, steps)}
      />
    </div>
  );
}

function MoveCell({
  sanPly,
  verboseMove,
  isActive,
  dimmed = false,
  t,
  onSelect,
}: {
  sanPly: {
    san: string;
    ply: number;
    reviewed?: ReviewedMove;
    opening: Opening | null;
    flags: MoveFlags | null;
    isExitTheory: boolean;
  };
  verboseMove: Move | null;
  isActive: boolean;
  dimmed?: boolean;
  t: ReturnType<typeof useLanguage>["t"];
  onSelect: (idx: number) => void;
}) {
  const { settings } = useChessboardSettings();
  const r = sanPly.reviewed;
  const colors = r ? CLASSIFICATION_COLORS[r.classification] : null;
  const isBook = sanPly.opening !== null;
  const flags = sanPly.flags;
  return (
    <button
      type="button"
      onClick={() => onSelect(sanPly.ply + 1)}
      className={`text-left px-1 py-0.5 rounded transition-colors flex items-center gap-1 ${
        isActive
          ? "bg-cyan-500/20 text-cyan-100 ring-1 ring-cyan-500/50"
          : "text-slate-200 hover:bg-slate-800/60"
      } ${dimmed ? "opacity-35" : ""}`}
    >
      <SanNotation
        verboseMove={verboseMove}
        fallbackSan={sanPly.san}
        movingColor={sanPly.ply % 2 === 0 ? "w" : "b"}
        pieceSet={settings.pieceSet}
        size="sm"
      />
      {isBook && (
        <BookOpen
          className="h-3 w-3 text-amber-300/80 shrink-0"
          aria-label={t.review.opening.bookMove}
        />
      )}
      {sanPly.isExitTheory && (
        <LogOut
          className="h-3 w-3 text-orange-300 shrink-0"
          aria-label={t.review.opening.exitTheoryNow}
        />
      )}
      {flags?.isCheckmate && (
        <Skull
          className="h-3 w-3 text-rose-400 shrink-0"
          aria-label={t.review.flags.checkmate}
        />
      )}
      {flags?.isCheck && !flags?.isCheckmate && (
        <ShieldAlert
          className="h-3 w-3 text-orange-400 shrink-0"
          aria-label={t.review.flags.check}
        />
      )}
      {flags?.isForced && (
        <Lock
          className="h-3 w-3 text-sky-300 shrink-0"
          aria-label={t.review.flags.forced}
        />
      )}
      {colors && (
        <span
          className={`text-[10px] leading-none px-1 rounded ${colors.bg} ${colors.text} ${colors.border} border`}
        >
          {colors.emoji}
        </span>
      )}
    </button>
  );
}
