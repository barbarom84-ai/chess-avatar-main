"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Loader2, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import AvatarChatPanel from "@/components/AvatarChatPanel";
import { useLanguage } from "@/lib/language-context";
import { minimalPersonaStatsFromConfig } from "@/lib/avatar-card-model";
import {
  getPersonalityOpponent,
} from "@/lib/personality-opponents";
import { personalityToEngineConfig } from "@/lib/personality-to-engine";
import { getProfileById } from "@/lib/supabase-storage";
import type { EngineConfig, PersonaStats } from "@/lib/analysis";

type CoachSubject = {
  stats: PersonaStats;
  config: EngineConfig;
  avatarUrl?: string | null;
  backHref: string;
  backLabel: string;
};

export default function CoachPage() {
  const { t, lang } = useLanguage();
  const params = useParams<{ profileId: string }>();
  const profileId = typeof params.profileId === "string" ? params.profileId : "";
  const [subject, setSubject] = useState<CoachSubject | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!profileId) {
      setLoading(false);
      setSubject(null);
      return;
    }
    let cancelled = false;
    setLoading(true);

    const resolve = async () => {
      const row = await getProfileById(profileId);
      if (cancelled) return;

      if (row) {
        const stats = row.stats as PersonaStats;
        const config = row.config as EngineConfig;
        setSubject({
          stats,
          config,
          avatarUrl: config.avatarUrl || stats.avatarUrl || row.avatar_url,
          backHref: "/avatars",
          backLabel: t.avatarChat.backToAvatars,
        });
        setLoading(false);
        return;
      }

      const opponent = getPersonalityOpponent(profileId);
      if (opponent) {
        const config = personalityToEngineConfig(opponent, {}, lang);
        const stats = minimalPersonaStatsFromConfig(config);
        setSubject({
          stats,
          config,
          avatarUrl: config.avatarUrl || opponent.portraitUrl,
          backHref: "/play",
          backLabel: t.play.personalities.changeOpponent,
        });
        setLoading(false);
        return;
      }

      setSubject(null);
      setLoading(false);
    };

    void resolve();
    return () => {
      cancelled = true;
    };
  }, [profileId, lang, t.avatarChat.backToAvatars, t.play.personalities.changeOpponent]);

  const title = subject
    ? t.avatarChat.titleWithName.replace("{name}", subject.stats.username)
    : t.pages.coach.title;

  return (
    <main className="min-h-screen theme-gradient theme-text-primary p-4 md:p-8">
      <div className="max-w-2xl mx-auto space-y-4 flex flex-col min-h-[80vh]">
        <div className="flex items-center">
          <Link href={subject?.backHref ?? "/avatars"}>
            <Button variant="ghost" className="text-cyan-300 hover:text-cyan-100">
              <ArrowLeft className="mr-2 h-4 w-4" />
              {subject?.backLabel ?? t.avatarChat.backToAvatars}
            </Button>
          </Link>
          <h1 className="sr-only">{title}</h1>
        </div>

        {loading ? (
          <div className="flex-1 flex items-center justify-center text-slate-500">
            <Loader2 className="h-6 w-6 animate-spin mr-2" />
          </div>
        ) : !subject ? (
          <Card className="theme-bg-secondary border-cyan-500/20">
            <CardContent className="pt-6">
              <Alert variant="destructive" className="bg-red-900/20 border-red-700/50 text-red-200">
                <AlertCircle className="h-4 w-4" />
                <AlertTitle>{t.common.error}</AlertTitle>
                <AlertDescription>{t.avatarChat.notFound}</AlertDescription>
              </Alert>
            </CardContent>
          </Card>
        ) : (
          <AvatarChatPanel
            stats={subject.stats}
            config={subject.config}
            avatarUrl={subject.avatarUrl}
            variant="page"
          />
        )}
      </div>
    </main>
  );
}
