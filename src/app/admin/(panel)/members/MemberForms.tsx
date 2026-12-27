"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { KeyRound, Loader2, UserPlus } from "lucide-react";
import { addMemberAction, setMemberPasswordAction } from "@/app/admin/members-actions";

/** New member: email, name and the password the astrologer gives them. Fields stay after an error. */
export function AddMemberForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    startTransition(async () => {
      const res = await addMemberAction({ email, name, password });
      if (res.ok) {
        setMessage({ ok: true, text: `${email} can now sign in on the KP Chart and Nakshatra Dasha pages with this password.` });
        setEmail("");
        setName("");
        setPassword("");
        router.refresh();
      } else setMessage({ ok: false, text: res.error });
    });
  };

  return (
    <form onSubmit={submit} className="card grid gap-4 p-5 sm:grid-cols-3" data-testid="add-member-form">
      <div>
        <label htmlFor="m-email" className="label">Email</label>
        <input id="m-email" type="email" required className="input" value={email} onChange={(e) => setEmail(e.target.value)} />
      </div>
      <div>
        <label htmlFor="m-name" className="label">Name (optional)</label>
        <input id="m-name" className="input" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <div>
        <label htmlFor="m-password" className="label">Password (8+ characters)</label>
        <input id="m-password" type="text" autoComplete="off" required minLength={8} maxLength={72} className="input" value={password} onChange={(e) => setPassword(e.target.value)} />
      </div>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-3">
        <button type="submit" className="btn-gold" disabled={pending} data-testid="add-member-submit">
          {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <UserPlus className="h-4 w-4" aria-hidden />} Add member
        </button>
        {message && (
          <p role={message.ok ? "status" : "alert"} className={`text-sm ${message.ok ? "text-emerald-300" : "text-red-300"}`} data-testid="add-member-message">
            {message.text}
          </p>
        )}
      </div>
    </form>
  );
}

/** Sets a new password for one member (for example when they forgot theirs). */
export function MemberPasswordForm({ userId }: { userId: string }) {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  if (!open) {
    return (
      <button type="button" className="btn-ghost px-3 py-1.5 text-xs" onClick={() => setOpen(true)} data-testid="member-password-open">
        <KeyRound className="h-3.5 w-3.5" aria-hidden /> New password
      </button>
    );
  }
  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        setMessage(null);
        startTransition(async () => {
          const res = await setMemberPasswordAction(userId, password);
          setMessage(res.ok ? { ok: true, text: "Password changed." } : { ok: false, text: res.error });
          if (res.ok) setPassword("");
        });
      }}
    >
      <input type="text" autoComplete="off" aria-label="New password" placeholder="New password" required minLength={8} maxLength={72} className="input w-44 py-1.5 text-sm" value={password} onChange={(e) => setPassword(e.target.value)} />
      <button type="submit" className="btn-gold px-3 py-1.5 text-xs" disabled={pending}>
        {pending && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />} Save
      </button>
      <button type="button" className="btn-ghost px-3 py-1.5 text-xs" onClick={() => setOpen(false)}>Close</button>
      {message && <span role={message.ok ? "status" : "alert"} className={`text-xs ${message.ok ? "text-emerald-300" : "text-red-300"}`}>{message.text}</span>}
    </form>
  );
}
