"use server";

import { headers } from "next/headers";
import { nakshatraWindow, type NakshatraWindow } from "@/lib/kp/engine";
import { getToolAccess, spendTry, type ToolAccess } from "@/lib/auth/tool-access";
import { MATCH_HOURS } from "@/lib/kp/match-patterns";
import { rateLimit } from "@/lib/rate-limit";

export type WindowResponse =
  /** `windows`: the nakshatra the match starts in, then the next one if the Moon moves on during the match. */
  | { ok: true; windows: NakshatraWindow[]; access: ToolAccess }
  | { ok: false; error: string; locked?: true; access?: ToolAccess };

/** The page opens on the present moment: looking at "now" is free, every other time uses a try. */
const NOW_SLACK_MS = 10 * 60 * 1000;

/** Years the Moon search is offered for (the ephemeris goes far wider; this keeps input sane). */
const MIN_MS = Date.UTC(1800, 0, 1);
const MAX_MS = Date.UTC(2200, 0, 1);

/**
 * The Moon's nakshatra at a match's start, when it entered and leaves it, and the next nakshatra too
 * when the Moon moves on before the match ends. Nothing is stored. Any moment other than the present
 * uses one of a visitor's free tries; members and administrators have no limit.
 */
export async function getNakshatraWindow(atUtcMs: number, hours: number = MATCH_HOURS[0]): Promise<WindowResponse> {
  if (!(MATCH_HOURS as readonly number[]).includes(hours)) return { ok: false, error: "Please choose the match length." };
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
    const windows = [nakshatraWindow(atUtcMs)];
    const matchEnd = atUtcMs + hours * 3_600_000;
    // A nakshatra lasts 23+ hours, so an 8-hour match crosses at most one edge.
    if (windows[0].end < matchEnd) windows.push(nakshatraWindow(windows[0].end));
    return { ok: true, windows, access: gate.access };
  } catch (err) {
    console.error("nakshatra window failed", err);
    return { ok: false, error: "The Moon's position could not be calculated." };
  }
}
