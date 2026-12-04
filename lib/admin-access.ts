import type { SupabaseClient } from "@supabase/supabase-js";
import { isActiveSuperPlan } from "@/lib/subscription-access";

/** Postgres "undefined_table" and PostgREST "table not in schema cache". */
const MISSING_TABLE_CODES = new Set(["42P01", "PGRST205"]);

/**
 * Admin check: a row in `app_admins`, independent of the subscription plan. Works with a
 * service-role client or a user-scoped/browser client (RLS lets users read their own row).
 * Until the app_admins migration is applied, falls back to the legacy "active super plan" rule.
 */
export async function isAppAdmin(sb: SupabaseClient, userId: string): Promise<boolean> {
  const { data, error } = await sb
    .from("app_admins")
    .select("user_id")
    .eq("user_id", userId)
    .maybeSingle();

  if (!error) return data != null;
  if (!MISSING_TABLE_CODES.has(error.code ?? "")) return false;

  const { data: sub, error: subErr } = await sb
    .from("subscriptions")
    .select("plan, status")
    .eq("user_id", userId)
    .maybeSingle();
  if (subErr || !sub) return false;
  return isActiveSuperPlan(sub.plan, sub.status);
}
