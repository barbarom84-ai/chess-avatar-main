"use client";

import { Label } from "@/components/ui/label";
import { useLanguage } from "@/lib/language-context";
import {
  type AnalysisStrictnessId,
} from "@/lib/analysis-profiles";
import { type CoachToneId } from "@/lib/coach-tone";
import {
  isStockfishEngineId,
  type StockfishEngineId,
} from "@/lib/stockfish-engine-preference";

const SELECT_CLASS =
  "h-7 max-w-[9.5rem] rounded-md border border-slate-700 bg-slate-950 px-1.5 text-[11px] text-slate-200 focus:outline-none focus:ring-2 focus:ring-cyan-500/40";

export default function ReviewAnalysisControls({
  analysisStrictness,
  onStrictnessChange,
  isPremium,
  premiumDepth,
  onPremiumDepthChange,
  freeDepth,
  premiumDepthOptions,
  stockfishEngine,
  onStockfishEngineChange,
  coachTone,
  onCoachToneChange,
}: {
  analysisStrictness: AnalysisStrictnessId;
  onStrictnessChange: (value: AnalysisStrictnessId) => void;
  isPremium: boolean;
  premiumDepth: number;
  onPremiumDepthChange: (value: number) => void;
  freeDepth: number;
  premiumDepthOptions: readonly number[];
  stockfishEngine: StockfishEngineId;
  onStockfishEngineChange: (value: StockfishEngineId) => void;
  coachTone: CoachToneId;
  onCoachToneChange: (value: CoachToneId) => void;
}) {
  const { t } = useLanguage();
  const s = t.review.analysisSettings;

  return (
    <>
      <Label className="sr-only">{s.strictnessLabel}</Label>
      <select
        className={SELECT_CLASS}
        value={analysisStrictness}
        onChange={(e) =>
          onStrictnessChange(e.target.value as AnalysisStrictnessId)
        }
        aria-label={s.strictnessLabel}
        title={
          analysisStrictness === "relaxed"
            ? s.strictnessHintRelaxed
            : analysisStrictness === "standard"
              ? s.strictnessHintStandard
              : s.strictnessHintStrict
        }
      >
        <option value="relaxed">{s.strictnessRelaxed}</option>
        <option value="standard">{s.strictnessStandard}</option>
        <option value="strict">{s.strictnessStrict}</option>
      </select>

      <Label className="sr-only">{s.engineLabel}</Label>
      <select
        className={SELECT_CLASS}
        value={stockfishEngine}
        onChange={(e) => {
          const next = e.target.value;
          if (isStockfishEngineId(next)) onStockfishEngineChange(next);
        }}
        aria-label={s.engineLabel}
        title={s.engineHint}
      >
        <option value="sf19">{s.engineSf19}</option>
        <option value="legacy">{s.engineLegacy}</option>
      </select>

      {isPremium ? (
        <>
          <Label className="sr-only">{s.depthLabel}</Label>
          <select
            className={SELECT_CLASS}
            value={premiumDepth}
            onChange={(e) => onPremiumDepthChange(Number(e.target.value))}
            aria-label={s.depthLabel}
            title={s.depthHintPremium}
          >
            {premiumDepthOptions.map((d) => (
              <option key={d} value={d}>
                {s.depthOption.replace("{n}", String(d))}
              </option>
            ))}
          </select>
        </>
      ) : (
        <span
          className="inline-flex h-7 items-center rounded-md border border-slate-800 bg-slate-950/80 px-2 text-[11px] text-slate-400"
          title={s.depthLocked.replace("{n}", String(freeDepth))}
        >
          {s.depthOption.replace("{n}", String(freeDepth))}
        </span>
      )}

      <Label className="sr-only">{s.coachToneLabel}</Label>
      <select
        className={SELECT_CLASS}
        value={coachTone}
        onChange={(e) => onCoachToneChange(e.target.value as CoachToneId)}
        aria-label={s.coachToneLabel}
      >
        <option value="pedagogical">{s.coachTonePedagogical}</option>
        <option value="concise">{s.coachToneConcise}</option>
        <option value="witty">{s.coachToneWitty}</option>
      </select>
    </>
  );
}
