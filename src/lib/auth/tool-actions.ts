"use server";

import { z } from "zod";
import { getToolAccess, loginMember, logoutMember, TOOL_KEYS, type MemberLoginResult, type ToolAccess, type ToolKey } from "./tool-access";

/** The visitor's access to a tool (member, or free tries left), for the tool pages. */
export async function toolAccessAction(tool: ToolKey): Promise<ToolAccess> {
  if (!TOOL_KEYS.includes(tool)) throw new Error("Unknown tool");
  return getToolAccess(tool);
}

const loginSchema = z.object({ email: z.string().trim().max(254).pipe(z.email()), password: z.string().min(1).max(72) });

export async function memberLoginAction(email: string, password: string): Promise<MemberLoginResult> {
  const parsed = loginSchema.safeParse({ email, password });
  if (!parsed.success) return { ok: false, error: "invalid" };
  return loginMember(parsed.data.email, parsed.data.password);
}

export async function memberLogoutAction(): Promise<void> {
  await logoutMember();
}
