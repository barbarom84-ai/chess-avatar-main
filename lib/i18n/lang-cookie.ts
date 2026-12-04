import type { Language } from "./index";

/** Read by the root layout to render the right language on the server. */
export const LANG_COOKIE = "chess-avatar-lang";
export const LANG_STORAGE_KEY = "chess-avatar-lang";

export function parseLangCookie(value: string | undefined): Language {
  return value === "fr" ? "fr" : "en";
}
