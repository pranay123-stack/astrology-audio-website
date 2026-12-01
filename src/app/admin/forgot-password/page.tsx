import type { Metadata } from "next";
import { AuthCard } from "../AuthCard";
import { ForgotPasswordForm } from "./ForgotPasswordForm";

export const metadata: Metadata = { title: "Forgot password" };

export default function ForgotPasswordPage() {
  return (
    <AuthCard title="Forgot password" back={{ href: "/admin/login", label: "← Back to sign in" }}>
      <ForgotPasswordForm />
    </AuthCard>
  );
}
