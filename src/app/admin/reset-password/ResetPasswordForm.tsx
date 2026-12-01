"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { CheckCircle2, KeyRound, Loader2 } from "lucide-react";
import { newPasswordSchema } from "@/lib/validation";

type State =
  | { kind: "checking" }
  | { kind: "invalid"; message: string }
  | { kind: "ready"; client: SupabaseClient; email: string }
  | { kind: "done" };

const EXPIRED = "This reset link has expired or was already used. Ask for a new one.";

/**
 * Reads the recovery session from the link's #fragment (Supabase's implicit flow), then lets the
 * admin choose a new password. The session lives only in memory here and is signed out afterwards
 * everywhere, so any other signed-in copy of the account has to sign in again.
 */
export function ResetPasswordForm() {
  const [state, setState] = useState<State>({ kind: "checking" });
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    const hash = new URLSearchParams(window.location.hash.slice(1));
    // Keep the one-time tokens out of the address bar and history.
    if (window.location.hash) window.history.replaceState(null, "", window.location.pathname);
    const fail = (message: string) => setState({ kind: "invalid", message });
    if (process.env.NEXT_PUBLIC_DATA_BACKEND === "local") return fail("In local mode the admin password is set with `npm run setup:local` (see README).");
    if (hash.get("error")) return fail(EXPIRED);
    const access_token = hash.get("access_token");
    const refresh_token = hash.get("refresh_token");
    if (hash.get("type") !== "recovery" || !access_token || !refresh_token) return fail("Open this page from the link in the password reset email.");
    const client = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    client.auth.setSession({ access_token, refresh_token }).then(({ data, error: e }) => {
      if (e || !data.user) fail(EXPIRED);
      else setState({ kind: "ready", client, email: data.user.email ?? "" });
    });
  }, []);

  if (state.kind === "checking") {
    return <p className="flex items-center justify-center gap-2 text-sm text-muted"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Checking the link…</p>;
  }
  if (state.kind === "invalid") {
    return (
      <div className="space-y-4" data-testid="reset-invalid">
        <p role="alert" className="rounded-xl border border-red-400/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">{state.message}</p>
        <Link href="/admin/forgot-password" className="btn-gold w-full">Send a new link</Link>
      </div>
    );
  }
  if (state.kind === "done") {
    return (
      <div className="space-y-4" data-testid="reset-done">
        <p role="status" className="flex gap-3 rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-100">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden /> Password changed. Sign in with the new password.
        </p>
        <Link href="/admin/login" className="btn-gold w-full">Go to sign in</Link>
      </div>
    );
  }

  const { client, email } = state;
  // A plain submit handler (not a form action), so a mistake does not clear what was typed.
  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    setError(null);
    const parsed = newPasswordSchema.safeParse({ password: String(formData.get("password") ?? ""), confirm: String(formData.get("confirm") ?? "") });
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? "Check the password.");
    startTransition(async () => {
      const { error: e } = await client.auth.updateUser({ password: parsed.data.password });
      if (e) return setError(e.message);
      await client.auth.signOut({ scope: "global" });
      setState({ kind: "done" });
    });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5" data-testid="reset-form">
      <p className="text-sm text-muted">New password for <strong className="text-ink">{email}</strong>.</p>
      {/* Lets password managers save the new password against the right account. */}
      <input type="email" name="username" value={email} autoComplete="username" readOnly hidden />
      <div>
        <label htmlFor="password" className="label">New password</label>
        <input id="password" name="password" type="password" autoComplete="new-password" minLength={10} required className="input" />
        <p className="mt-1 text-xs text-muted">At least 10 characters.</p>
      </div>
      <div>
        <label htmlFor="confirm" className="label">Type it again</label>
        <input id="confirm" name="confirm" type="password" autoComplete="new-password" required className="input" />
      </div>
      {error && <p role="alert" className="rounded-xl border border-red-400/30 bg-red-500/10 px-4 py-3 text-sm text-red-200" data-testid="reset-error">{error}</p>}
      <button type="submit" className="btn-gold w-full" disabled={pending}>
        {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <KeyRound className="h-4 w-4" aria-hidden />}
        Save new password
      </button>
    </form>
  );
}
