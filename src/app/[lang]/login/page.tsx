import type { Metadata } from "next";
import Link from "next/link";
import { Compass, KeyRound, MoonStar } from "lucide-react";
import { Starfield } from "@/components/layout/Starfield";
import { MemberLoginForm } from "@/components/kp/ToolAccess";
import { getDict, localePath } from "@/lib/i18n";
import { getLang } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = getDict(await getLang()).toolAccess;
  return { title: t.pageTitle, robots: { index: false } };
}

/** Member sign-in (email + password from the astrologer), reached from the header's Sign in. */
export default async function MemberLoginPage() {
  const lang = await getLang();
  const t = getDict(lang);
  const m = t.toolAccess;
  return (
    <section className="relative isolate overflow-hidden">
      <Starfield />
      <div className="container-page relative py-14 sm:py-20">
        <div className="card mx-auto max-w-2xl space-y-5 p-6 sm:p-8" data-testid="member-login-page">
          <div className="flex items-center gap-3 text-gold-soft">
            <KeyRound className="h-6 w-6" aria-hidden />
            <h1 className="text-4xl font-semibold text-ink">{m.pageTitle}</h1>
          </div>
          <p className="text-ink/80">{m.pageIntro}</p>
          <MemberLoginForm next={localePath(lang, "/kp-chart")} />
          <p className="text-sm text-muted">
            {m.notYet}{" "}
            <Link href={localePath(lang, "/contact")} className="text-gold-soft underline">{m.contact}</Link>
          </p>
          <div className="flex flex-wrap gap-3 border-t border-line pt-4">
            <Link href={localePath(lang, "/kp-chart")} className="btn-ghost"><Compass className="h-4 w-4" aria-hidden /> {t.kp.title}</Link>
            <Link href={localePath(lang, "/nakshatra-dasha")} className="btn-ghost"><MoonStar className="h-4 w-4" aria-hidden /> {t.nakDasha.title}</Link>
          </div>
        </div>
      </div>
    </section>
  );
}
