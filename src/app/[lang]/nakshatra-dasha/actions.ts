"use server";

import { headers } from "next/headers";
import { nakshatraWindow, type NakshatraWindow } from "@/lib/kp/engine";
import { getToolAccess, spendTry, type ToolAccess } from "@/lib/auth/tool-access";
import { rateLimit } from "@/lib/rate-limit";

export type WindowResponse =
  | { ok: true; window: NakshatraWindow; access: ToolAccess }
  | { ok: false; error: string; locked?: true; access?: ToolAccess };

/** The page opens on the present moment: looking at "now" is free, every other time uses a try. */
const NOW_SLACK_MS = 10 * 60 * 1000;

/** Years the Moon search is offered for (the ephemeris goes far wider; this keeps input sane). */
const MIN_MS = Date.UTC(1800, 0, 1);
const MAX_MS = Date.UTC(2200, 0, 1);

/**
 * The Moon's nakshatra at a moment and when it entered and leaves it. Nothing is stored. Any moment
 * other than the present uses one of a visitor's free tries; members and administrators have no limit.
 */
export async function getNakshatraWindow(atUtcMs: number): Promise<WindowResponse> {
  if (typeof atUtcMs !== "number" || !Number.isFinite(atUtcMs) || atUtcMs < MIN_MS || atUtcMs > MAX_MS) {
    return { ok: false, error: "Please choose a date between 1800 and 2200." };
  }
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
  if (!rateLimit(`nakdasha:${ip}`, 120, 10 * 60 * 1000).ok) return { ok: false, error: "Too many requests in a short time. Please wait a few minutes." };
  const isNow = Math.abs(atUtcMs - Date.now()) <= NOW_SLACK_MS;
  const gate = isNow ? { ok: true, access: await getToolAccess("nak") } : await spendTry("nak");
  if (!gate.ok) return { ok: false, locked: true, error: "Your free tries are used up. Sign in as a member to continue.", access: gate.access };
  try {
    return { ok: true, window: nakshatraWindow(atUtcMs), access: gate.access };
  } catch (err) {
    console.error("nakshatra window failed", err);
    return { ok: false, error: "The Moon's position could not be calculated." };
  }
}
