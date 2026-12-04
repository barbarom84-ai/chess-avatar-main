import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isAppAdmin } from "./admin-access";

type Row = { data: unknown; error: { code?: string } | null };

function client(tables: Record<string, Row>): SupabaseClient {
  return {
    from(table: string) {
      const result = tables[table] ?? { data: null, error: null };
      const builder = {
        select: () => builder,
        eq: () => builder,
        maybeSingle: () => Promise.resolve(result),
      };
      return builder;
    },
  } as unknown as SupabaseClient;
}

describe("isAppAdmin", () => {
  it("grants access from app_admins regardless of the subscription plan", async () => {
    const sb = client({
      app_admins: { data: { user_id: "u" }, error: null },
      subscriptions: { data: { plan: "free", status: "active" }, error: null },
    });
    expect(await isAppAdmin(sb, "u")).toBe(true);
  });

  it("does not treat an active super plan as admin once app_admins exists", async () => {
    const sb = client({
      app_admins: { data: null, error: null },
      subscriptions: { data: { plan: "super", status: "active" }, error: null },
    });
    expect(await isAppAdmin(sb, "u")).toBe(false);
  });

  it("falls back to the super plan while the app_admins migration is not applied", async () => {
    const sb = client({
      app_admins: { data: null, error: { code: "PGRST205" } },
      subscriptions: { data: { plan: "super", status: "active" }, error: null },
    });
    expect(await isAppAdmin(sb, "u")).toBe(true);
  });

  it("denies on other errors", async () => {
    const sb = client({
      app_admins: { data: null, error: { code: "42501" } },
      subscriptions: { data: { plan: "super", status: "active" }, error: null },
    });
    expect(await isAppAdmin(sb, "u")).toBe(false);
  });
});
