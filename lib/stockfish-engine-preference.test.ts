import { describe, expect, it } from "vitest";
import {
  isStockfishEngineId,
  stockfishWorkerUrl,
  STOCKFISH_ENGINE_DEFAULT,
} from "./stockfish-engine-preference";

describe("stockfish-engine-preference", () => {
  it("defaults to Stockfish 19", () => {
    expect(STOCKFISH_ENGINE_DEFAULT).toBe("sf19");
  });

  it("maps engine ids to worker URLs", () => {
    expect(stockfishWorkerUrl("sf19")).toBe("/stockfish-19-lite-single.js");
    expect(stockfishWorkerUrl("legacy")).toBe("/stockfish.js");
  });

  it("validates engine ids", () => {
    expect(isStockfishEngineId("sf19")).toBe(true);
    expect(isStockfishEngineId("legacy")).toBe(true);
    expect(isStockfishEngineId("sf18")).toBe(false);
  });
});
