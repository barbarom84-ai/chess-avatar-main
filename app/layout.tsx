import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import Navigation from "@/components/Navigation";
import NavContentOffset from "@/components/navigation/NavContentOffset";
import SiteMaintenanceOverlay from "@/components/SiteMaintenanceOverlay";
import { ChessboardSettingsProvider } from "@/contexts/ChessboardSettingsContext";
import { SiteConfigProvider } from "@/contexts/SiteConfigContext";
import { cookies } from "next/headers";
import { LanguageProvider } from "@/lib/language-context";
import { loadLocale } from "@/lib/i18n";
import { LANG_COOKIE, parseLangCookie } from "@/lib/i18n/lang-cookie";
import { SiteNotificationsProvider } from "@/contexts/SiteNotificationsContext";
import { Toaster } from "sonner";
import MonitoringProviders from "@/components/MonitoringProviders";
import PvpActiveGameBanner from "@/components/pvp/PvpActiveGameBanner";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: "Chess Avatar - AI Chess Bot Builder",
    template: "%s | Chess Avatar",
  },
  description: "Analyze your chess games and create custom AI bots based on your playing style",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  const lang = parseLangCookie((await cookies()).get(LANG_COOKIE)?.value);
  const initialT = await loadLocale(lang);
  const BUILD_ID =
    process.env.NEXT_PUBLIC_BUILD_ID ??
    process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ??
    process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ??
    "dev";

  return (
    <html lang={lang} className="dark" suppressHydrationWarning data-build={BUILD_ID}>
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased`}
      >
        <LanguageProvider initialLang={lang} initialT={initialT}>
          <SiteConfigProvider>
            <ChessboardSettingsProvider>
              <SiteNotificationsProvider>
              <Navigation />
              <NavContentOffset>{children}</NavContentOffset>
              <Suspense fallback={null}>
                <PvpActiveGameBanner />
              </Suspense>
              <SiteMaintenanceOverlay />
              <MonitoringProviders />
            <Toaster
              theme="dark"
              position="bottom-right"
              toastOptions={{
                style: {
                  background: '#0F2341',
                  border: '1px solid rgba(0, 255, 255, 0.2)',
                  color: '#E2E8F0',
                  fontFamily: 'var(--font-geist-sans)',
                },
                classNames: {
                  success: 'toast-success',
                  error: 'toast-error',
                },
              }}
            />
              </SiteNotificationsProvider>
          </ChessboardSettingsProvider>
          </SiteConfigProvider>
        </LanguageProvider>
      </body>
    </html>
  );
}
