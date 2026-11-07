"use client";

import { useCallback, useMemo, useState } from "react";
import { Chess } from "chess.js";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/lib/language-context";
import type { BlunderPuzzleChallenge } from "@/lib/review-blunder-puzzle";
import SimpleChessboard from "@/components/SimpleChessboard";

type Props = {
  challenge: BlunderPuzzleChallenge;
  onClose: () => void;
};

export default function BlunderPuzzleOverlay({ challenge, onClose }: Props) {
  const { t } = useLanguage();
  const bp = t.review.blunderPuzzle;
  const [fen, setFen] = useState(challenge.fen);
  const [status, setStatus] = useState<"play" | "ok" | "bad">("play");
  const [hint, setHint] = useState(false);

  const onDrop = useCallback(
    (from: string, to: string) => {
      if (status === "ok") return false;
      try {
        const game = new Chess(fen);
        const move = game.move({ from, to, promotion: "q" });
        if (!move) return false;
        const uci = `${move.from}${move.to}${move.promotion ?? ""}`;
        if (uci === challenge.solutionUci) {
          setFen(game.fen());
          setStatus("ok");
          return true;
        }
        setStatus("bad");
        setHint(true);
        return false;
      } catch {
        return false;
      }
    },
    [fen, challenge.solutionUci, status]
  );

  const message = useMemo(() => {
    if (status === "ok") {
      return bp.correct.replace("{san}", challenge.solutionSan);
    }
    if (status === "bad" || hint) {
      return bp.wrong.replace("{san}", challenge.solutionSan);
    }
    return bp.played.replace("{san}", challenge.playedSan);
  }, [status, hint, bp, challenge]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3">
      <div className="w-full max-w-md rounded-lg border border-violet-500/40 bg-slate-950 p-3 shadow-xl space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-violet-200">{bp.title}</h3>
          <Button type="button" size="sm" variant="ghost" className="h-7" onClick={onClose}>
            {bp.close}
          </Button>
        </div>
        <p className="text-[11px] text-slate-300">{message}</p>
        <div className="mx-auto w-full max-w-[320px]">
          <SimpleChessboard
            position={fen}
            orientation={challenge.sideToMove}
            onDrop={status === "ok" ? undefined : onDrop}
            ignoreBoardScale
            compact
          />
        </div>
      </div>
    </div>
  );
}
