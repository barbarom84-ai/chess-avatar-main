"use client";

import Image from "next/image";
import Link from "next/link";
import { Bug, ChevronRight, Copy } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/lib/language-context";
import {
  APP_BUILD,
  APP_ENV,
  APP_NAME,
  APP_VERSION,
  formatBuildTime,
  getDiagnostics,
} from "@/lib/app-version";
import { LATEST_RELEASE, formatReleaseDate } from "@/lib/changelog";

const MAX_HIGHLIGHTS = 3;

export default function AboutDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t, lang } = useLanguage();
  const copy = t.navigation.about;
  const buildTime = formatBuildTime(lang);
  const envLabel =
    APP_ENV === "preview" ? copy.envPreview : APP_ENV === "development" ? copy.envDevelopment : null;
  const highlights = LATEST_RELEASE?.changes
    .filter((c) => c.kind !== "known-issue")
    .slice(0, MAX_HIGHLIGHTS);

  const close = () => onOpenChange(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(getDiagnostics(lang));
      toast.success(copy.copied);
    } catch {
      toast.error(copy.copyFailed);
    }
  };

  const footerLinks = [
    { href: "/guide", label: copy.links.guide },
    { href: "/about?tab=faq", label: copy.links.faq },
    { href: "/contact", label: copy.links.contact },
    { href: "/terms", label: copy.links.terms },
    { href: "/privacy", label: copy.links.privacy },
    { href: "/refund", label: copy.links.refund },
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="theme-bg-secondary max-w-md border-slate-700">
        <DialogHeader className="items-center text-center sm:text-center">
          <Image
            src="/knight-logo-192.webp"
            alt=""
            width={56}
            height={56}
            className="mx-auto mb-2"
            unoptimized
          />
          <DialogTitle className="text-cyan-300">{copy.title}</DialogTitle>
          <DialogDescription>{copy.tagline}</DialogDescription>
        </DialogHeader>

        <dl className="space-y-2 rounded-lg border border-slate-800 bg-slate-950/60 px-4 py-3 text-sm">
          <div className="flex items-baseline justify-between gap-3">
            <dt className="text-slate-500">{copy.version}</dt>
            <dd className="font-mono text-slate-100">{APP_VERSION}</dd>
          </div>
          <div className="flex items-baseline justify-between gap-3">
            <dt className="text-slate-500">{copy.build}</dt>
            <dd className="font-mono text-cyan-200" title={APP_NAME}>
              {APP_BUILD}
            </dd>
          </div>
          {buildTime && (
            <div className="flex items-baseline justify-between gap-3">
              <dt className="text-slate-500">{copy.buildDate}</dt>
              <dd className="text-slate-300">{buildTime}</dd>
            </div>
          )}
          {envLabel && (
            <div className="flex items-baseline justify-between gap-3">
              <dt className="text-slate-500">{copy.environment}</dt>
              <dd>
                <span className="rounded border border-amber-600/50 bg-amber-950/40 px-1.5 py-0.5 text-xs text-amber-200">
                  {envLabel}
                </span>
              </dd>
            </div>
          )}
        </dl>

        {LATEST_RELEASE && highlights && highlights.length > 0 && (
          <section className="rounded-lg border border-slate-800 bg-slate-950/40 px-4 py-3">
            <div className="mb-2 flex items-baseline justify-between gap-3">
              <h3 className="text-sm font-semibold text-slate-200">
                {copy.whatsNew}{" "}
                <span className="font-mono text-xs text-cyan-300">v{LATEST_RELEASE.version}</span>
              </h3>
              <span className="text-xs text-slate-500">
                {formatReleaseDate(LATEST_RELEASE.date, lang)}
              </span>
            </div>
            <ul className="space-y-1 text-xs text-slate-400">
              {highlights.map((change) => (
                <li key={change.en} className="flex gap-2">
                  <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-cyan-400" />
                  <span>{change[lang]}</span>
                </li>
              ))}
            </ul>
            <Link
              href="/about?tab=news"
              onClick={close}
              className="mt-2 inline-flex items-center text-xs font-medium text-cyan-300 hover:text-cyan-200"
            >
              {copy.seeAll}
              <ChevronRight className="h-3.5 w-3.5" />
            </Link>
          </section>
        )}

        <div className="grid grid-cols-2 gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleCopy}
            className="border-slate-700 bg-slate-900 text-slate-200"
          >
            <Copy className="mr-1.5 h-3.5 w-3.5" />
            {copy.copyDiagnostics}
          </Button>
          <Button asChild size="sm" className="bg-cyan-700 text-white hover:bg-cyan-600">
            <Link href="/contact?topic=bug" onClick={close}>
              <Bug className="mr-1.5 h-3.5 w-3.5" />
              {copy.reportBug}
            </Link>
          </Button>
        </div>

        <nav className="flex flex-wrap justify-center gap-x-3 gap-y-1 border-t border-slate-800 pt-3 text-xs">
          {footerLinks.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              onClick={close}
              className="text-slate-400 hover:text-cyan-300"
            >
              {link.label}
            </Link>
          ))}
        </nav>
        <p className="text-center text-[11px] text-slate-600">
          © {new Date().getFullYear()} {APP_NAME}. {copy.copyright}
        </p>
      </DialogContent>
    </Dialog>
  );
}
