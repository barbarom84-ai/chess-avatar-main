"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Atom,
  Crown,
  Flame,
  Landmark,
  MessageCircle,
  Play,
  RotateCcw,
  Search,
  Sparkles,
  Swords,
} from "lucide-react";
import AvatarCardViewToggle from "@/components/AvatarCardViewToggle";
import AvatarTradingCard, {
  AvatarTradingCardGrid,
} from "@/components/AvatarTradingCard";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { getAvatarCardLabels } from "@/lib/avatar-card-labels";
import { useLanguage } from "@/lib/language-context";
import {
  readPlayViewMode,
  writePlayViewMode,
  type LibraryViewMode,
} from "@/lib/library-view-mode";
import { getOpeningById, getOpeningName } from "@/lib/openings-library";
import { personalityToAvatarCardModel } from "@/lib/personality-avatar-card";
import {
  listPersonalityOpponents,
  personalityArchetype,
  personalityBio,
  personalityDisplayName,
  personalityEra,
  type PersonalityAccent,
  type PersonalityKind,
  type PersonalityOpponent,
} from "@/lib/personality-opponents";
import {
  personalityPlayHref,
  resolvePersonalityStyle,
  type PersonalityStyleOverrides,
} from "@/lib/personality-to-engine";

const ACCENT: Record<
  PersonalityAccent,
  { ring: string; bg: string; text: string; border: string; bar: string }
> = {
  amber: {
    ring: "ring-amber-400/60",
    bg: "bg-amber-500/15",
    text: "text-amber-300",
    border: "border-amber-500/40",
    bar: "bg-amber-400",
  },
  rose: {
    ring: "ring-rose-400/60",
    bg: "bg-rose-500/15",
    text: "text-rose-300",
    border: "border-rose-500/40",
    bar: "bg-rose-400",
  },
  cyan: {
    ring: "ring-cyan-400/60",
    bg: "bg-cyan-500/15",
    text: "text-cyan-300",
    border: "border-cyan-500/40",
    bar: "bg-cyan-400",
  },
  violet: {
    ring: "ring-violet-400/60",
    bg: "bg-violet-500/15",
    text: "text-violet-300",
    border: "border-violet-500/40",
    bar: "bg-violet-400",
  },
  emerald: {
    ring: "ring-emerald-400/60",
    bg: "bg-emerald-500/15",
    text: "text-emerald-300",
    border: "border-emerald-500/40",
    bar: "bg-emerald-400",
  },
  orange: {
    ring: "ring-orange-400/60",
    bg: "bg-orange-500/15",
    text: "text-orange-300",
    border: "border-orange-500/40",
    bar: "bg-orange-400",
  },
  sky: {
    ring: "ring-sky-400/60",
    bg: "bg-sky-500/15",
    text: "text-sky-300",
    border: "border-sky-500/40",
    bar: "bg-sky-400",
  },
  fuchsia: {
    ring: "ring-fuchsia-400/60",
    bg: "bg-fuchsia-500/15",
    text: "text-fuchsia-300",
    border: "border-fuchsia-500/40",
    bar: "bg-fuchsia-400",
  },
  lime: {
    ring: "ring-lime-400/60",
    bg: "bg-lime-500/15",
    text: "text-lime-300",
    border: "border-lime-500/40",
    bar: "bg-lime-400",
  },
  stone: {
    ring: "ring-stone-400/60",
    bg: "bg-stone-500/15",
    text: "text-stone-300",
    border: "border-stone-500/40",
    bar: "bg-stone-400",
  },
  red: {
    ring: "ring-red-400/60",
    bg: "bg-red-500/15",
    text: "text-red-300",
    border: "border-red-500/40",
    bar: "bg-red-400",
  },
  indigo: {
    ring: "ring-indigo-400/60",
    bg: "bg-indigo-500/15",
    text: "text-indigo-300",
    border: "border-indigo-500/40",
    bar: "bg-indigo-400",
  },
  yellow: {
    ring: "ring-yellow-400/60",
    bg: "bg-yellow-500/15",
    text: "text-yellow-300",
    border: "border-yellow-500/40",
    bar: "bg-yellow-400",
  },
  teal: {
    ring: "ring-teal-400/60",
    bg: "bg-teal-500/15",
    text: "text-teal-300",
    border: "border-teal-500/40",
    bar: "bg-teal-400",
  },
  slate: {
    ring: "ring-slate-400/60",
    bg: "bg-slate-500/15",
    text: "text-slate-300",
    border: "border-slate-500/40",
    bar: "bg-slate-400",
  },
};

