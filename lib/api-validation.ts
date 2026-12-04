import type { NextRequest } from "next/server";
import type { z } from "zod";

export type ParsedBody<T> =
  | { ok: true; data: T }
  | { ok: false; error: "BODY_TOO_LARGE" | "INVALID_BODY"; status: 400 | 413 };

/** Reads a JSON body with a size cap and validates it against a zod schema. */
export async function parseJsonBody<S extends z.ZodTypeAny>(
  req: NextRequest,
  schema: S,
  options: { maxBytes?: number } = {}
): Promise<ParsedBody<z.infer<S>>> {
  const maxBytes = options.maxBytes ?? 64_000;
  const declared = Number(req.headers.get("content-length") ?? 0);
  if (declared > maxBytes) return { ok: false, error: "BODY_TOO_LARGE", status: 413 };

  let raw: string;
  try {
    raw = await req.text();
  } catch {
    return { ok: false, error: "INVALID_BODY", status: 400 };
  }
  if (raw.length > maxBytes) return { ok: false, error: "BODY_TOO_LARGE", status: 413 };

  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return { ok: false, error: "INVALID_BODY", status: 400 };
  }

  const parsed = schema.safeParse(json);
  if (!parsed.success) return { ok: false, error: "INVALID_BODY", status: 400 };
  return { ok: true, data: parsed.data };
}
