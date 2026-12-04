/**
 * Typed, SSR-safe localStorage access. Reads go through a `parse` guard so a corrupted or
 * outdated value degrades to the fallback instead of flowing into the app untyped.
 */

export interface StorageItem<T> {
  get(): T;
  set(value: T): void;
  remove(): void;
}

type Parse<T> = (value: unknown) => T | null;

function getStorage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    // Some privacy modes throw on access.
    return null;
  }
}

export function readJson<T>(key: string, parse: Parse<T>, fallback: T): T {
  const storage = getStorage();
  if (!storage) return fallback;
  try {
    const raw = storage.getItem(key);
    if (raw == null) return fallback;
    return parse(JSON.parse(raw)) ?? fallback;
  } catch {
    return fallback;
  }
}

/** Returns false when the write could not happen (SSR, quota, privacy mode). */
export function writeJson(key: string, value: unknown): boolean {
  const storage = getStorage();
  if (!storage) return false;
  try {
    storage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function removeKey(key: string): void {
  try {
    getStorage()?.removeItem(key);
  } catch {
    /* ignore */
  }
}

export function storageItem<T>(key: string, parse: Parse<T>, fallback: () => T): StorageItem<T> {
  return {
    get: () => readJson(key, parse, fallback()),
    set: (value) => {
      writeJson(key, value);
    },
    remove: () => removeKey(key),
  };
}

/** Parse guard for arrays: keeps the valid entries and drops the rest. */
export function arrayOf<T>(isItem: (value: unknown) => value is T): Parse<T[]> {
  return (value) => (Array.isArray(value) ? value.filter(isItem) : null);
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
