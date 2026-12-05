"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { KeyRound, Lock, Loader2, AlertCircle, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { supabase } from "@/lib/supabase";
import { useLanguage } from "@/lib/language-context";
import { mapAuthError } from "@/lib/auth-errors";

type LinkState = "checking" | "ready" | "invalid";

const SESSION_WAIT_MS = 4000;

function readUrlError(): string | null {
  if (typeof window === "undefined") return null;
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  const query = new URLSearchParams(window.location.search);
  return hash.get("error_code") ?? query.get("error_code") ?? hash.get("error") ?? query.get("error");
}

export default function ResetPasswordPage() {
  const { t } = useLanguage();
  const r = t.resetPasswordPage;
  const a = t.authModal;
  const router = useRouter();
  const [linkState, setLinkState] = useState<LinkState>("checking");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    const client = supabase;
    if (!client || readUrlError()) {
      setLinkState("invalid");
      return;
    }

    let resolved = false;
    const markReady = () => {
      resolved = true;
      setLinkState("ready");
    };

    const { data: { subscription } } = client.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY" || session) markReady();
    });

    client.auth.getSession().then(({ data }) => {
      if (data?.session) markReady();
    });

    const timeout = setTimeout(() => {
      if (!resolved) setLinkState("invalid");
    }, SESSION_WAIT_MS);

    return () => {
      subscription.unsubscribe();
      clearTimeout(timeout);
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    setError("");
    if (password !== confirm) {
      setError(r.mismatch);
      return;
    }
    setLoading(true);
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      setSuccess(true);
      setTimeout(() => router.push("/"), 1500);
    } catch (err: unknown) {
      setError(mapAuthError(err, a).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="min-h-screen theme-gradient theme-text-primary p-8 flex flex-col items-center">
      <div className="max-w-md w-full space-y-6">
        <div className="text-center space-y-3">
          <div className="flex items-center justify-center gap-3">
            <KeyRound className="h-10 w-10 text-green-400" />
            <h1 className="text-3xl font-bold">{r.title}</h1>
          </div>
          <p className="text-sm text-slate-400">{r.description}</p>
        </div>

        {linkState === "checking" && (
          <div className="flex items-center justify-center gap-2 text-slate-400">
            <Loader2 className="h-4 w-4 animate-spin" /> {r.checking}
          </div>
        )}

        {linkState === "invalid" && (
          <div className="space-y-4">
            <Alert variant="destructive" className="bg-red-900/20 border-red-900">
              <AlertCircle className="h-4 w-4" />
              <AlertDescription>{r.invalidLink}</AlertDescription>
            </Alert>
            <Button asChild variant="outline" className="w-full">
              <Link href="/">{r.backHome}</Link>
            </Button>
          </div>
        )}

        {linkState === "ready" && (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <label className="text-sm font-medium text-slate-300">{r.newPassword}</label>
              <div className="relative">
                <Lock className="absolute left-3 top-3 h-4 w-4 text-slate-500" />
                <Input
                  type="password"
                  autoComplete="new-password"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  minLength={6}
                  className="pl-10 bg-slate-950 border-slate-700 text-slate-100 placeholder:text-slate-500"
                />
              </div>
              <p className="text-xs text-slate-500">{a.passwordHint}</p>
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium text-slate-300">{r.confirmPassword}</label>
              <div className="relative">
                <Lock className="absolute left-3 top-3 h-4 w-4 text-slate-500" />
                <Input
                  type="password"
                  autoComplete="new-password"
                  placeholder="••••••••"
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  required
                  minLength={6}
                  className="pl-10 bg-slate-950 border-slate-700 text-slate-100 placeholder:text-slate-500"
                />
              </div>
            </div>

            {error && (
              <Alert variant="destructive" className="bg-red-900/20 border-red-900" role="alert">
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            {success && (
              <Alert className="bg-green-900/20 border-green-500" role="status">
                <CheckCircle2 className="h-4 w-4" />
                <AlertDescription className="text-green-300">{r.success}</AlertDescription>
              </Alert>
            )}

            <Button
              type="submit"
              disabled={loading || success}
              className="w-full bg-gradient-to-r from-green-600 to-emerald-600 hover:from-green-500 hover:to-emerald-500 text-white font-bold shadow-lg border border-green-700"
            >
              {loading ? (
                <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> {r.submitting}</>
              ) : (
                r.submit
              )}
            </Button>
          </form>
        )}
      </div>
    </main>
  );
}