type PersonalitySort = "elo" | "name" | "difficulty";

function openingLabel(id: string, lang: string): string {
  const op = getOpeningById(id);
  return op ? getOpeningName(op, lang) : id;
}

function LabeledMiniBars({
  opponent,
  overrides,
  labels,
}: {
  opponent: PersonalityOpponent;
  overrides: PersonalityStyleOverrides;
  labels: { aggression: string; risk: string; positional: string };
}) {
  const resolved = resolvePersonalityStyle(opponent, overrides);
  const accent = ACCENT[opponent.accent];
  const rows = [
    { key: "a", label: labels.aggression, value: resolved.aggression },
    { key: "r", label: labels.risk, value: resolved.risk },
    { key: "p", label: labels.positional, value: resolved.positional },
  ];
  return (
    <div className="flex flex-col gap-1.5 mt-2 min-w-0">
      {rows.map((row) => (
        <div key={row.key} className="min-w-0">
          <div className="flex items-center justify-between gap-2 text-[10px] leading-none mb-0.5">
            <span className="text-slate-500 truncate">{row.label}</span>
            <span className="text-slate-400 tabular-nums shrink-0">{row.value}</span>
          </div>
          <div className="h-1 rounded-full bg-slate-800 overflow-hidden">
            <div
              className={`h-full ${accent.bar}`}
              style={{ width: `${row.value}%` }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

export default function PersonalityOpponentPicker({
  onPlay,
}: {
  onPlay: (href: string) => void;
}) {
  const { lang, t } = useLanguage();
  const router = useRouter();
  const copy = t.play.personalities;
  const cardLabels = useMemo(() => getAvatarCardLabels(t), [t]);
  const [kindFilter, setKindFilter] = useState<PersonalityKind | "all">("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState<PersonalitySort>("elo");
  const [viewMode, setViewMode] = useState<LibraryViewMode>("cards");
  const [selectedId, setSelectedId] = useState<string>(
    listPersonalityOpponents("legend")[0]?.id ?? "tal"
  );
  const [overrides, setOverrides] = useState<PersonalityStyleOverrides>({});

  useEffect(() => {
    setViewMode(readPlayViewMode());
  }, []);

  const opponents = useMemo(() => {
    const base =
      kindFilter === "all"
        ? listPersonalityOpponents()
        : listPersonalityOpponents(kindFilter);
    const q = searchQuery.trim().toLowerCase();
    const filtered = !q
      ? base
      : base.filter((p) => {
          const hay = [
            personalityDisplayName(p, lang),
            personalityEra(p, lang),
            personalityArchetype(p, lang),
            personalityBio(p, lang),
            p.years ?? "",
            p.id,
          ]
            .join(" ")
            .toLowerCase();
          return hay.includes(q);
        });

    const sorted = [...filtered];
    sorted.sort((a, b) => {
      if (sortBy === "name") {
        return personalityDisplayName(a, lang).localeCompare(
          personalityDisplayName(b, lang),
          lang
        );
      }
      if (sortBy === "difficulty") {
        return b.difficulty - a.difficulty || b.elo - a.elo;
      }
      return b.elo - a.elo;
    });
    return sorted;
  }, [kindFilter, searchQuery, sortBy, lang]);

  useEffect(() => {
    if (opponents.length === 0) return;
    if (!opponents.some((p) => p.id === selectedId)) {
      setSelectedId(opponents[0].id);
      setOverrides({});
    }
  }, [opponents, selectedId]);

  const selected =
    opponents.find((p) => p.id === selectedId) ?? opponents[0] ?? null;

  const resolved = selected
    ? resolvePersonalityStyle(selected, overrides)
    : null;

  const handleSelect = (id: string) => {
    setSelectedId(id);
    setOverrides({});
  };

  const startHref = selected
    ? personalityPlayHref(selected.id, overrides, selected)
    : "/play";

  const barLabels = {
    aggression: copy.aggression,
    risk: copy.risk,
    positional: copy.positional,
  };

  const renderTradingCard = (p: PersonalityOpponent, compact: boolean) => {
    const model = personalityToAvatarCardModel(
      p,
      cardLabels,
      lang,
      selected?.id === p.id ? overrides : {}
    );
    const selectedCard = selected?.id === p.id;
    return (
      <div
        key={p.id}
        className={selectedCard ? `rounded-xl ring-2 ${ACCENT[p.accent].ring}` : ""}
      >
        <AvatarTradingCard
          model={model}
          labels={cardLabels}
          size={compact ? "sm" : "md"}
          flippable
          className="w-full"
          onClick={() => handleSelect(p.id)}
          footer={
            <div className="flex items-center justify-center gap-0.5" data-card-action>
              <Button
                type="button"
                size="sm"
                className="bg-blue-600 hover:bg-blue-500 h-8 w-8 px-0"
                title={copy.startGame}
                aria-label={copy.startGame}
                onClick={() =>
                  onPlay(
                    personalityPlayHref(
                      p.id,
                      selected?.id === p.id ? overrides : {},
                      p
                    )
                  )
                }
              >
                <Play className="h-3.5 w-3.5" />
              </Button>
              <Button
                type="button"
                size="sm"
                className="bg-cyan-700 hover:bg-cyan-600 h-8 w-8 px-0"
                title={copy.chatWithBot}
                aria-label={copy.chatWithBot}
                onClick={() => router.push(`/coach/${encodeURIComponent(p.id)}`)}
              >
                <MessageCircle className="h-3.5 w-3.5" />
              </Button>
            </div>
          }
        />
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <div className="space-y-3 rounded-xl border border-slate-800/80 bg-slate-950/40 p-3">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="relative min-w-0 flex-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-500 pointer-events-none" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={copy.searchPlaceholder}
              className="pl-9 bg-slate-950 border-slate-700 text-slate-100"
              autoComplete="off"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Label className="text-xs text-slate-500 whitespace-nowrap">
              {copy.sortBy}
            </Label>
            <select
              className="rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5 text-sm text-slate-100"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as PersonalitySort)}
              aria-label={copy.sortBy}
            >
              <option value="elo">{copy.sortElo}</option>
              <option value="name">{copy.sortName}</option>
              <option value="difficulty">{copy.sortDifficulty}</option>
            </select>
            <AvatarCardViewToggle
              mode={viewMode}
              onChange={(m) => {
                setViewMode(m);
                writePlayViewMode(m);
              }}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              ["all", copy.filterAll, Swords],
              ["legend", copy.legends, Crown],
              ["fiction", copy.fiction, Sparkles],
              ["science", copy.science, Atom],
              ["archetype", copy.archetypes, Landmark],
            ] as const
          ).map(([key, label, Icon]) => (
            <Button
              key={key}
              type="button"
              size="sm"
              variant={kindFilter === key ? "default" : "outline"}
              className={
                kindFilter === key
                  ? "bg-cyan-600 hover:bg-cyan-500 text-white border-cyan-500"
                  : "border-slate-600 text-slate-200"
              }
              onClick={() => setKindFilter(key)}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </Button>
          ))}
          <span className="text-xs text-slate-500 ml-auto tabular-nums">
            {copy.resultCount.replace("{n}", String(opponents.length))}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[1fr_minmax(260px,320px)] gap-4 items-start">
        <div className="min-w-0">
          {opponents.length === 0 ? (
            <p className="text-sm text-slate-400 py-8 text-center">
              {copy.noSearchResults}
            </p>
          ) : viewMode === "list" ? (
            <div className="space-y-2">
              {opponents.map((p) => {
                const accent = ACCENT[p.accent];
                const selectedCard = selected?.id === p.id;
                const name = personalityDisplayName(p, lang);
                const era = personalityEra(p, lang);
                return (
                  <div
                    key={p.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => handleSelect(p.id)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        handleSelect(p.id);
                      }
                    }}
                    className={`w-full text-left rounded-xl border bg-slate-900/80 p-3 transition-all hover:border-cyan-500/50 cursor-pointer ${
                      selectedCard
                        ? `ring-2 ${accent.ring} ${accent.border} ${accent.bg}`
                        : "border-slate-700/80"
                    }`}
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      {p.portraitUrl ? (
                        <img
                          src={p.portraitUrl}
                          alt=""
                          className={`h-12 w-12 shrink-0 rounded-full border ${accent.border} object-cover bg-slate-950`}
                        />
                      ) : (
                        <div
                          className={`h-12 w-12 shrink-0 rounded-full border ${accent.border} ${accent.bg} ${accent.text} flex items-center justify-center font-bold text-sm`}
                          aria-hidden
                        >
                          {p.portraitInitials}
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p
                              className="font-semibold text-slate-100 truncate"
                              title={name}
                            >
                              {name}
                            </p>
                            <p
                              className="text-[11px] text-slate-400 truncate"
                              title={
                                era + (p.years ? ` · ${p.years}` : "")
                              }
                            >
                              {era}
                              {p.years ? ` · ${p.years}` : ""}
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-1 shrink-0">
                            <Badge
                              variant="outline"
                              className={`text-[10px] h-5 px-1.5 ${accent.border} ${accent.text}`}
                            >
                              {personalityArchetype(p, lang)}
                            </Badge>
                            <Badge
                              variant="outline"
                              className="text-[10px] h-5 px-1.5 border-slate-600 text-slate-400"
                            >
                              {p.elo} Elo
                            </Badge>
                            <Button
                              type="button"
                              size="sm"
                              className="bg-blue-600 hover:bg-blue-500 h-7 w-7 px-0"
                              title={copy.startGame}
                              aria-label={copy.startGame}
                              onClick={(e) => {
                                e.stopPropagation();
                                onPlay(
                                  personalityPlayHref(
                                    p.id,
                                    selected?.id === p.id ? overrides : {},
                                    p
                                  )
                                );
                              }}
                            >
                              <Play className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              className="bg-cyan-700 hover:bg-cyan-600 h-7 w-7 px-0"
                              title={copy.chatWithBot}
                              aria-label={copy.chatWithBot}
                              onClick={(e) => {
                                e.stopPropagation();
                                router.push(
                                  `/coach/${encodeURIComponent(p.id)}`
                                );
                              }}
                            >
                              <MessageCircle className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </div>
                        <LabeledMiniBars
                          opponent={p}
                          overrides={selectedCard ? overrides : {}}
                          labels={barLabels}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <AvatarTradingCardGrid compact={viewMode === "compact"}>
              {opponents.map((p) =>
                renderTradingCard(p, viewMode === "compact")
              )}
            </AvatarTradingCardGrid>
          )}
        </div>

        {selected && resolved && (
          <Card className="flex max-h-[min(36rem,calc(100dvh-5rem))] flex-col overflow-hidden bg-slate-900 border-slate-700/80 xl:sticky xl:top-20">
            <CardContent className="flex-1 space-y-3 overflow-y-auto pt-5 pb-3">
              <div className="flex items-start gap-3 min-w-0">
                {selected.portraitUrl ? (
                  <img
                    src={selected.portraitUrl}
                    alt=""
                    className={`h-14 w-14 shrink-0 rounded-full border ${ACCENT[selected.accent].border} object-cover bg-slate-950`}
                  />
                ) : (
                  <div
                    className={`h-14 w-14 shrink-0 rounded-full border ${ACCENT[selected.accent].border} ${ACCENT[selected.accent].bg} ${ACCENT[selected.accent].text} flex items-center justify-center font-bold`}
                  >
                    {selected.portraitInitials}
                  </div>
                )}
                <div className="min-w-0">
                  <h2
                    className="text-lg font-bold text-cyan-100 truncate"
                    title={personalityDisplayName(selected, lang)}
                  >
                    {personalityDisplayName(selected, lang)}
                  </h2>
                  <p className="text-xs text-slate-400 truncate">
                    {personalityEra(selected, lang)}
                    {selected.years ? ` · ${selected.years}` : ""}
                  </p>
                  <div className="flex flex-wrap gap-1 mt-1.5">
                    <Badge
                      variant="outline"
                      className={`text-[10px] ${ACCENT[selected.accent].border} ${ACCENT[selected.accent].text}`}
                    >
                      {personalityArchetype(selected, lang)}
                    </Badge>
                    <Badge
                      variant="outline"
                      className="text-[10px] border-slate-600 text-slate-400"
                    >
                      {selected.elo} Elo
                    </Badge>
                  </div>
                </div>
              </div>

              <p className="text-sm text-slate-300 leading-relaxed">
                {personalityBio(selected, lang)}
              </p>

              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-1.5">
                  {copy.openings}
                </p>
                <p className="text-xs text-slate-300 break-words">
                  <span className="text-slate-500">{copy.white}: </span>
                  {selected.whiteOpenings
                    .map((o) => openingLabel(o.id, lang))
                    .join(" · ")}
                </p>
                <p className="text-xs text-slate-300 mt-1 break-words">
                  <span className="text-slate-500">{copy.black}: </span>
                  {selected.blackOpenings
                    .map((o) => openingLabel(o.id, lang))
                    .join(" · ")}
                </p>
              </div>

              <div className="space-y-4 pt-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-cyan-200 flex items-center gap-1.5 min-w-0">
                    <Flame className="h-4 w-4 shrink-0" />
                    <span className="truncate">{copy.tweakTitle}</span>
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-7 text-xs text-slate-400 shrink-0"
                    onClick={() => setOverrides({})}
                  >
                    <RotateCcw className="h-3 w-3" />
                    {copy.resetSliders}
                  </Button>
                </div>
                <p className="text-[11px] text-slate-500 -mt-2">{copy.tweakHint}</p>

                <div className="space-y-1">
                  <div className="flex justify-between text-xs gap-2">
                    <Label className="text-slate-300">{copy.aggression}</Label>
                    <span className="text-cyan-300 tabular-nums shrink-0">
                      {resolved.aggression}
                    </span>
                  </div>
                  <Slider
                    min={0}
                    max={100}
                    step={1}
                    value={[resolved.aggression]}
                    onValueChange={(vals) => {
                      const v = vals[0];
                      if (v === undefined) return;
                      setOverrides((prev) => ({ ...prev, aggression: v }));
                    }}
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-xs gap-2">
                    <Label className="text-slate-300">{copy.risk}</Label>
                    <span className="text-cyan-300 tabular-nums shrink-0">
                      {resolved.risk}
                    </span>
                  </div>
                  <Slider
                    min={0}
                    max={100}
                    step={1}
                    value={[resolved.risk]}
                    onValueChange={(vals) => {
                      const v = vals[0];
                      if (v === undefined) return;
                      setOverrides((prev) => ({ ...prev, risk: v }));
                    }}
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-xs gap-2">
                    <Label className="text-slate-300">{copy.positional}</Label>
                    <span className="text-cyan-300 tabular-nums shrink-0">
                      {resolved.positional}
                    </span>
                  </div>
                  <Slider
                    min={0}
                    max={100}
                    step={1}
                    value={[resolved.positional]}
                    onValueChange={(vals) => {
                      const v = vals[0];
                      if (v === undefined) return;
                      setOverrides((prev) => ({ ...prev, positional: v }));
                    }}
                  />
                  <p className="text-[10px] text-slate-500">{copy.positionalHint}</p>
                </div>
              </div>
            </CardContent>
            <div className="sticky bottom-0 z-10 shrink-0 border-t border-slate-800 bg-slate-900/95 px-4 py-3 backdrop-blur-sm">
              <div className="flex gap-2">
                <Button
                  type="button"
                  className="flex-1 bg-blue-600 hover:bg-blue-500 text-white"
                  onClick={() => onPlay(startHref)}
                >
                  <Play className="h-4 w-4" />
                  {copy.startGame}
                </Button>
                <Button
                  type="button"
                  className="bg-cyan-700 hover:bg-cyan-600 text-white px-3"
                  title={copy.chatWithBot}
                  aria-label={copy.chatWithBot}
                  onClick={() =>
                    router.push(`/coach/${encodeURIComponent(selected.id)}`)
                  }
                >
                  <MessageCircle className="h-4 w-4" />
                  <span className="hidden sm:inline">{copy.chatWithBot}</span>
                </Button>
              </div>
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}
