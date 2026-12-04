import { beforeEach, describe, expect, it, vi } from "vitest";
import { arrayOf, isRecord, readJson, storageItem, writeJson } from "./typed-storage";
import { enqueuePendingPvpMove, getPendingPvpMoves } from "./pvp-offline-moves";

const store = new Map<string, string>();

beforeEach(() => {
  store.clear();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
  });
});

const isNumber = (v: unknown): v is number => typeof v === "number";

describe("typed-storage", () => {
  it("falls back on missing, corrupted or wrongly shaped values", () => {
    expect(readJson("k", arrayOf(isNumber), [])).toEqual([]);
    store.set("k", "{not json");
    expect(readJson("k", arrayOf(isNumber), [7])).toEqual([7]);
    store.set("k", JSON.stringify({ a: 1 }));
    expect(readJson("k", arrayOf(isNumber), [])).toEqual([]);
  });

  it("drops invalid array entries but keeps the valid ones", () => {
    store.set("k", JSON.stringify([1, "two", 3, null]));
    expect(readJson("k", arrayOf(isNumber), [])).toEqual([1, 3]);
  });

  it("reports failed writes instead of throwing", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => null,
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
      removeItem: () => {},
    });
    expect(writeJson("k", [1])).toBe(false);
  });

  it("is a no-op without localStorage (SSR)", () => {
    vi.stubGlobal("localStorage", undefined);
    const item = storageItem("k", (v) => (isRecord(v) ? v : null), () => ({ empty: true }));
    expect(item.get()).toEqual({ empty: true });
    expect(() => item.set({ a: 1 })).not.toThrow();
  });
});

describe("pvp offline moves on corrupted storage", () => {
  it("ignores malformed queued entries", () => {
    store.set(
      "ca_pvp_pending_moves",
      JSON.stringify([{ gameId: "g", uci: "e2e4", clientTimestamp: 1 }, { gameId: "g" }, "junk"])
    );
    expect(getPendingPvpMoves("g")).toHaveLength(1);
    enqueuePendingPvpMove("g", "g1f3");
    expect(getPendingPvpMoves("g").map((m) => m.uci)).toEqual(["e2e4", "g1f3"]);
  });
});
