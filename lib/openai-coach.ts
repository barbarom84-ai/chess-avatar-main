import OpenAI from "openai";
import type { ReasoningEffort } from "openai/resources/shared";

/**
 * Default model for the AI coach. Override with OPENAI_COACH_MODEL so the next
 * OpenAI deprecation is an env change, not a code change.
 * See https://developers.openai.com/api/docs/deprecations
 */
export const DEFAULT_COACH_MODEL = "gpt-6.1-terra";

const REASONING_EFFORTS = ["none", "minimal", "low", "medium", "high", "xhigh", "max"] as const;
type CoachReasoningEffort = (typeof REASONING_EFFORTS)[number];

const DEFAULT_REASONING_EFFORT: CoachReasoningEffort = "low";

/**
 * Reasoning tokens are billed against `max_output_tokens`: without headroom a
 * short visible cap (e.g. 220) is consumed by reasoning and the answer comes back empty.
 */
const REASONING_HEADROOM: Record<CoachReasoningEffort, number> = {
  none: 0,
  minimal: 512,
  low: 2_048,
  medium: 8_192,
  high: 16_384,
  xhigh: 32_768,
  max: 32_768,
};

export function getCoachModel(): string {
  return process.env.OPENAI_COACH_MODEL?.trim() || DEFAULT_COACH_MODEL;
}

export function getCoachReasoningEffort(): CoachReasoningEffort {
  const raw = process.env.OPENAI_COACH_REASONING_EFFORT?.trim().toLowerCase();
  if (!raw) return DEFAULT_REASONING_EFFORT;
  if ((REASONING_EFFORTS as readonly string[]).includes(raw)) return raw as CoachReasoningEffort;
  console.warn(`Invalid OPENAI_COACH_REASONING_EFFORT "${raw}", using "${DEFAULT_REASONING_EFFORT}".`);
  return DEFAULT_REASONING_EFFORT;
}

/** Pre-reasoning chat models (gpt-3.5 / gpt-4.x / gpt-4o) reject the `reasoning` parameter. */
export function isReasoningModel(model: string): boolean {
  return !/^gpt-(3|4)/i.test(model);
}

export interface CoachMessage {
  role: "user" | "assistant";
  content: string;
}

export interface CoachCompletionRequest {
  apiKey: string;
  system: string;
  messages: CoachMessage[];
  /** Budget for the visible answer; reasoning headroom is added on top. */
  maxOutputTokens: number;
  /** Only applied to non-reasoning models or with reasoning effort "none". */
  temperature?: number;
}

export interface CoachCompletionResult {
  text: string;
  model: string;
  promptTokens: number;
  completionTokens: number;
}

export class CoachCompletionError extends Error {
  constructor(readonly detail: string) {
    super(detail);
    this.name = "CoachCompletionError";
  }
}

/** The coach UI renders plain text; reasoning models tend to add **bold** around moves. */
function stripMarkdownEmphasis(text: string): string {
  return text.replace(/\*\*(.+?)\*\*/g, "$1").replace(/__(.+?)__/g, "$1");
}

export async function createCoachCompletion(
  req: CoachCompletionRequest,
): Promise<CoachCompletionResult> {
  const model = getCoachModel();
  const reasoning = isReasoningModel(model);
  const effort = getCoachReasoningEffort();
  const samplingAllowed = !reasoning || effort === "none";

  const openai = new OpenAI({ apiKey: req.apiKey });
  const response = await openai.responses.create({
    model,
    instructions: req.system,
    input: req.messages.map((m) => ({ role: m.role, content: m.content })),
    max_output_tokens: req.maxOutputTokens + (reasoning ? REASONING_HEADROOM[effort] : 0),
    store: false,
    ...(reasoning
      ? {
          // "max" is newer than the SDK's ReasoningEffort union.
          reasoning: { effort: effort as ReasoningEffort },
          text: { verbosity: "low" as const },
        }
      : {}),
    ...(samplingAllowed && req.temperature !== undefined ? { temperature: req.temperature } : {}),
  });

  if (!response) throw new CoachCompletionError("EMPTY_RESPONSE");
  if (response.error) {
    throw new CoachCompletionError(`${response.error.code}: ${response.error.message}`.slice(0, 200));
  }

  const text =
    typeof response.output_text === "string" ? stripMarkdownEmphasis(response.output_text).trim() : "";
  if (!text) {
    const reason = response.incomplete_details?.reason;
    throw new CoachCompletionError(reason ? `INCOMPLETE_${reason.toUpperCase()}` : "EMPTY_COMPLETION");
  }
  if (response.status === "incomplete") {
    console.warn(`Coach completion truncated (${response.incomplete_details?.reason ?? "unknown"}).`);
  }

  return {
    text,
    model,
    promptTokens: response.usage?.input_tokens ?? 0,
    completionTokens: response.usage?.output_tokens ?? 0,
  };
}
