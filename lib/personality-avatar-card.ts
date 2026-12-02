import type { AvatarCardLabels, AvatarCardModel } from "@/lib/avatar-card-model";
import {
  buildAvatarCardModel,
  minimalPersonaStatsFromConfig,
} from "@/lib/avatar-card-model";
import type { TraitLang } from "@/lib/avatar-trait-pools";
import type { PersonalityOpponent } from "@/lib/personality-opponents";
import {
  personalityToEngineConfig,
  playingStyleFromPersonality,
  type PersonalityStyleOverrides,
} from "@/lib/personality-to-engine";
import type { ProfileMetadata } from "@/types/chess";

export function personalityToAvatarCardModel(
  opponent: PersonalityOpponent,
  labels: AvatarCardLabels,
  lang: string = "en",
  overrides: PersonalityStyleOverrides = {}
): AvatarCardModel {
  const config = personalityToEngineConfig(opponent, overrides, lang);
  const stats = minimalPersonaStatsFromConfig(config);
  const playingStyle = playingStyleFromPersonality(opponent, overrides);
  const traitLang: TraitLang = lang === "en" ? "en" : "fr";
  const metadata = { playingStyle } as ProfileMetadata;

  return buildAvatarCardModel({
    stats,
    config,
    metadata,
    labels,
    lang: traitLang,
  });
}
