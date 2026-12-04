import { beforeEach, describe, expect, it, vi } from "vitest";

type Call = {
  table: string;
  op: "select" | "insert";
  payload?: unknown;
  inFilter?: [string, unknown[]];
  countQuery?: boolean;
};

const h = vi.hoisted(() => ({
  calls: [] as Call[],
  existing: [] as string[],
  localNames: [] as string[],
}));

vi.mock("./supabase", () => {
  const client = {
    auth: {
      getUser: async () => ({ data: { user: { id: "user-1", email: "me@example.com" } }, error: null }),
    },
    from(table: string) {
      const call: Call = { table, op: "select" };
      const builder = {
        select: (_cols?: string, opts?: { count?: string }) => {
          if (opts?.count) call.countQuery = true;
          return builder;
        },
        insert: (payload: unknown) => ((call.op = "insert"), (call.payload = payload), builder),
        eq: () => builder,
        in: (col: string, values: unknown[]) => ((call.inFilter = [col, values]), builder),
        single: () => builder,
        then: (resolve: (r: unknown) => unknown) => {
          h.calls.push(call);
          if (call.table === "profiles" && call.countQuery) return resolve({ count: 0, error: null });
          if (call.table === "profiles" && call.inFilter) {
            return resolve({ data: h.existing.map((username) => ({ username })), error: null });
          }
          if (call.table === "profiles" && call.op === "insert") {
            return resolve({ data: { id: `p-${h.calls.length}`, ...(call.payload as object) }, error: null });
          }
          return resolve({ data: null, error: null });
        },
      };
      return builder;
    },
  };
  return { supabase: client, isSupabaseConfigured: true };
});

vi.mock("./storage", () => ({
  getSavedConfigs: () => h.localNames.map((name) => ({ config: { name, platform: "lichess" } })),
}));

const { migrateLocalToCloud } = await import("./supabase-storage");

beforeEach(() => {
  h.calls = [];
  vi.spyOn(console, "log").mockImplementation(() => {});
});

describe("migrateLocalToCloud", () => {
  it("checks existing names in one query and inserts only missing profiles once", async () => {
    h.existing = ["Alice"];
    h.localNames = ["Alice", "Bob", "Carol", "Bob"];

    const migrated = await migrateLocalToCloud();

    expect(migrated).toBe(2);
    const lookups = h.calls.filter((c) => c.inFilter);
    expect(lookups).toHaveLength(1);
    expect(lookups[0]!.inFilter).toEqual(["username", ["Alice", "Bob", "Carol", "Bob"]]);
    const inserted = h.calls
      .filter((c) => c.op === "insert")
      .map((c) => (c.payload as { username: string }).username);
    expect(inserted).toEqual(["Bob", "Carol"]);
  });

  it("skips the network entirely when there is nothing local", async () => {
    h.existing = [];
    h.localNames = [];
    expect(await migrateLocalToCloud()).toBe(0);
    expect(h.calls).toHaveLength(0);
  });
});
