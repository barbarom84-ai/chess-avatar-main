import { NextRequest, NextResponse } from "next/server";
import OpenAI from "openai";
import { z } from "zod";
import { createAnonSupabase, createServiceSupabase } from "@/lib/supabase-service";
import { rateLimit } from "@/lib/rate-limit";
import { hasActivePremiumAccess } from "@/lib/subscription-access";
import { buildSystemPrompt } from "@/lib/avatar-chat-prompt";
import { localizeFrenchCoachText } from "@/lib/localized-san";
import {
  hydrateReviewChatContext,
  expandReviewCoachUserMessage,
  type ReviewChatContext,
} from "@/lib/review-coach-context";
import { PARITY } from "@/lib/parity-contract";
import { parseJsonBody } from "@/lib/api-validation";
import { refundCoachQuota, reserveCoachQuota } from "@/lib/coach-quota";

import type { CoachChatResponse } from "@/lib/api-contract";
export const runtime = "nodejs";

const MODEL = "gpt-4o-mini";
const FREE_DAILY_QUOTA = PARITY.coach.freeDailyQuota;
const MAX_BODY_BYTES = 48_000;

const shortText = (max: number) => z.string().max(max);

const chatBodySchema = z.object({
  message: z.string().trim().min(1).max(2_000),
  lang: z.enum(["fr", "en"]),
  stats: z.object({
    username: z.string().trim().min(1).max(64),
    style: shortText(64),
    winRate: z.number().finite(),
    topOpenings: z
      .array(z.object({ name: shortText(120), count: z.number().finite() }))
      .max(10)
      .optional(),
  }),
  config: z.object({
    playStyle: shortText(64),
    elo: z.number().finite(),
    favoriteOpening: shortText(120),
  }),
  role: z.enum(["house", "persona"]).optional(),
  review: z.custom<ReviewChatContext>((v) => v == null || typeof v === "object").optional(),
  history: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: shortText(2_000) }))
    .max(20)
    .optional(),
});

export async function POST(req: NextRequest) {
  const limited = await rateLimit(req, { windowMs: 60_000, max: 30 });
  if (!limited.ok) {
    return NextResponse.json({ error: "RATE_LIMITED" }, { status: 429 });
  }

  const authHeader = req.headers.get("authorization");
  const token = authHeader?.startsWith("Bearer ") ? authHeader.slice(7).trim() : null;
  if (!token) {
    return NextResponse.json({ error: "NOT_AUTHENTICATED" }, { status: 401 });
  }

  const openaiKey = process.env.OPENAI_API_KEY ?? "";
  if (!openaiKey) {
    return NextResponse.json({ error: "OPENAI_KEY_MISSING" }, { status: 503 });
  }

  const parsed = await parseJsonBody(req, chatBodySchema, { maxBytes: MAX_BODY_BYTES });
  if (!parsed.ok) {
    return NextResponse.json({ error: "INVALID_BODY" }, { status: parsed.status });
  }
  const body = parsed.data;

  const supabase = createAnonSupabase(token);
  if (!supabase) {
    return NextResponse.json({ error: "SUPABASE_NOT_CONFIGURED" }, { status: 500 });
  }
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "NOT_AUTHENTICATED" }, { status: 401 });
  }

  const { data: sub } = await supabase
    .from("subscriptions")
    .select("plan, status")
    .eq("user_id", user.id)
    .maybeSingle();

  const isPremium = hasActivePremiumAccess(sub?.plan, sub?.status);

  const admin = isPremium ? null : createServiceSupabase();
  let reservedDay: string | null = null;
  let remaining: number | null = null;
  if (!isPremium) {
    // Without the service role the free quota cannot be enforced: refuse rather than run unmetered.
    if (!admin) {
      return NextResponse.json({ error: "SUPABASE_NOT_CONFIGURED" }, { status: 503 });
    }
    let reservation;
    try {
      reservation = await reserveCoachQuota(admin, user.id, FREE_DAILY_QUOTA);
    } catch {
      return NextResponse.json({ error: "QUOTA_UNAVAILABLE" }, { status: 503 });
    }
    if (reservation.kind === "exceeded") {
      return NextResponse.json({ error: "QUOTA_EXCEEDED" }, { status: 429 });
    }
    if (reservation.kind === "unavailable") {
      return NextResponse.json({ error: "QUOTA_UNAVAILABLE" }, { status: 503 });
    }
    reservedDay = reservation.day;
    remaining = Math.max(0, FREE_DAILY_QUOTA - reservation.count);
  }

  const openai = new OpenAI({ apiKey: openaiKey });
  const review = hydrateReviewChatContext(body.review);
  const promptBody = { ...body, review };
  const system = buildSystemPrompt(promptBody);
  const isReview = Boolean(
    review?.fen ||
      review?.fenBefore ||
      review?.lastMove ||
      review?.playerColor
  );
  const trimmed = body.message;
  const userContent = isReview
    ? expandReviewCoachUserMessage(trimmed, review, body.lang)
    : trimmed;
  const prior = (body.history ?? []).slice(-6);
  const history =
    prior.length &&
    prior[prior.length - 1]?.role === "user" &&
    prior[prior.length - 1]?.content === trimmed
      ? prior.slice(0, -1)
      : prior;
  const messages: OpenAI.Chat.ChatCompletionMessageParam[] = [
    { role: "system", content: system },
    ...history.map((h) => ({
      role: h.role,
      content: h.content,
    })),
    { role: "user", content: userContent },
  ];

  try {
    const completion = await openai.chat.completions.create({
      model: MODEL,
      messages,
      max_tokens: isReview ? 220 : 180,
      temperature: isReview ? 0.25 : 0.85,
    });

    const raw = completion.choices[0]?.message?.content?.trim() ?? "";
    const reply =
      body.lang === "fr"
        ? localizeFrenchCoachText(raw, [
            review?.lastMove ?? "",
            review?.bestMove ?? "",
            ...(review?.legalMovesNow ?? []),
          ])
        : raw;

    return NextResponse.json({
      reply,
      remaining,
      limit: isPremium ? null : FREE_DAILY_QUOTA,
    } satisfies CoachChatResponse);
  } catch {
    if (admin && reservedDay) await refundCoachQuota(admin, user.id, reservedDay);
    return NextResponse.json({ error: "OPENAI_ERROR" }, { status: 502 });
  }
}
