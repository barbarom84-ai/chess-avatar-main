import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchJsonSafe, isChessComApiUrl } from "./external-fetch";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("fetchJsonSafe", () => {
  it("returns parsed JSON objects", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ a: 1 }), { status: 200 })));
    await expect(fetchJsonSafe<{ a: number }>("https://lichess.org/x")).resolves.toEqual({ a: 1 });
  });

  it("returns null on non-2xx, invalid JSON, scalar JSON and network errors", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 503 })));
    await expect(fetchJsonSafe("https://lichess.org/x")).resolves.toBeNull();

    vi.stubGlobal("fetch", vi.fn(async () => new Response("not json", { status: 200 })));
    await expect(fetchJsonSafe("https://lichess.org/x")).resolves.toBeNull();

    vi.stubGlobal("fetch", vi.fn(async () => new Response("null", { status: 200 })));
    await expect(fetchJsonSafe("https://lichess.org/x")).resolves.toBeNull();

    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("network"); }));
    await expect(fetchJsonSafe("https://lichess.org/x")).resolves.toBeNull();
  });

  it("passes an abort signal to fetch", async () => {
    const spy = vi.fn(async (_url: unknown, init?: RequestInit) => {
      expect(init?.signal).toBeInstanceOf(AbortSignal);
      return new Response("[]", { status: 200 });
    });
    vi.stubGlobal("fetch", spy);
    await fetchJsonSafe("https://api.chess.com/pub/x");
    expect(spy).toHaveBeenCalledOnce();
  });
});

describe("isChessComApiUrl", () => {
  it("only accepts https api.chess.com URLs", () => {
    expect(isChessComApiUrl("https://api.chess.com/pub/player/x/games/2024/01")).toBe(true);
    expect(isChessComApiUrl("http://api.chess.com/pub/player/x")).toBe(false);
    expect(isChessComApiUrl("https://169.254.169.254/latest/meta-data")).toBe(false);
    expect(isChessComApiUrl("https://api.chess.com.evil.test/x")).toBe(false);
    expect(isChessComApiUrl(42)).toBe(false);
  });
});
