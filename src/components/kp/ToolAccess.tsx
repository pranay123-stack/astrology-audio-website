"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { BadgeCheck, KeyRound, Loader2, Lock, LogOut } from "lucide-react";
import { memberLoginAction, memberLogoutAction, toolAccessAction } from "@/lib/auth/tool-actions";
import type { ToolAccess, ToolKey } from "@/lib/auth/tool-access";
import { useI18n } from "@/lib/i18n/client";
import { localePath } from "@/lib/i18n";

/** The visitor's access to a tool, loaded once; the tool's own responses keep it up to date. */
export function useToolAccess(tool: ToolKey) {
  const [access, setAccess] = useState<ToolAccess | null>(null);
  useEffect(() => {
    toolAccessAction(tool).then(setAccess, () => {});
  }, [tool]);
  return [access, setAccess] as const;
}

export const isLocked = (access: ToolAccess | null) => !!access && !access.member && access.triesLeft <= 0;

export function MemberLoginForm({ next }: { next?: string }) {
  const { t } = useI18n();
  const m = t.toolAccess;
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await memberLoginAction(email, password).catch(() => ({ ok: false as const, error: m.failed }));
    if (res.ok) {
      // A full load so every part of the page (saved charts too) sees the new sign-in.
      if (next) window.location.href = next;
      else window.location.reload();
      return;
    }
    setBusy(false);
    setError(res.error === "invalid" ? m.invalid : res.error === "notMember" ? m.notMember : res.error);
  };

  return (
    <form onSubmit={submit} className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end" data-testid="member-login-form">
      <div>
        <label htmlFor="member-email" className="label">{m.email}</label>
        <input id="member-email" type="email" autoComplete="username" required className="input" value={email} onChange={(e) => setEmail(e.target.value)} />
      </div>
      <div>
        <label htmlFor="member-password" className="label">{m.password}</label>
        <input id="member-password" type="password" autoComplete="current-password" required className="input" value={password} onChange={(e) => setPassword(e.target.value)} />
      </div>
      <button type="submit" className="btn-gold" disabled={busy} data-testid="member-login-submit">
        {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <KeyRound className="h-4 w-4" aria-hidden />} {m.signIn}
      </button>
      {error && (
        <p role="alert" className="text-sm text-red-300 sm:col-span-3" data-testid="member-login-error">{error}</p>
      )}
    </form>
  );
}

/**
 * Above a tool: a member sees who is signed in; anyone else sees their free tries left and can open
 * the member sign-in. With no tries left the tool is locked behind the sign-in.
 */
export function ToolAccessBar({ access, freeHint }: { access: ToolAccess | null; freeHint?: string }) {
  const { lang, t } = useI18n();
  const m = t.toolAccess;
  const [open, setOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  if (!access) return null;

  if (access.member) {
    return (
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-4 py-2.5 text-sm" data-testid="tool-member">
        <BadgeCheck className="h-4 w-4 text-emerald-300" aria-hidden />
        <span className="font-semibold">{m.member}</span>
        {access.email && <span className="text-muted">{access.email}</span>}
        <button
          type="button"
          className="btn-ghost ml-auto px-3 py-1 text-xs"
          disabled={leaving}
          data-testid="member-logout"
          onClick={async () => {
            setLeaving(true);
            await memberLogoutAction().catch(() => {});
            window.location.reload();
          }}
        >
          <LogOut className="h-3.5 w-3.5" aria-hidden /> {m.logout}
        </button>
      </div>
    );
  }

  if (access.triesLeft <= 0) {
    return (
      <section className="card space-y-4 border-gold/40 p-5 sm:p-6" data-testid="tool-locked">
        <div className="flex items-start gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-gold/15 text-gold-soft">
            <Lock className="h-5 w-5" aria-hidden />
          </span>
          <div>
            <h2 className="text-xl font-semibold">{m.lockedTitle}</h2>
            <p className="mt-1 text-sm text-ink/80">{m.lockedText}</p>
          </div>
        </div>
        <MemberLoginForm />
        <p className="text-sm text-muted">
          {m.notYet}{" "}
          <Link href={localePath(lang, "/contact")} className="text-gold-soft underline">{m.contact}</Link>
        </p>
      </section>
    );
  }

  return (
    <div className="space-y-3 rounded-xl border border-line bg-white/5 px-4 py-3 text-sm" data-testid="tool-tries">
      <div className="flex flex-wrap items-center gap-3">
        <span>
          <span className="font-semibold text-gold-soft" data-testid="tool-tries-left">{m.triesLeft(access.triesLeft, access.freeTries)}</span>
          <span className="text-muted"> · {m.membersUnlimited}{freeHint ? ` ${freeHint}` : ""}</span>
        </span>
        <button type="button" className="btn-ghost ml-auto px-3 py-1 text-xs" onClick={() => setOpen((o) => !o)} aria-expanded={open} data-testid="member-login-open">
          <KeyRound className="h-3.5 w-3.5" aria-hidden /> {m.login}
        </button>
      </div>
      {open && <MemberLoginForm />}
    </div>
  );
}
