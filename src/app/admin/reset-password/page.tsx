import type { Metadata } from "next";
import { AuthCard } from "../AuthCard";
import { ResetPasswordForm } from "./ResetPasswordForm";

export const metadata: Metadata = { title: "Set a new password" };

/** Where the emailed reset link lands; the link's #fragment carries a one-time recovery session. */
export default function ResetPasswordPage() {
  return (
    <AuthCard title="Set a new password" back={{ href: "/admin/login", label: "← Back to sign in" }}>
      <ResetPasswordForm />
    </AuthCard>
  );
}
