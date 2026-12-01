"use client";

import { useState, useTransition } from "react";
import { Loader2, MailCheck, Send } from "lucide-react";
import { forgotPasswordAction } from "../actions";

/** The admin's email in, a reset link out (the answer is the same for any address). */
export function ForgotPasswordForm() {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  function onSubmit(formData: FormData) {
    setError(null);
    startTransition(async () => {
      const result = await forgotPasswordAction({ email: String(formData.get("email") ?? "") });
      if (result.ok) setSent(true);
      else setError(result.error);
    });
  }

  if (sent) {
    return (
      <p role="status" className="flex gap-3 rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-100" data-testid="forgot-sent">
        <MailCheck className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
        If that email belongs to an administrator, a password reset link is on its way. Check the inbox (and spam) in a few minutes. The link works once and expires after an hour.
      </p>
    );
  }

  return (
    <form action={onSubmit} className="space-y-5" data-testid="forgot-form">
      <p className="text-sm text-muted">Enter the admin email. We will send a link to set a new password.</p>
      <div>
        <label htmlFor="email" className="label">Email</label>
        <input id="email" name="email" type="email" autoComplete="username" required className="input" />
      </div>
      {error && (
        <p role="alert" className="rounded-xl border border-red-400/30 bg-red-500/10 px-4 py-3 text-sm text-red-200" data-testid="forgot-error">
          {error}
        </p>
      )}
      <button type="submit" className="btn-gold w-full" disabled={pending}>
        {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Send className="h-4 w-4" aria-hidden />}
        Send reset link
      </button>
    </form>
  );
}
