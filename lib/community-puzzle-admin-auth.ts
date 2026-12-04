import type { SupabaseClient } from "@supabase/supabase-js";
import { isAppAdmin } from "@/lib/admin-access";

/** Comma-separated `auth.users` UUIDs with manual publish rights (in addition to app admins). */
export function parseCommunityPuzzleAdminAllowlist(): Set<string> {
  const raw = process.env.COMMUNITY_PUZZLE_ADMIN_USER_IDS?.trim() ?? "";
  return new Set(raw.split(",").map((s) => s.trim()).filter(Boolean));
}

export async function userMayPublishCommunityPuzzle(
  admin: SupabaseClient,
  userId: string
): Promise<boolean> {
  if (parseCommunityPuzzleAdminAllowlist().has(userId)) return true;
  return isAppAdmin(admin, userId);
}
