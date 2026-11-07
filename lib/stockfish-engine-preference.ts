/** Which Stockfish WASM build the browser worker loads. */
export type StockfishEngineId = "legacy" | "sf19";

export const STOCKFISH_ENGINE_STORAGE_KEY = "chess-avatar.stockfishEngine";
export const STOCKFISH_ENGINE_DEFAULT: StockfishEngineId = "sf19";

const CHANGE_EVENT = "chess-avatar-stockfish-engine-change";

export const STOCKFISH_ENGINE_OPTIONS: readonly {
  id: StockfishEngineId;
  /** Worker script under /public */
  workerUrl: string;
}[] = [
  { id: "sf19", workerUrl: "/stockfish-19-lite-single.js" },
  /** niklasf multi-variant build currently shipped as /stockfish.js */
  { id: "legacy", workerUrl: "/stockfish.js" },
] as const;

export function isStockfishEngineId(value: unknown): value is StockfishEngineId {
  return value === "legacy" || value === "sf19";
}

export function stockfishWorkerUrl(id: StockfishEngineId): string {
  const found = STOCKFISH_ENGINE_OPTIONS.find((o) => o.id === id);
  return found?.workerUrl ?? STOCKFISH_ENGINE_OPTIONS[0].workerUrl;
}

export function getStockfishEnginePreference(): StockfishEngineId {
  if (typeof window === "undefined") return STOCKFISH_ENGINE_DEFAULT;
  const stored = localStorage.getItem(STOCKFISH_ENGINE_STORAGE_KEY);
  if (isStockfishEngineId(stored)) return stored;
  return STOCKFISH_ENGINE_DEFAULT;
}

export function setStockfishEnginePreference(value: StockfishEngineId): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(STOCKFISH_ENGINE_STORAGE_KEY, value);
  window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: value }));
}

export function subscribeStockfishEnginePreference(
  onChange: (id: StockfishEngineId) => void
): () => void {
  if (typeof window === "undefined") return () => undefined;
  const handler = () => onChange(getStockfishEnginePreference());
  const custom = (e: Event) => {
    const detail = (e as CustomEvent).detail;
    onChange(isStockfishEngineId(detail) ? detail : getStockfishEnginePreference());
  };
  window.addEventListener(CHANGE_EVENT, custom);
  window.addEventListener("storage", handler);
  return () => {
    window.removeEventListener(CHANGE_EVENT, custom);
    window.removeEventListener("storage", handler);
  };
}
