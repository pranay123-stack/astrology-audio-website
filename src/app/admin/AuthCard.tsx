import Link from "next/link";
import { LogoMark } from "@/components/layout/Logo";
import { siteConfig } from "@/lib/config";

/** The centred card the admin sign-in, forgot-password and reset-password pages share. */
export function AuthCard({ title, children, back = { href: "/", label: "← Back to the website" } }: { title: string; children: React.ReactNode; back?: { href: string; label: string } }) {
  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="card w-full max-w-sm space-y-6 p-8">
        <div className="flex flex-col items-center gap-3 text-center">
          <LogoMark className="h-12 w-12" />
          <h1 className="text-3xl font-semibold">{title}</h1>
          <p className="text-sm text-muted">{siteConfig.name}</p>
        </div>
        {children}
        <Link href={back.href} className="block text-center text-sm text-muted hover:text-gold-soft">{back.label}</Link>
      </div>
    </main>
  );
}
