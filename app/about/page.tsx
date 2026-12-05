"use client";

import { Suspense, useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  Bug,
  ChevronDown,
  Copy,
  HelpCircle,
  Sparkles,
  Wrench,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useLanguage } from "@/lib/language-context";
import {
  APP_BUILD,
  APP_VERSION,
  formatBuildTime,
  getDiagnostics,
} from "@/lib/app-version";
import {
  RELEASES,
  formatReleaseDate,
  knownIssues,
  type ChangeKind,
} from "@/lib/changelog";

const TABS = ["news", "faq", "bug"] as const;
type AboutTab = (typeof TABS)[number];

const KIND_STYLE: Record<ChangeKind, { icon: LucideIcon; className: string }> = {
  feature: { icon: Sparkles, className: "border-cyan-700/50 bg-cyan-950/40 text-cyan-200" },
  improvement: { icon: Zap, className: "border-violet-700/50 bg-violet-950/40 text-violet-200" },
  fix: { icon: Wrench, className: "border-emerald-700/50 bg-emerald-950/40 text-emerald-200" },
  "known-issue": {
    icon: AlertTriangle,
    className: "border-amber-700/50 bg-amber-950/40 text-amber-200",
  },
};

function isAboutTab(value: string | null): value is AboutTab {
  return value !== null && (TABS as readonly string[]).includes(value);
}

