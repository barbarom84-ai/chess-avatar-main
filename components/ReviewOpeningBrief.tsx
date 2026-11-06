"use client";

import { Button } from "@/components/ui/button";
import { useLanguage } from "@/lib/language-context";
import {
  getOpeningDescription,
  getOpeningName,
  type Opening,
} from "@/lib/openings-library";
import type { OpeningBrief } from "@/lib/openings-registry";

export default function ReviewOpeningBrief({
  brief,
  plyCount,
  disabled,
  onPlaySan,
}: {
  brief: OpeningBrief;
  plyCount: number;
  disabled: boolean;
  onPlaySan: (san: string) => void;
}) {
  const { t, lang } = useLanguage();
  const opening = brief.opening;
  const character = opening
    ? t.review.openingBrief.character[opening.character]
    : null;
  const pastCatalog = Boolean(
    opening &&
      brief.continuations.length === 0 &&
      opening.uciMoves.length < plyCount
  );

  return (
    <section className="shrink-0 max-h-[7.25rem] overflow-y-auto rounded-md border border-slate-700/70 bg-slate-950/60 px-2 py-1.5">
      <div className="flex items-baseline gap-2 min-w-0">
        <h2 className="shrink-0 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
          {t.review.openingBrief.title}
        </h2>
        {opening ? (
          <p className="min-w-0 truncate text-[11px] font-semibold text-slate-100">
            {getOpeningName(opening, lang)}
            <span className="ml-1 font-mono font-normal text-cyan-300/80">
              {opening.eco}
            </span>
          </p>
        ) : null}
      </div>
      {brief.outOfBook ? (
        <p className="mt-0.5 text-[11px] leading-snug text-slate-300">
          {t.review.openingBrief.outOfBook}
        </p>
      ) : opening ? (
        <OpeningDetails opening={opening} character={character} lang={lang} />
      ) : plyCount > 0 ? (
        <p className="mt-0.5 truncate text-[11px] text-slate-300">
          {t.review.openingBrief.unnamed}
        </p>
      ) : null}
      {pastCatalog ? (
        <p className="mt-0.5 truncate text-[11px] text-slate-400">
          {t.review.openingBrief.outOfBook}
        </p>
      ) : null}
      {plyCount > 0 && brief.continuations.length > 0 ? (
        <ul className="mt-1 flex flex-wrap gap-1">
          {brief.continuations.map((continuation) => (
            <li key={continuation.uci} className="max-w-full">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={disabled}
                title={`${continuation.san} · ${getOpeningName(continuation.opening, lang)}`}
                className="h-6 max-w-full gap-1 px-1.5 text-left hover:bg-slate-800"
                onClick={() => onPlaySan(continuation.san)}
              >
                <span className="shrink-0 font-mono text-[11px] text-cyan-200">
                  {continuation.san}
                </span>
                <span className="min-w-0 truncate text-[10px] text-slate-400">
                  {getOpeningName(continuation.opening, lang)}
                </span>
              </Button>
            </li>
          ))}
        </ul>
      ) : opening && !pastCatalog ? (
        <p className="mt-0.5 truncate text-[11px] text-slate-500">
          {t.review.openingBrief.noContinuations}
        </p>
      ) : null}
    </section>
  );
}

function OpeningDetails({
  opening,
  character,
  lang,
}: {
  opening: Opening;
  character: string | null;
  lang: string;
}) {
  const { t } = useLanguage();
  const players = opening.famousPlayers?.filter(Boolean) ?? [];
  const meta = [
    character,
    t.review.openingBrief.difficulty.replace("{n}", String(opening.difficulty)),
    t.review.openingBrief.popularity.replace("{n}", String(opening.popularity)),
    players.length > 0 ? players.join(", ") : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <p
      className="mt-0.5 truncate text-[10px] text-slate-400"
      title={`${getOpeningDescription(opening, lang)} — ${meta}`}
    >
      {getOpeningDescription(opening, lang)}
      {meta ? <span className="text-slate-500"> · {meta}</span> : null}
    </p>
  );
}
