"use client";

import { useCallback, useSyncExternalStore } from "react";
import {
  getStockfishEnginePreference,
  setStockfishEnginePreference,
  subscribeStockfishEnginePreference,
  STOCKFISH_ENGINE_DEFAULT,
  type StockfishEngineId,
} from "@/lib/stockfish-engine-preference";

export function useStockfishEnginePreference(): [
  StockfishEngineId,
  (value: StockfishEngineId) => void,
] {
  const preference = useSyncExternalStore(
    subscribeStockfishEnginePreference,
    getStockfishEnginePreference,
    () => STOCKFISH_ENGINE_DEFAULT
  );

  const setPreference = useCallback((value: StockfishEngineId) => {
    setStockfishEnginePreference(value);
  }, []);

  return [preference, setPreference];
}