function AboutContent() {
  const { t, lang } = useLanguage();
  const a = t.aboutPage;
  const about = t.navigation.about;
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const tabParam = searchParams.get("tab");
  const tab: AboutTab = isAboutTab(tabParam) ? tabParam : "news";
  const buildTime = formatBuildTime(lang);
  const issues = knownIssues();

  const [diagnostics, setDiagnostics] = useState("");
  useEffect(() => {
    setDiagnostics(getDiagnostics(lang));
  }, [lang]);

  const kindLabel = (kind: ChangeKind) =>
    kind === "known-issue" ? a.news.kinds.knownIssue : a.news.kinds[kind];

  const handleTabChange = (value: string) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set("tab", value);
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(diagnostics || getDiagnostics(lang));
      toast.success(about.copied);
    } catch {
      toast.error(about.copyFailed);
    }
  };

  return (
    <main className="min-h-screen theme-gradient theme-text-primary p-3 md:p-6">
      <div className="max-w-4xl mx-auto space-y-4">
        <header className="flex flex-wrap items-center gap-4">
          <Image src="/knight-logo-192.webp" alt="" width={56} height={56} unoptimized />
          <div className="min-w-[12rem] flex-1">
            <h1 className="text-xl md:text-2xl font-bold text-slate-100">{a.title}</h1>
            <p className="text-slate-500 text-xs">{a.subtitle}</p>
          </div>
          <dl className="flex w-full flex-wrap gap-x-4 gap-y-1 rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs md:w-auto">
            <div className="flex gap-1.5">
              <dt className="text-slate-500">{about.version}</dt>
              <dd className="font-mono text-slate-100">{APP_VERSION}</dd>
            </div>
            <div className="flex gap-1.5">
              <dt className="text-slate-500">{about.build}</dt>
              <dd className="font-mono text-cyan-200">{APP_BUILD}</dd>
            </div>
            {buildTime && (
              <div className="flex gap-1.5">
                <dt className="text-slate-500">{about.buildDate}</dt>
                <dd className="text-slate-300">{buildTime}</dd>
              </div>
            )}
          </dl>
        </header>

        <Tabs value={tab} onValueChange={handleTabChange} className="gap-4">
          <TabsList className="w-full sm:w-fit">
            <TabsTrigger value="news" data-testid="about-tab-news">
              <Sparkles />
              {a.tabs.news}
            </TabsTrigger>
            <TabsTrigger value="faq" data-testid="about-tab-faq">
              <HelpCircle />
              {a.tabs.faq}
            </TabsTrigger>
            <TabsTrigger value="bug" data-testid="about-tab-bug">
              <Bug />
              {a.tabs.bug}
            </TabsTrigger>
          </TabsList>

          <TabsContent value="news" className="space-y-4">
            {RELEASES.map((release, index) => (
              <Card key={release.version} className="bg-slate-900/80 border-slate-700">
                <CardHeader>
                  <CardTitle className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-slate-100">
                    <span className="font-mono text-cyan-300">v{release.version}</span>
                    <span className="text-base">{release.title[lang]}</span>
                    {index === 0 && (
                      <span className="rounded border border-cyan-700/50 bg-cyan-950/40 px-1.5 py-0.5 text-[11px] font-medium text-cyan-200">
                        {a.news.latest}
                      </span>
                    )}
                    <span className="ml-auto text-xs font-normal text-slate-500">
                      {formatReleaseDate(release.date, lang)}
                    </span>
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <ul className="space-y-2">
                    {release.changes.map((change) => {
                      const style = KIND_STYLE[change.kind];
                      const Icon = style.icon;
                      return (
                        <li key={change.en} className="flex items-start gap-3 text-sm text-slate-300">
                          <span
                            className={`inline-flex w-28 shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] font-medium ${style.className}`}
                          >
                            <Icon className="h-3 w-3" />
                            {kindLabel(change.kind)}
                          </span>
                          <span>{change[lang]}</span>
                        </li>
                      );
                    })}
                  </ul>
                </CardContent>
              </Card>
            ))}

            <Card className="bg-slate-900/80 border-slate-700">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base text-amber-200">
                  <AlertTriangle className="h-4 w-4" />
                  {a.news.knownIssuesTitle}
                </CardTitle>
              </CardHeader>
              <CardContent>
                {issues.length === 0 ? (
                  <p className="text-sm text-slate-400">
                    {a.news.knownIssuesEmpty}{" "}
                    <Link href="/about?tab=bug" className="text-cyan-300 hover:text-cyan-200">
                      {about.reportBug}
                    </Link>
                  </p>
                ) : (
                  <ul className="list-disc space-y-1 pl-5 text-sm text-slate-300">
                    {issues.map((issue) => (
                      <li key={issue.en}>{issue[lang]}</li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="faq">
            <Card className="bg-slate-900/80 border-slate-700">
              <CardHeader>
                <CardTitle className="text-slate-100">{a.faq.title}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {a.faq.items.map((item) => (
                  <details
                    key={item.q}
                    className="group rounded-lg border border-slate-800 bg-slate-950/50 px-4 py-3 open:border-cyan-800/60"
                  >
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-medium text-slate-200 [&::-webkit-details-marker]:hidden">
                      {item.q}
                      <ChevronDown className="h-4 w-4 shrink-0 text-slate-500 transition-transform group-open:rotate-180" />
                    </summary>
                    <p className="mt-2 text-sm leading-relaxed text-slate-400">{item.a}</p>
                    <Link
                      href={item.href}
                      className="mt-2 inline-block text-xs font-medium text-cyan-300 hover:text-cyan-200"
                    >
                      {item.link} →
                    </Link>
                  </details>
                ))}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="bug">
            <Card className="bg-slate-900/80 border-slate-700">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-slate-100">
                  <Bug className="h-5 w-5 text-cyan-400" />
                  {a.bug.title}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <p className="text-sm text-slate-400">{a.bug.intro}</p>
                <div>
                  <h3 className="mb-2 text-sm font-semibold text-slate-200">{a.bug.tipsTitle}</h3>
                  <ol className="list-decimal space-y-1 pl-5 text-sm text-slate-300">
                    {a.bug.tips.map((tip) => (
                      <li key={tip}>{tip}</li>
                    ))}
                  </ol>
                </div>
                <div>
                  <div className="mb-2 flex items-center justify-between gap-3">
                    <h3 className="text-sm font-semibold text-slate-200">{a.bug.diagnosticsTitle}</h3>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleCopy}
                      className="h-7 border-slate-700 bg-slate-900 text-xs text-slate-200"
                    >
                      <Copy className="mr-1 h-3 w-3" />
                      {a.bug.copy}
                    </Button>
                  </div>
                  <pre className="overflow-x-auto whitespace-pre-wrap break-all rounded-lg border border-slate-800 bg-slate-950 p-3 font-mono text-xs text-slate-400">
                    {diagnostics}
                  </pre>
                </div>
                <Button asChild className="w-full bg-cyan-600 font-bold text-white hover:bg-cyan-700">
                  <Link href="/contact?topic=bug" data-testid="about-report-bug">
                    <Bug className="mr-2 h-4 w-4" />
                    {a.bug.cta}
                  </Link>
                </Button>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>
    </main>
  );
}

export default function AboutPage() {
  return (
    <Suspense fallback={null}>
      <AboutContent />
    </Suspense>
  );
}
