import type { Metadata } from "next";
import Link from "next/link";
import { AuthCard } from "../AuthCard";
import { LoginForm } from "./LoginForm";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage() {
  return (
    <AuthCard title="Admin sign in">
      <LoginForm />
      <Link href="/admin/forgot-password" className="block text-center text-sm font-semibold text-gold-soft hover:underline" data-testid="forgot-password-link">
        Forgot password?
      </Link>
    </AuthCard>
  );
}
