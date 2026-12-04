import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { escapeHtml } from "@/lib/html-escape";
import { rateLimit } from "@/lib/rate-limit";
import { parseJsonBody } from "@/lib/api-validation";

const CONTACT_LIMITS = { name: 120, email: 254, message: 5_000 } as const;

const contactSchema = z.object({
  name: z.string().trim().min(1).max(CONTACT_LIMITS.name),
  email: z.string().trim().email().max(CONTACT_LIMITS.email),
  message: z.string().trim().min(1).max(CONTACT_LIMITS.message),
  /** Honeypot: hidden in the form, only bots fill it. */
  website: z.string().max(500).optional(),
});

export async function POST(req: NextRequest) {
  const limited = await rateLimit(req, { windowMs: 10 * 60_000, max: 3 });
  if (!limited.ok) {
    return NextResponse.json(
      { error: "RATE_LIMITED" },
      { status: 429, headers: { "Retry-After": String(limited.retryAfterSec) } }
    );
  }

  const parsed = await parseJsonBody(req, contactSchema, { maxBytes: 12_000 });
  if (!parsed.ok) {
    return NextResponse.json({ error: "INVALID_FIELDS" }, { status: parsed.status });
  }
  const { name, email, message, website } = parsed.data;

  if (website) {
    return NextResponse.json({ success: true });
  }

  const resendKey = process.env.RESEND_API_KEY;
  if (!resendKey) {
    console.error("RESEND_API_KEY not configured");
    return NextResponse.json({ error: "MAIL_NOT_CONFIGURED" }, { status: 500 });
  }

  const safeName = escapeHtml(name);
  const safeEmail = escapeHtml(email);
  const safeMessage = escapeHtml(message);
  const subjectName = name.replace(/[\r\n]+/g, " ").slice(0, 120);

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${resendKey}`,
      },
      body: JSON.stringify({
        from: "Chess Avatar <noreply@contact.chessavatar.net>",
        to: ["chessavatarpro@gmail.com"],
        reply_to: email,
        subject: `[Chess Avatar] Message from ${subjectName}`,
        html: `
          <div style="font-family: sans-serif; max-width: 600px;">
            <h2 style="color: #00FFFF;">New contact message</h2>
            <p><strong>Name:</strong> ${safeName}</p>
            <p><strong>Email:</strong> ${safeEmail}</p>
            <hr style="border-color: #334155;" />
            <p style="white-space: pre-wrap;">${safeMessage}</p>
          </div>
        `,
      }),
      signal: AbortSignal.timeout(10_000),
    });

    if (!res.ok) {
      const data = await res.json().catch(() => null);
      console.error("Resend error:", res.status, data);
      return NextResponse.json({ error: "SEND_FAILED" }, { status: 502 });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Contact API error:", error);
    return NextResponse.json({ error: "SERVER_ERROR" }, { status: 500 });
  }
}
