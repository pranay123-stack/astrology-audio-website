"use client";

import { useEffect, useState } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { kpBrowserClient } from "@/lib/kp/browser-client";

/**
 * The visitor's own sign-in (Supabase Auth in the browser, members' email + password), shared by the
 * header's account button and the KP chart page. `enabled` is false when accounts are
 * not configured (NEXT_PUBLIC_KP_ACCOUNTS), and then nothing account-related is shown.
 */
/**
 * Whether this session was signed in with an email and password (members, administrators). Google
 * sign-in is switched off, so sessions from it are not kept. Read from the token's `amr` claim.
 */
function passwordSession(session: Session | null): boolean {
  if (!session) return false;
  try {
    const part = session.access_token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const claims = JSON.parse(atob(part)) as { amr?: { method?: string }[] };
    return !!claims.amr?.some((a) => a.method === "password");
  } catch {
    return false;
  }
}

export function useVisitor() {
  const sb = kpBrowserClient();
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!sb) return;
    // After the Google redirect the URL carries ?code=…; the client exchanges it, then we tidy the URL.
    const url = new URL(window.location.href);
    if (url.searchParams.has("code")) {
      url.searchParams.delete("code");
      window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    }
    sb.auth.getUser().then(async ({ data }) => {
      const { data: s } = await sb.auth.getSession();
      // Google sign-in is switched off: only email + password sign-ins (members) are kept.
      if (data.user && !passwordSession(s.session)) {
        await sb.auth.signOut({ scope: "local" });
        setUser(null);
      } else setUser(data.user);
      setReady(true);
    });
    const { data: sub } = sb.auth.onAuthStateChange((_e, session) => setUser(passwordSession(session) ? session!.user : null));
    return () => sub.subscription.unsubscribe();
  }, [sb]);

  /** The member sign-in page (email + password from the astrologer), in the page's language. */
  const signIn = () => {
    const hi = window.location.pathname === "/hi" || window.location.pathname.startsWith("/hi/");
    window.location.href = hi ? "/hi/login" : "/login";
  };
  const signOut = () => sb?.auth.signOut();

  return { enabled: !!sb, ready, user, signIn, signOut, client: sb };
}

export type Visitor = ReturnType<typeof useVisitor>;
