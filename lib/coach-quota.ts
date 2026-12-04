import type { SupabaseClient } from "@supabase/supabase-js";

const PG_UNDEFINED_TABLE = "42P01";
const PG_UNDEFINED_FUNCTION = "42883";
const POSTGREST_FUNCTION_NOT_FOUND = "PGRST202";

export type CoachQuotaReservation =
  /** One call reserved; `count` is the usage after the reservation. */
  | { kind: "reserved"; count: number; day: string }
  | { kind: "exceeded"; count: number }
  /** coach_usage table is missing (migration not applied): caller may degrade gracefully. */
  | { kind: "unavailable" };

export function coachQuotaDay(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

function isMissingFunction(code: string | undefined): boolean {
  return code === PG_UNDEFINED_FUNCTION || code === POSTGREST_FUNCTION_NOT_FOUND;
}

export async function readCoachUsage(
  admin: SupabaseClient,
  userId: string,
  day = coachQuotaDay()
): Promise<{ count: number; tableMissing: boolean }> {
  const { data, error } = await admin
    .from("coach_usage")
    .select("count")
    .eq("user_id", userId)
    .eq("day", day)
    .maybeSingle();
  if (error) {
    if (error.code === PG_UNDEFINED_TABLE) return { count: 0, tableMissing: true };
    console.error("coach_usage select error:", error);
    return { count: 0, tableMissing: false };
  }
  const row = data as { count?: unknown } | null;
  return { count: typeof row?.count === "number" ? row.count : 0, tableMissing: false };
}

/** Non-atomic path, only used until the consume_coach_quota migration is applied. */
async function reserveLegacy(
  admin: SupabaseClient,
  userId: string,
  limit: number,
  day: string
): Promise<CoachQuotaReservation> {
  const current = await readCoachUsage(admin, userId, day);
  if (current.tableMissing) return { kind: "unavailable" };
  if (current.count >= limit) return { kind: "exceeded", count: current.count };
  const next = current.count + 1;
  const { error } = await admin
    .from("coach_usage")
    .upsert(
      { user_id: userId, day, count: next, updated_at: new Date().toISOString() },
      { onConflict: "user_id,day" }
    );
  if (error) {
    if (error.code === PG_UNDEFINED_TABLE) return { kind: "unavailable" };
    console.error("coach_usage upsert error:", error);
  }
  return { kind: "reserved", count: next, day };
}

/** Atomically reserves one coach call for today. Call before the OpenAI request. */
export async function reserveCoachQuota(
  admin: SupabaseClient,
  userId: string,
  limit: number
): Promise<CoachQuotaReservation> {
  const day = coachQuotaDay();
  const { data, error } = await admin.rpc("consume_coach_quota", {
    p_user_id: userId,
    p_day: day,
    p_limit: limit,
  });
  if (error) {
    if (isMissingFunction(error.code)) return reserveLegacy(admin, userId, limit, day);
    if (error.code === PG_UNDEFINED_TABLE) return { kind: "unavailable" };
    console.error("consume_coach_quota error:", error);
    throw new Error("COACH_QUOTA_FAILED");
  }
  const count = typeof data === "number" ? data : -1;
  if (count < 0) return { kind: "exceeded", count: limit };
  return { kind: "reserved", count, day };
}

/** Gives a reservation back, e.g. when the OpenAI call failed. Best effort. */
export async function refundCoachQuota(
  admin: SupabaseClient,
  userId: string,
  day: string
): Promise<void> {
  const { error } = await admin.rpc("refund_coach_quota", { p_user_id: userId, p_day: day });
  if (!error) return;
  if (isMissingFunction(error.code)) {
    const current = await readCoachUsage(admin, userId, day);
    if (current.tableMissing || current.count <= 0) return;
    await admin
      .from("coach_usage")
      .update({ count: current.count - 1, updated_at: new Date().toISOString() })
      .eq("user_id", userId)
      .eq("day", day);
    return;
  }
  console.error("refund_coach_quota error:", error);
}
