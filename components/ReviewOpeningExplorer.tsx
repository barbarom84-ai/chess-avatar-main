"use client";

import { useEffect, useState } from "react";
import { ChevronDown, ChevronRight, Loader2 } from "lucide-react";
import { useLanguage } from "@/lib/language-context";
import { localizeSan } from "@/lib/localized-san";

type ExplorerMove = {
  san: string;
  games: number;
  whitePct: number;
};

type ExplorerPool = "masters" | "lichess";

function readMoves(payload: unknown): ExplorerMove[] {
  if (!payload || typeof payload !== "object") return [];
  const moves = (payload as { moves?: unknown }).moves;
  if (!Array.isArray(moves)) return [];
  const out: ExplorerMove[] = [];
  for (const raw of moves) {
    if (!raw || typeof raw !== "object") continue;
    const san = (raw as { san?: unknown }).san;
    const white = (raw as { white?: unknown }).white;
    const draws = (raw as { draws?: unknown }).draws;
    const black = (raw as { black?: unknown }).black;
    if (typeof san !== "string" || !san) continue;
    const w = typeof white === "number" ? white : 0;
    const d = typeof draws === "number" ? draws : 0;
    const b = typeof black === "number" ? black : 0;
    const games = w + d + b;
    if (games <= 0) continue;
    out.push({ san, games, whitePct: Math.round((w / games) * 100) });
  }
  return out.slice(0, 8);
}

export default function ReviewOpeningExplorer({
  fen,
  disabled,
  onPlaySan,
}: {
  fen: string | null;
  disabled?: boolean;
  onPlaySan: (san: string) => void;
}) {
  const { t, lang } = useLanguage();
  const copy = t.review.variation;
  const opening = t.review.opening;
  const [open, setOpen] = useState(false);
  const [pool, setPool] = useState<ExplorerPool>("masters");
  const [moves, setMoves] = useState<ExplorerMove[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cached, setCached] = useState(false);

  useEffect(() => {
    if (!open || !fen || disabled) {
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setLoading(true);
      setError(null);
      const params = new URLSearchParams({ fen, pool });
      void fetch(`/api/openings/explorer?${params.toString()}`, {
        signal: controller.signal,
      })
        .then(async (res) => {
          const body: unknown = await res.json().catch(() => null);
          if (!res.ok || !body || typeof body !== "object") {
            throw new Error("explorer");
          }
          const record = body as { data?: unknown; cached?: unknown };
          setCached(record.cached === true);
          setMoves(readMoves(record.data ?? body));
        })
        .catch((err: unknown) => {
          if (err instanceof DOMException && err.name === "AbortError") return;
          setMoves([]);
          setError(opening.explorerError);
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }, 350);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [open, fen, pool, disabled, opening.explorerError]);

  return (
    <div className="shrink-0 rounded-md border border-slate-700/70 bg-slate-950/60">
      <button
        type="button"
        className="flex w-full items-center justify-between gap-2 px-2 py-1 text-left"
        onClick={() => setOpen((value) => !value)}
      >
        <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
          {opening.explorerTitle}
        </span>
        <span className="inline-flex items-center gap-1 text-[10px] text-slate-500">
          {open ? copy.explorerClose : copy.explorerOpen}
          {open ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
        </span>
      </button>
      {open ? (
        <div className="space-y-1 px-2 pb-1.5">
          <div className="flex gap-1">
            {(["masters", "lichess"] as const).map((id) => (
              <button
                key={id}
                type="button"
                onClick={() => setPool(id)}
                className={`rounded px-1.5 py-0.5 text-[10px] ${
                  pool === id
                    ? "bg-cyan-500/20 text-cyan-100"
                    : "text-slate-400 hover:bg-slate-800"
                }`}
              >
                {id === "masters" ? opening.explorerPoolMasters : opening.explorerPoolLichess}
              </button>
            ))}
          </div>
          {loading ? (
            <p className="flex items-center gap-1 text-[11px] text-slate-400">
              <Loader2 className="h-3 w-3 animate-spin" />
              {opening.explorerLoading}
            </p>
          ) : null}
          {error && !loading ? (
            <p className="text-[11px] text-amber-300/90">{error}</p>
          ) : null}
          {!loading && !error && moves.length === 0 ? (
            <p className="text-[11px] text-slate-500">{copy.explorerEmpty}</p>
          ) : null}
          {!loading && !error && moves.length > 0 ? (
            <ul className="space-y-0.5">
              {moves.map((move) => (
                <li key={move.san}>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => onPlaySan(move.san)}
                    className="flex w-full items-center gap-2 rounded px-1 py-0.5 text-left text-[11px] hover:bg-slate-800 disabled:opacity-50"
                  >
                    <span className="w-14 font-mono text-slate-100">
                      {localizeSan(move.san, lang)}
                    </span>
                    <span className="font-mono text-cyan-300/90">
                      {copy.explorerWhiteShare.replace("{n}", String(move.whitePct))}
                    </span>
                    <span className="text-slate-500">{move.games.toLocaleString()}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          <p className="text-[10px] text-slate-600">
            {cached ? opening.explorerCached : opening.explorerPoolHint}
          </p>
        </div>
      ) : null}
    </div>
  );
}
