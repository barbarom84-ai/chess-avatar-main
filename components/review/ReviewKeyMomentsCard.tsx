"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useLanguage } from "@/lib/language-context";

export function KeyMomentsCard({
  count,
  onPrev,
  onNext,
  disabled,
  compact = false,
}: {
  count: number;
  onPrev: () => void;
  onNext: () => void;
  disabled: boolean;
  compact?: boolean;
}) {
  const { t } = useLanguage();
  if (compact) {
    return (
      <div className="flex items-center gap-2 rounded-md border border-amber-500/20 bg-slate-900/60 px-2 py-1">
        <span className="text-[10px] uppercase tracking-wider text-amber-300 font-bold truncate">
          {t.review.keyMomentsTitle}{" "}
          <span className="text-slate-400 font-normal">({count})</span>
        </span>
        <div className="ml-auto flex gap-1 shrink-0">
          <Button
            size="sm"
            variant="outline"
            onClick={onPrev}
            disabled={disabled}
            className="h-6 w-7 p-0 border-amber-500/40 text-amber-200 hover:bg-amber-500/10"
            title={t.review.prev}
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={onNext}
            disabled={disabled}
            className="h-6 w-7 p-0 border-amber-500/40 text-amber-200 hover:bg-amber-500/10"
            title={t.review.next}
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
    );
  }
  return (
    <Card className="bg-slate-900/60 border-amber-500/20">
      <CardHeader className="py-2 pb-1">
        <CardTitle className="text-xs uppercase tracking-wider text-amber-300 font-bold">
          {t.review.keyMomentsTitle}{" "}
          <span className="text-slate-400 font-normal">({count})</span>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex gap-2 pt-0 pb-2">
        <Button
          size="sm"
          variant="outline"
          onClick={onPrev}
          disabled={disabled}
          className="flex-1 border-amber-500/40 text-amber-200 hover:bg-amber-500/10"
        >
          <ChevronLeft className="h-4 w-4 mr-1" />
          {t.review.prev}
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={onNext}
          disabled={disabled}
          className="flex-1 border-amber-500/40 text-amber-200 hover:bg-amber-500/10"
        >
          {t.review.next}
          <ChevronRight className="h-4 w-4 ml-1" />
        </Button>
      </CardContent>
    </Card>
  );
}
