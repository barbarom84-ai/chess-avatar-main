"use client";

import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { LogIn, UserPlus, Mail, Lock, AlertCircle, AlertTriangle, CheckCircle2, Loader2, KeyRound, ArrowLeft } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useLanguage } from "@/lib/language-context";
import { mapAuthError, type AuthErrorAction } from "@/lib/auth-errors";

interface AuthModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess?: () => void;
}

type Mode = 'signin' | 'signup' | 'forgot';

interface Notice {
  kind: 'error' | 'warning' | 'success';
  message: string;
  actions?: AuthErrorAction[];
}

const RESEND_COOLDOWN_SECONDS = 60;
/** An unconfirmed user created longer ago than this is a previous sign-up attempt, not this one. */
const EXISTING_USER_THRESHOLD_MS = 60_000;

export default function AuthModal({ open, onOpenChange, onSuccess }: AuthModalProps) {
  const { t } = useLanguage();
  const a = t.authModal;
  const [mode, setMode] = useState<Mode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [resendLoading, setResendLoading] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const id = setTimeout(() => setResendCooldown((s) => s - 1), 1000);
    return () => clearTimeout(id);
  }, [resendCooldown]);

  const normalizedEmail = () => email.trim().toLowerCase();

  const switchMode = (next: Mode) => {
    setMode(next);
    setPassword('');
    setNotice(null);
  };

  const showError = (err: unknown) => {
    const { message, actions } = mapAuthError(err, a);
    setNotice({ kind: 'error', message, actions });
  };

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) {
      setNotice({ kind: 'error', message: a.notConfigured });
      return;
    }
    setLoading(true);
    setNotice(null);

    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: normalizedEmail(),
        password,
      });

      if (error) throw error;

      setNotice({ kind: 'success', message: a.signInSuccess });
      setTimeout(() => {
        onOpenChange(false);
        onSuccess?.();
      }, 1000);
    } catch (err: unknown) {
      showError(err);
    } finally {
      setLoading(false);
    }
  };

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) {
      setNotice({ kind: 'error', message: a.notConfigured });
      return;
    }
    setLoading(true);
    setNotice(null);

    try {
      const { data, error } = await supabase.auth.signUp({
        email: normalizedEmail(),
        password,
        options: {
          emailRedirectTo: window.location.origin,
        },
      });

      if (error) throw error;

      if (data?.session) {
        setNotice({ kind: 'success', message: a.signUpSuccess });
        setTimeout(() => {
          onOpenChange(false);
          onSuccess?.();
        }, 1000);
        return;
      }

      const user = data?.user ?? null;
      if (user && Array.isArray(user.identities) && user.identities.length === 0) {
        setNotice({ kind: 'warning', message: a.accountExists, actions: ['signin', 'reset'] });
        return;
      }

      const createdAt = user?.created_at ? Date.parse(user.created_at) : NaN;
      const isPreviousAttempt =
        !!user && !user.email_confirmed_at &&
        Number.isFinite(createdAt) && Date.now() - createdAt > EXISTING_USER_THRESHOLD_MS;
      if (isPreviousAttempt) {
        setResendCooldown(RESEND_COOLDOWN_SECONDS);
        setNotice({ kind: 'warning', message: a.accountPendingConfirmation, actions: ['resend'] });
        return;
      }

      setResendCooldown(RESEND_COOLDOWN_SECONDS);
      setNotice({ kind: 'success', message: a.confirmEmailSent, actions: ['resend'] });
    } catch (err: unknown) {
      showError(err);
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    if (!supabase || resendCooldown > 0) return;
    setResendLoading(true);
    try {
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email: normalizedEmail(),
        options: { emailRedirectTo: window.location.origin },
      });
      if (error) throw error;
      setResendCooldown(RESEND_COOLDOWN_SECONDS);
      setNotice({ kind: 'success', message: a.resendSent, actions: ['resend'] });
    } catch (err: unknown) {
      const { message } = mapAuthError(err, a);
      setNotice({ kind: 'error', message, actions: ['resend'] });
    } finally {
      setResendLoading(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) {
      setNotice({ kind: 'error', message: a.notConfigured });
      return;
    }
    setLoading(true);
    setNotice(null);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(normalizedEmail(), {
        redirectTo: `${window.location.origin}/reset-password`,
      });
      if (error) throw error;
      setNotice({ kind: 'success', message: a.resetLinkSent });
    } catch (err: unknown) {
      showError(err);
    } finally {
      setLoading(false);
    }
  };

  const resetForm = () => {
    setMode('signin');
    setEmail('');
    setPassword('');
    setNotice(null);
  };

  const renderEmailField = () => (
    <div className="space-y-2">
      <label className="text-sm font-medium text-slate-300">{a.email}</label>
      <div className="relative">
        <Mail className="absolute left-3 top-3 h-4 w-4 text-slate-500" />
        <Input
          type="email"
          autoComplete="email"
          placeholder={a.emailPlaceholder}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
          className="pl-10 bg-slate-950 border-slate-700 text-slate-100 placeholder:text-slate-500"
        />
      </div>
    </div>
  );

  const renderPasswordInput = (autoComplete: string) => (
    <div className="relative">
      <Lock className="absolute left-3 top-3 h-4 w-4 text-slate-500" />
      <Input
        type="password"
        autoComplete={autoComplete}
        placeholder="••••••••"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        required
        minLength={6}
        className="pl-10 bg-slate-950 border-slate-700 text-slate-100 placeholder:text-slate-500"
      />
    </div>
  );

  const renderAction = (action: AuthErrorAction) => {
    switch (action) {
      case 'signin':
        return (
          <Button key={action} type="button" size="sm" variant="outline" onClick={() => switchMode('signin')}>
            <LogIn className="mr-1 h-3 w-3" /> {a.goToSignIn}
          </Button>
        );
      case 'reset':
        return (
          <Button key={action} type="button" size="sm" variant="outline" onClick={() => switchMode('forgot')}>
            <KeyRound className="mr-1 h-3 w-3" /> {a.forgotPassword}
          </Button>
        );
      case 'resend':
        return (
          <Button
            key={action}
            type="button"
            size="sm"
            variant="outline"
            disabled={resendLoading || resendCooldown > 0}
            onClick={handleResend}
          >
            {resendLoading ? <Loader2 className="mr-1 h-3 w-3 animate-spin" /> : <Mail className="mr-1 h-3 w-3" />}
            {resendCooldown > 0
              ? a.resendCooldown.replace('{seconds}', String(resendCooldown))
              : a.resendConfirmation}
          </Button>
        );
    }
  };

  const renderNotice = () => {
    if (!notice) return null;
    const styles = {
      error: { alert: 'bg-red-900/20 border-red-900', text: '', Icon: AlertCircle },
      warning: { alert: 'bg-amber-900/20 border-amber-600', text: 'text-amber-200', Icon: AlertTriangle },
      success: { alert: 'bg-green-900/20 border-green-500', text: 'text-green-300', Icon: CheckCircle2 },
    }[notice.kind];
    return (
      <Alert
        variant={notice.kind === 'error' ? 'destructive' : 'default'}
        className={styles.alert}
        role={notice.kind === 'success' ? 'status' : 'alert'}
      >
        <styles.Icon className="h-4 w-4" />
        <AlertDescription className={styles.text}>
          <p>{notice.message}</p>
          {notice.actions && notice.actions.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">{notice.actions.map(renderAction)}</div>
          )}
        </AlertDescription>
      </Alert>
    );
  };

  return (
    <Dialog open={open} onOpenChange={(open) => {
      onOpenChange(open);
      if (!open) resetForm();
    }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-2xl font-bold flex items-center gap-2">
            {mode === 'forgot' ? (
              <><KeyRound className="h-6 w-6 text-green-400" /> {a.forgotTitle}</>
            ) : (
              <><LogIn className="h-6 w-6 text-green-400" /> {a.title}</>
            )}
          </DialogTitle>
          <DialogDescription>
            {mode === 'forgot' ? a.forgotDescription : a.description}
          </DialogDescription>
        </DialogHeader>

        {mode === 'forgot' ? (
          <form onSubmit={handleForgotPassword} className="space-y-4">
            {renderEmailField()}
            {renderNotice()}
            <Button
              type="submit"
              disabled={loading}
              className="w-full bg-gradient-to-r from-green-600 to-emerald-600 hover:from-green-500 hover:to-emerald-500 text-white font-bold shadow-lg border border-green-700"
            >
              {loading ? (
                <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> {a.sendingResetLink}</>
              ) : (
                <><Mail className="mr-2 h-4 w-4" /> {a.sendResetLink}</>
              )}
            </Button>
            <button
              type="button"
              onClick={() => switchMode('signin')}
              className="flex items-center gap-1 text-sm text-slate-400 hover:text-slate-200"
            >
              <ArrowLeft className="h-3 w-3" /> {a.backToSignIn}
            </button>
          </form>
        ) : (
          <Tabs value={mode} onValueChange={(v) => switchMode(v as Mode)} className="w-full">
            <TabsList className="grid w-full grid-cols-2 bg-slate-950 border border-slate-800">
              <TabsTrigger value="signin" className="data-[state=active]:bg-green-600">
                <LogIn className="h-4 w-4 mr-2" />
                {a.signInTab}
              </TabsTrigger>
              <TabsTrigger value="signup" className="data-[state=active]:bg-blue-600">
                <UserPlus className="h-4 w-4 mr-2" />
                {a.signUpTab}
              </TabsTrigger>
            </TabsList>

            {/* TAB CONNEXION */}
            <TabsContent value="signin">
              <form onSubmit={handleSignIn} className="space-y-4">
                {renderEmailField()}

                <div className="space-y-2">
                  <label className="text-sm font-medium text-slate-300">{a.password}</label>
                  {renderPasswordInput('current-password')}
                  <button
                    type="button"
                    onClick={() => switchMode('forgot')}
                    className="text-xs text-slate-400 hover:text-slate-200 underline-offset-2 hover:underline"
                  >
                    {a.forgotPassword}
                  </button>
                </div>

                {renderNotice()}

                <Button
                  type="submit"
                  disabled={loading}
                  className="w-full bg-gradient-to-r from-green-600 to-emerald-600 hover:from-green-500 hover:to-emerald-500 text-white font-bold shadow-lg border border-green-700"
                >
                  {loading ? (
                    <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> {a.signingIn}</>
                  ) : (
                    <><LogIn className="mr-2 h-4 w-4" /> {a.signIn}</>
                  )}
                </Button>
              </form>
            </TabsContent>

            {/* TAB INSCRIPTION */}
            <TabsContent value="signup">
              <form onSubmit={handleSignUp} className="space-y-4">
                {renderEmailField()}

                <div className="space-y-2">
                  <label className="text-sm font-medium text-slate-300">{a.password}</label>
                  {renderPasswordInput('new-password')}
                  <p className="text-xs text-slate-500">{a.passwordHint}</p>
                </div>

                {renderNotice()}

                <Button
                  type="submit"
                  disabled={loading}
                  className="w-full bg-gradient-to-r from-blue-600 to-blue-700 hover:from-blue-500 hover:to-blue-600 text-white font-bold shadow-lg border border-blue-800"
                >
                  {loading ? (
                    <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> {a.signingUp}</>
                  ) : (
                    <><UserPlus className="mr-2 h-4 w-4" /> {a.signUp}</>
                  )}
                </Button>
              </form>
            </TabsContent>
          </Tabs>
        )}

        <div className="pt-4 border-t border-slate-800">
          <p className="text-xs text-center text-slate-500">
            {a.footer}
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
