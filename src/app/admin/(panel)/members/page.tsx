import type { Metadata } from "next";
import { Suspense } from "react";
import { removeMemberAction, setMemberActiveAction } from "@/app/admin/members-actions";
import { ActionButton } from "@/components/admin/ConfirmButton";
import { requireAdmin } from "@/lib/auth/admin";
import { listMembers } from "@/lib/auth/members";
import { getDataBackend } from "@/lib/config";
import { formatDateTime } from "@/lib/dates";
import { FREE_TRIES } from "@/lib/auth/tool-access";
import { AddMemberForm, MemberPasswordForm } from "./MemberForms";

export const metadata: Metadata = { title: "Members" };

/** The session check and data reads happen inside Suspense, so the admin shell renders immediately. */
export default function MembersPage() {
  return (
    <Suspense fallback={<div className="h-64 animate-pulse rounded-2xl bg-white/5" aria-busy="true" />}>
      <MembersContent />
    </Suspense>
  );
}

async function MembersContent() {
  await requireAdmin();
  const intro = (
    <>
      <h1 className="text-4xl font-semibold">Members</h1>
      <p className="text-sm text-muted">
        Members sign in on the KP Chart and Nakshatra Dasha pages with the email and password you give them, and use both tools without
        limits. Everyone else gets {FREE_TRIES} free tries per tool. Administrators always have full access.
      </p>
    </>
  );
  if (getDataBackend() === "local") {
    return (
      <div className="max-w-4xl space-y-6">
        {intro}
        <div className="card p-6 text-sm text-muted">Members need Supabase; they are not available in local mode.</div>
      </div>
    );
  }
  const members = await listMembers();
  return (
    <div className="max-w-5xl space-y-6">
      {intro}
      <AddMemberForm />
      <h2 className="text-2xl font-semibold">All members ({members.length})</h2>
      {members.length === 0 && <div className="card p-10 text-center text-muted">No members yet.</div>}
      <ul className="space-y-3">
        {members.map((m) => (
          <li key={m.user_id} className={`card space-y-3 p-4 ${m.active ? "" : "opacity-70"}`} data-testid="member" data-email={m.email}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-semibold break-all">
                  {m.email}
                  <span className={`chip ml-2 ${m.active ? "bg-emerald-500/15 text-emerald-300" : "bg-white/10 text-muted"}`}>{m.active ? "Active" : "Paused"}</span>
                </p>
                <p className="text-sm text-muted">
                  {m.name ? `${m.name} · ` : ""}Added {formatDateTime(m.created_at)} · Last sign-in {m.last_sign_in_at ? formatDateTime(m.last_sign_in_at) : "never"}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <ActionButton action={setMemberActiveAction.bind(null, m.user_id, !m.active)} className="btn-ghost px-3 py-1.5 text-xs" testId="member-toggle">
                  {m.active ? "Pause access" : "Resume access"}
                </ActionButton>
                <ActionButton
                  action={removeMemberAction.bind(null, m.user_id)}
                  confirmMessage={`Remove ${m.email}? They will no longer be able to sign in as a member.`}
                  className="btn-danger px-3 py-1.5 text-xs"
                  testId="member-remove"
                >
                  Remove
                </ActionButton>
              </div>
            </div>
            <MemberPasswordForm userId={m.user_id} />
          </li>
        ))}
      </ul>
    </div>
  );
}
