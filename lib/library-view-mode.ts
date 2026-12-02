const LIBRARY_STORAGE_KEY = "chess-avatar.library.viewMode";
const PLAY_STORAGE_KEY = "chess-avatar.play.viewMode";

export type LibraryViewMode = "list" | "cards" | "compact";

function parseViewMode(raw: string | null): LibraryViewMode | null {
  if (raw === "cards" || raw === "list" || raw === "compact") return raw;
  return null;
}

export function readLibraryViewMode(): LibraryViewMode {
  if (typeof window === "undefined") return "list";
  try {
    return parseViewMode(localStorage.getItem(LIBRARY_STORAGE_KEY)) ?? "list";
  } catch {
    return "list";
  }
}

export function writeLibraryViewMode(mode: LibraryViewMode): void {
  try {
    localStorage.setItem(LIBRARY_STORAGE_KEY, mode);
  } catch {
    /* ignore */
  }
}

export function readPlayViewMode(): LibraryViewMode {
  if (typeof window === "undefined") return "cards";
  try {
    return parseViewMode(localStorage.getItem(PLAY_STORAGE_KEY)) ?? "cards";
  } catch {
    return "cards";
  }
}

export function writePlayViewMode(mode: LibraryViewMode): void {
  try {
    localStorage.setItem(PLAY_STORAGE_KEY, mode);
  } catch {
    /* ignore */
  }
}
