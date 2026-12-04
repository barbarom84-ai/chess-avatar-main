import { NextRequest, NextResponse } from "next/server";
import { rateLimit } from "@/lib/rate-limit";
import { getAuthedUserFromRequest } from "@/lib/supabase-auth-request";
import { createServiceSupabase } from "@/lib/supabase-service";
import { z } from "zod";
import { parseJsonBody } from "@/lib/api-validation";
import {
  applyAccountProfilePatch,
  buildOwnAccountProfile,
  normalizeProfilePatch,
  ownAccountAvatarPath,
  pruneAccountAvatars,
} from "@/lib/account-server";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";

function jsonError(message: string, status: number) {
  return NextResponse.json({ error: message }, { status });
}

export async function GET(request: NextRequest) {
  const limited = await rateLimit(request, { windowMs: 60_000, max: 90 });
  if (!limited.ok) {
    return NextResponse.json(
      { error: "Too many requests" },
      { status: 429, headers: { "Retry-After": String(limited.retryAfterSec) } }
    );
  }

  const user = await getAuthedUserFromRequest(request, supabaseUrl, supabaseAnonKey);
  if (!user) return jsonError("Unauthorized", 401);

  const sb = createServiceSupabase();
  if (!sb) return jsonError("Server misconfigured", 503);

  try {
    const profile = await buildOwnAccountProfile(sb, sb, user);
    return NextResponse.json({ profile });
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Profile load failed", 500);
  }
}

export async function PATCH(request: NextRequest) {
  const limited = await rateLimit(request, { windowMs: 60_000, max: 40 });
  if (!limited.ok) {
    return NextResponse.json(
      { error: "Too many requests" },
      { status: 429, headers: { "Retry-After": String(limited.retryAfterSec) } }
    );
  }

  const user = await getAuthedUserFromRequest(request, supabaseUrl, supabaseAnonKey);
  if (!user) return jsonError("Unauthorized", 401);

  const sb = createServiceSupabase();
  if (!sb) return jsonError("Server misconfigured", 503);

  const parsed = await parseJsonBody(request, z.record(z.unknown()), { maxBytes: 16_000 });
  if (!parsed.ok) return jsonError("Invalid JSON", parsed.status);

  const patch = normalizeProfilePatch(parsed.data);
  if (patch.avatarUrl && !ownAccountAvatarPath(patch.avatarUrl, user.id, supabaseUrl)) {
    return jsonError("Invalid avatar URL", 400);
  }

  try {
    await applyAccountProfilePatch(sb, user, patch);
    if (patch.avatarUrl !== undefined) {
      await pruneAccountAvatars(sb, user.id, patch.avatarUrl, supabaseUrl).catch(() => undefined);
    }
    const profile = await buildOwnAccountProfile(sb, sb, user);
    return NextResponse.json({ profile });
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Profile update failed", 500);
  }
}
