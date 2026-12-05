import type { TranslationKey } from "@/lib/i18n";

export type AuthErrorAction = "signin" | "resend" | "reset";

export interface AuthFeedback {
  message: string;
  actions?: AuthErrorAction[];
}

type AuthStrings = TranslationKey["authModal"];

interface AuthErrorLike {
  name?: string;
  message?: string;
  code?: string;
  status?: number;
  reasons?: string[];
}

function asAuthError(err: unknown): AuthErrorLike {
  if (err && typeof err === "object") return err as AuthErrorLike;
  if (typeof err === "string") return { message: err };
  return {};
}

/** Extracts the wait time from messages like "you can only request this after 42 seconds". */
function extractWaitSeconds(message: string): number | null {
  const match = message.match(/after (\d+) seconds?/i);
  return match ? Number(match[1]) : null;
}

function codeFromMessage(message: string): string | undefined {
  const m = message.toLowerCase();
  if (m.includes("invalid login credentials")) return "invalid_credentials";
  if (m.includes("email not confirmed")) return "email_not_confirmed";
  if (m.includes("already registered") || m.includes("already exists")) return "user_already_exists";
  if (m.includes("password should be") || m.includes("weak password")) return "weak_password";
  if (m.includes("rate limit") || m.includes("for security purposes")) return "over_email_send_rate_limit";
  if (m.includes("signups not allowed") || m.includes("signup is disabled")) return "signup_disabled";
  if (m.includes("different from the old password")) return "same_password";
  if (m.includes("expired") || (m.includes("invalid") && m.includes("link"))) return "otp_expired";
  if (m.includes("unable to validate email") || m.includes("invalid format")) return "email_address_invalid";
  if (m.includes("failed to fetch") || m.includes("network") || m.includes("load failed")) return "network";
  return undefined;
}

export function mapAuthError(err: unknown, a: AuthStrings): AuthFeedback {
  const e = asAuthError(err);
  const message = e.message ?? "";
  const isNetwork =
    e.name === "AuthRetryableFetchError" ||
    (e.name === "TypeError" && /fetch/i.test(message));
  const code = isNetwork ? "network" : e.code ?? codeFromMessage(message);

  switch (code) {
    case "invalid_credentials":
      return { message: a.errInvalidCredentials, actions: ["reset"] };
    case "email_not_confirmed":
      return { message: a.errEmailNotConfirmed, actions: ["resend"] };
    case "user_already_exists":
    case "email_exists":
      return { message: a.accountExists, actions: ["signin", "reset"] };
    case "weak_password": {
      const reasons = e.reasons ?? [];
      if (reasons.includes("pwned")) return { message: a.errPasswordPwned };
      if (reasons.includes("characters")) return { message: a.errPasswordCharacters };
      return { message: a.errWeakPassword };
    }
    case "email_address_invalid":
    case "validation_failed":
      return { message: a.errInvalidEmail };
    case "email_address_not_authorized":
      return { message: a.errEmailNotAuthorized };
    case "over_email_send_rate_limit":
    case "over_request_rate_limit": {
      const seconds = extractWaitSeconds(message);
      return {
        message: seconds
          ? a.errRateLimitSeconds.replace("{seconds}", String(seconds))
          : a.errRateLimit,
      };
    }
    case "signup_disabled":
    case "email_provider_disabled":
      return { message: a.errSignupDisabled };
    case "same_password":
      return { message: a.errSamePassword };
    case "otp_expired":
    case "session_expired":
    case "session_not_found":
    case "flow_state_expired":
    case "flow_state_not_found":
    case "bad_jwt":
      return { message: a.errLinkExpired };
    case "user_banned":
      return { message: a.errUserBanned };
    case "network":
      return { message: a.networkError };
    default:
      console.error("[auth] unhandled error", err);
      return { message: a.unknownError };
  }
}
