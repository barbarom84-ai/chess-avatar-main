"use client";

import {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useMemo,
  type ReactNode,
} from "react";
import { loadLocale, type Language, type TranslationKey } from "./i18n";
import { LANG_COOKIE, LANG_STORAGE_KEY } from "./i18n/lang-cookie";

interface LanguageContextType {
  lang: Language;
  setLang: (lang: Language) => void;
  t: TranslationKey;
  ready: boolean;
}

const LanguageContext = createContext<LanguageContextType | undefined>(
  undefined
);

const DEFAULT_LANG: Language = "en";

function readStoredLang(fallback: Language): Language {
  if (typeof window === "undefined") return fallback;
  const saved = localStorage.getItem(LANG_STORAGE_KEY);
  return saved === "fr" || saved === "en" ? saved : fallback;
}

function persistLang(lang: Language) {
  try {
    localStorage.setItem(LANG_STORAGE_KEY, lang);
  } catch {
    /* private mode */
  }
  document.cookie = `${LANG_COOKIE}=${lang}; path=/; max-age=31536000; samesite=lax`;
}

export function LanguageProvider({
  children,
  initialLang = DEFAULT_LANG,
  initialT = null,
}: {
  children: ReactNode;
  /** Language resolved on the server (cookie), so the first render already has content. */
  initialLang?: Language;
  initialT?: TranslationKey | null;
}) {
  const [lang, setLangState] = useState<Language>(initialLang);
  const [t, setT] = useState<TranslationKey | null>(initialT);

  const applyLocale = useCallback(async (nextLang: Language) => {
    const bundle = await loadLocale(nextLang);
    setT(bundle);
    setLangState(nextLang);
  }, []);

  useEffect(() => {
    // localStorage stays the source of truth for users who chose a language before the cookie existed.
    const stored = readStoredLang(initialLang);
    persistLang(stored);
    if (stored !== initialLang || !initialT) void applyLocale(stored);
  }, [applyLocale, initialLang, initialT]);

  const setLang = useCallback(
    (newLang: Language) => {
      persistLang(newLang);
      void applyLocale(newLang);
    },
    [applyLocale]
  );

  const value = useMemo<LanguageContextType | null>(
    () => (t ? { lang, setLang, t, ready: true } : null),
    [lang, setLang, t]
  );

  if (!value) {
    return (
      <div className="min-h-screen theme-gradient theme-text-primary" aria-busy="true" />
    );
  }

  return (
    <LanguageContext.Provider value={value}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const context = useContext(LanguageContext);
  if (context === undefined) {
    throw new Error("useLanguage must be used within a LanguageProvider");
  }
  return context;
}
