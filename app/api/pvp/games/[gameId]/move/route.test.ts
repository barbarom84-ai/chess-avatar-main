import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

type Call = {
  table: string;
  op: "select" | "insert" | "update" | "delete";
  payload?: unknown;
  filters: Array<[string, unknown]>;
};
type Result = { data: unknown; error: { code?: string; message?: string } | null };

const h = vi.hoisted(() => ({
  userId: "black-user",
  calls: [] as Call[],
  respond: (_call: Call): Result => ({ data: null, error: null }),
}));

function fakeSupabase() {
  return {
    from(table: string) {
      const call: Call = { table, op: "select", filters: [] };
      const builder = {
        select: () => builder,
        insert: (payload: unknown) => ((call.op = "insert"), (call.payload = payload), builder),
        update: (payload: unknown) => ((call.op = "update"), (call.payload = payload), builder),
        delete: () => ((call.op = "delete"), builder),
        eq: (col: string, value: unknown) => (call.filters.push([col, value]), builder),
        order: () => builder,
        maybeSingle: () => builder,
        single: () => builder,
        then: (resolve: (r: Result) => unknown, reject: (e: unknown) => unknown) => {
          h.calls.push(call);
          return Promise.resolve(h.respond(call)).then(resolve, reject);
        },
      };
      return builder;
    },
  };
}

vi.mock("@/lib/supabase-auth-request", () => ({
  getAuthedUserFromRequest: async () => ({ id: h.userId }),
}));
vi.mock("@/lib/supabase-service", () => ({ createServiceSupabase: () => fakeSupabase() }));
vi.mock("@/lib/pvp-api-rate-limit", () => ({ pvpRateLimitOrResponse: async () => null }));
vi.mock("@/lib/pvp-correspondence-notify", () => ({ notifyCorrespondenceYourTurn: vi.fn() }));

const { POST } = await import("./route");

const GAME_ID = "game-1";
const baseGame = {
  id: GAME_ID,
  status: "playing",
  white_user_id: "white-user",
  black_user_id: "black-user",
  clock_mode: "unlimited",
  result: null,
  result_reason: null,
};

function movesFrom(ucis: string[]) {
  return ucis.map((uci, i) => ({
    ply: i + 1,
    uci,
    played_by: i % 2 === 0 ? "white-user" : "black-user",
  }));
}

function scenario(opts: {
  ucis: string[];
  insertError?: { code: string; message?: string };
  gameStillPlaying?: boolean;
}) {
  h.respond = (call) => {
    if (call.table === "pvp_games" && call.op === "select") return { data: baseGame, error: null };
    if (call.table === "pvp_moves" && call.op === "select") {
      return { data: movesFrom(opts.ucis), error: null };
    }
    if (call.table === "pvp_moves" && call.op === "insert") {
      if (opts.insertError) return { data: null, error: opts.insertError };
      return { data: { id: 99, ...(call.payload as object) }, error: null };
    }
    if (call.table === "pvp_games" && call.op === "update") {
      return { data: opts.gameStillPlaying === false ? [] : [{ id: GAME_ID }], error: null };
    }
    return { data: null, error: null };
  };
}

function post(body: unknown) {
  const req = new NextRequest(`http://localhost/api/pvp/games/${GAME_ID}/move`, {
    method: "POST",
    body: JSON.stringify(body),
  });
  return POST(req, { params: Promise.resolve({ gameId: GAME_ID }) });
}

const KNIGHT_SHUFFLE = ["g1f3", "g8f6", "f3g1", "f6g8", "g1f3", "g8f6", "f3g1"];

beforeEach(() => {
  h.calls = [];
  h.userId = "black-user";
});

describe("POST /api/pvp/games/[gameId]/move", () => {
  it("detects threefold repetition using the full move history", async () => {
    scenario({ ucis: KNIGHT_SHUFFLE });
    const res = await post({ uci: "f6g8" });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.gameOver).toBe(true);
    expect(json.resultReason).toBe("threefold_repetition");
  });

  it("inserts the move before updating the game, guarded on status=playing", async () => {
    scenario({ ucis: ["e2e4"] });
    const res = await post({ uci: "e7e5" });
    expect(res.status).toBe(200);

    const writes = h.calls.filter((c) => c.op !== "select");
    expect(writes.map((c) => `${c.table}:${c.op}`)).toEqual([
      "pvp_moves:insert",
      "pvp_games:update",
    ]);
    expect(writes[1]!.filters).toContainEqual(["status", "playing"]);
  });

  it("rolls the move back when the game ended concurrently", async () => {
    scenario({ ucis: ["e2e4"], gameStillPlaying: false });
    const res = await post({ uci: "e7e5" });
    expect(res.status).toBe(409);
    const del = h.calls.find((c) => c.table === "pvp_moves" && c.op === "delete");
    expect(del?.filters).toContainEqual(["id", 99]);
  });

  it("returns 409 without touching the game on a duplicate ply", async () => {
    scenario({ ucis: ["e2e4"], insertError: { code: "23505", message: "dup" } });
    const res = await post({ uci: "e7e5" });
    expect(res.status).toBe(409);
    expect(h.calls.some((c) => c.table === "pvp_games" && c.op === "update")).toBe(false);
  });

  it("does not leak database error messages", async () => {
    scenario({ ucis: ["e2e4"], insertError: { code: "XX000", message: "relation secret_table" } });
    const res = await post({ uci: "e7e5" });
    expect(res.status).toBe(500);
    expect(JSON.stringify(await res.json())).not.toContain("secret_table");
  });

  it("rejects malformed bodies and illegal moves", async () => {
    scenario({ ucis: [] });
    h.userId = "white-user";
    expect((await post({ uci: 42 })).status).toBe(400);
    expect((await post({ uci: "e2e5" })).status).toBe(400);
  });
});
