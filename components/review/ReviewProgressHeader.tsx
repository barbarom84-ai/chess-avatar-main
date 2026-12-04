"use client";

import { Check, Crown, Download, Loader2, Play, RotateCcw, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import type { ReviewStatus } from "@/hooks/useGameReview";
import { useLanguage } from "@/lib/language-context";

export function ProgressHeader({
  compact = false,
  effectiveStatus,
  reviewStatus,
  cacheChecked,
  hasCachedResult,
  engineReady,
  progress,
  total,
  onCancel,
  onStartAnalysis,
  onRelaunch,
  onDownloadAnnotated,
  showSavedInGamesList,
}: {
  compact?: boolean;
  effectiveStatus: ReviewStatus;
  reviewStatus: ReviewStatus;
  cacheChecked: boolean;
  hasCachedResult: boolean;
  engineReady: boolean;
  progress: number;
  total: number;
  onCancel: () => void;
  onStartAnalysis: () => void;
  onRelaunch: () => void;
  onDownloadAnnotated: () => void;
  showSavedInGamesList: boolean;
}) {
  const { t } = useLanguage();
  const pct = total > 0 ? Math.round((progress / total) * 100) : 0;

  if (effectiveStatus === "error") {
    return <div className="text-xs text-red-300">{t.review.error}</div>;
  }

  if (effectiveStatus === "done") {
    return (
      <div className={cn("flex items-center gap-1 shrink-0", !compact && "flex-wrap justify-between gap-2 w-full")}>
        {!compact ? (
          <div className="text-xs text-emerald-300 flex items-center gap-2 shrink-0">
            <Crown className="h-3 w-3" /> {t.review.done}
          </div>
        ) : (
          <span className="text-[11px] text-emerald-300 flex items-center gap-1 shrink-0">
            <Crown className="h-3 w-3" />
          </span>
        )}
        <div className="flex items-center gap-1 shrink-0">
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-7 px-2 text-cyan-300 hover:text-cyan-100 hover:bg-cyan-500/10"
            onClick={onDownloadAnnotated}
            title={t.review.downloadAnnotated}
          >
            <Download className="h-3 w-3" />
            {compact ? null : <span className="ml-1">{t.review.downloadAnnotated}</span>}
          </Button>
          {showSavedInGamesList && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-emerald-300 hover:text-emerald-200 hover:bg-emerald-500/10"
              title={t.review.savedInGamesList}
              disabled
            >
              <Check className="h-3 w-3" />
              {compact ? null : <span className="ml-1">{t.review.savedInGamesList}</span>}
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-7 px-2 text-cyan-300 hover:text-cyan-100 hover:bg-cyan-500/10"
            onClick={onRelaunch}
            title={t.review.relaunch}
          >
            <RotateCcw className="h-3 w-3" />
            {compact ? null : <span className="ml-1">{t.review.relaunch}</span>}
          </Button>
        </div>
      </div>
    );
  }

  if (!cacheChecked) {
    return (
      <div className="flex items-center gap-2 text-xs text-slate-400">
        <Loader2 className="h-3 w-3 animate-spin text-cyan-400" />
        {compact ? null : t.review.engineLoading}
      </div>
    );
  }

  if (!hasCachedResult) {
    if (reviewStatus === "running") {
      return (
        <div className={cn("flex items-center gap-2", compact ? "min-w-[9rem]" : "w-full flex-col space-y-1")}>
          {!compact ? (
            <div className="flex items-center justify-between text-xs text-slate-300 w-full">
              <span>
                {t.review.analyzing.replace("{n}", String(progress)).replace(
                  "{total}",
                  String(total)
                )}
              </span>
              <Button
                size="sm"
                variant="ghost"
                className="h-6 px-2 text-red-300 hover:text-red-100 hover:bg-red-500/10"
                onClick={onCancel}
              >
                <Square className="h-3 w-3 mr-1" />
                {t.review.stop}
              </Button>
            </div>
          ) : (
            <span className="text-[11px] text-slate-400 font-mono tabular-nums">
              {pct}%
            </span>
          )}
          <Progress value={pct} className={cn("h-1.5", compact ? "w-16" : "w-full")} />
          {compact ? (
            <Button
              size="sm"
              variant="ghost"
              className="h-7 w-7 p-0 text-red-300 hover:text-red-100 hover:bg-red-500/10"
              onClick={onCancel}
              title={t.review.stop}
            >
              <Square className="h-3 w-3" />
            </Button>
          ) : null}
        </div>
      );
    }
    if (reviewStatus === "cancelled") {
      return (
        <div className="text-xs text-yellow-300">{t.review.cancelled}</div>
      );
    }
    if (reviewStatus === "idle" || reviewStatus === "engine-loading") {
      if (!engineReady) {
        return (
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <div className="h-2 w-2 rounded-full bg-cyan-400 animate-pulse" />
            {compact ? null : t.review.engineLoading}
          </div>
        );
      }
      if (reviewStatus === "idle") {
        return (
          <Button
            size="sm"
            className="h-7 bg-cyan-600 hover:bg-cyan-500 text-white px-2"
            onClick={onStartAnalysis}
          >
            <Play className="h-3.5 w-3.5 mr-1" />
            {t.review.startAnalysis}
          </Button>
        );
      }
      return (
        <div className="flex items-center gap-2 text-xs text-slate-400">
          <Loader2 className="h-3 w-3 animate-spin text-cyan-400" />
          {compact ? null : t.review.engineLoading}
        </div>
      );
    }
  }

  return (
    <div className="flex items-center gap-2 text-xs text-slate-400">
      <Loader2 className="h-3 w-3 animate-spin text-cyan-400" />
      {compact ? null : t.review.engineLoading}
    </div>
  );
}
