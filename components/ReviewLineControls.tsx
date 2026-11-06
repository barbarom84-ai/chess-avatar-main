"use client";

import { NAG_GLYPH, REVIEW_NAGS, type ReviewNag } from "@/lib/review-variation-tree";
import { localizeSan } from "@/lib/localized-san";
import { useLanguage } from "@/lib/language-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Undo2, Trash2, ArrowUp, CornerUpLeft } from "lucide-react";

export function ReviewTrialBanner({
  triedSan,
  playedSan,
  playedGlyph,
  playedLabel,
  bestSan,
  liveLabel,
}: {
  triedSan: string;
  playedSan: string;
  playedGlyph?: string;
  playedLabel?: string;
  bestSan?: string;
  liveLabel: string | null;
}) {
  const { t, lang } = useLanguage();
  const v = t.review.variation;
  return (
    <div className="relative z-20 shrink-0 rounded-md border border-amber-500/30 bg-amber-950/30 px-2 py-1.5 text-[11px] text-amber-50">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span>
          <span className="text-amber-200/70">{v.trialTried}</span>{" "}
          <strong className="font-mono">{localizeSan(triedSan, lang)}</strong>
        </span>
        <span>
          <span className="text-amber-200/70">{v.trialPlayed}</span>{" "}
          <strong className="font-mono">{localizeSan(playedSan, lang)}</strong>
          {playedGlyph ? (
            <span className="ml-1 rounded border border-amber-400/40 px-1 text-[10px]">
              {playedGlyph}
              {playedLabel ? ` ${playedLabel}` : ""}
            </span>
          ) : null}
        </span>
        {bestSan ? (
          <span>
            <span className="text-amber-200/70">{v.trialBest}</span>{" "}
            <strong className="font-mono">{localizeSan(bestSan, lang)}</strong>
          </span>
        ) : null}
        {liveLabel ? (
          <span className="font-mono text-cyan-200">
            {v.trialLive} {liveLabel}
          </span>
        ) : null}
      </div>
    </div>
  );
}

export function ReviewLineToolbar({
  inVariation,
  canUndo,
  canPromote,
  nag,
  comment,
  onBack,
  onUndo,
  onDelete,
  onPromote,
  onNag,
  onComment,
}: {
  inVariation: boolean;
  canUndo: boolean;
  canPromote: boolean;
  nag?: ReviewNag;
  comment: string;
  onBack: () => void;
  onUndo: () => void;
  onDelete: () => void;
  onPromote: () => void;
  onNag: (nag: ReviewNag | null) => void;
  onComment: (comment: string) => void;
}) {
  const { t } = useLanguage();
  const v = t.review.variation;
  if (!inVariation && !canUndo) return null;
  return (
    <div className="relative z-20 shrink-0 space-y-1 rounded-md border border-purple-500/30 bg-purple-950/25 px-2 py-1.5">
      <div className="flex flex-wrap items-center gap-1">
        {inVariation ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-7 px-2 text-[10px] border-purple-500/40 text-purple-100"
            onClick={onBack}
          >
            <CornerUpLeft className="mr-1 h-3 w-3" />
            {v.backToGame}
          </Button>
        ) : null}
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-7 px-2 text-[10px] border-slate-600 text-slate-200"
          onClick={onUndo}
          disabled={!canUndo}
        >
          <Undo2 className="mr-1 h-3 w-3" />
          {v.undo}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-7 px-2 text-[10px] border-slate-600 text-slate-200"
          onClick={onDelete}
          disabled={!inVariation}
          title={v.deleteHint}
        >
          <Trash2 className="mr-1 h-3 w-3" />
          {v.delete}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-7 px-2 text-[10px] border-slate-600 text-slate-200"
          onClick={onPromote}
          disabled={!canPromote}
          title={v.promoteHint}
        >
          <ArrowUp className="mr-1 h-3 w-3" />
          {v.promote}
        </Button>
        {inVariation
          ? REVIEW_NAGS.map((glyph) => (
              <button
                key={glyph}
                type="button"
                className={`h-7 min-w-7 rounded border px-1.5 font-mono text-[11px] ${
                  nag === glyph
                    ? "border-cyan-400 bg-cyan-500/20 text-cyan-100"
                    : "border-slate-700 text-slate-300 hover:bg-slate-800"
                }`}
                onClick={() => onNag(nag === glyph ? null : glyph)}
              >
                {NAG_GLYPH[glyph]}
              </button>
            ))
          : null}
      </div>
      {inVariation ? (
        <Input
          value={comment}
          onChange={(event) => onComment(event.target.value)}
          placeholder={v.commentPlaceholder}
          className="h-7 bg-slate-950 border-slate-700 text-xs text-slate-100"
        />
      ) : null}
    </div>
  );
}
