import "server-only";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { createServiceClient } from "../data/supabase-clients";

/**
 * Tool members, managed by an administrator (Admin › Members): each is a Supabase Auth account
 * with an email + password and a row in public.tool_members. Supabase mode only. Callers must have
 * checked requireAdmin() first: everything here uses the service role.
 */
export interface ToolMember {
  user_id: string;
  email: string;
  name: string;
  active: boolean;
  created_at: string;
  last_sign_in_at: string | null;
}

export class MemberError extends Error {}

export async function listMembers(): Promise<ToolMember[]> {
  const service = createServiceClient();
  const { data, error } = await service.from("tool_members").select("user_id, email, name, active, created_at").order("created_at", { ascending: false });
  if (error) throw new MemberError(`Could not read the members: ${error.message}`);
  return Promise.all(
    (data ?? []).map(async (m) => {
      const { data: u } = await service.auth.admin.getUserById(m.user_id);
      return { ...m, email: u.user?.email ?? m.email, last_sign_in_at: u.user?.last_sign_in_at ?? null } as ToolMember;
    }),
  );
}

async function findUserByEmail(service: SupabaseClient, email: string): Promise<User | null> {
  for (let page = 1; page <= 50; page++) {
    const { data, error } = await service.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new MemberError(`Could not look up the account: ${error.message}`);
    const hit = data.users.find((u) => u.email?.toLowerCase() === email);
    if (hit) return hit;
    if (data.users.length < 200) return null;
  }
  return null;
}

async function isAdminUser(service: SupabaseClient, userId: string): Promise<boolean> {
  const { data } = await service.from("admins").select("user_id").eq("user_id", userId).maybeSingle();
  return !!data;
}

/**
 * Gives an email member access with this password. A new email gets a new account; an email that
 * already has one (for example a visitor who signed in with Google) keeps it and gets this password.
 */
export async function addMember(input: { email: string; name: string; password: string }): Promise<void> {
  const service = createServiceClient();
  const email = input.email.trim().toLowerCase();
  let userId: string;
  const created = await service.auth.admin.createUser({ email, password: input.password, email_confirm: true, user_metadata: { name: input.name } });
  if (created.data.user) {
    userId = created.data.user.id;
  } else {
    const existing = await findUserByEmail(service, email);
    if (!existing) throw new MemberError(`The account could not be created: ${created.error?.message ?? "unknown error"}`);
    if (await isAdminUser(service, existing.id)) throw new MemberError("This email belongs to an administrator, who already has full access.");
    const { error } = await service.auth.admin.updateUserById(existing.id, { password: input.password, email_confirm: true });
    if (error) throw new MemberError(`The password could not be set: ${error.message}`);
    userId = existing.id;
  }
  const { error } = await service.from("tool_members").upsert({ user_id: userId, email, name: input.name, active: true }, { onConflict: "user_id" });
  if (error) throw new MemberError(`The member could not be saved: ${error.message}`);
}

export async function setMemberActive(userId: string, active: boolean): Promise<void> {
  const { error } = await createServiceClient().from("tool_members").update({ active }).eq("user_id", userId);
  if (error) throw new MemberError(`Could not update the member: ${error.message}`);
}

export async function setMemberPassword(userId: string, password: string): Promise<void> {
  const service = createServiceClient();
  const { data } = await service.from("tool_members").select("user_id").eq("user_id", userId).maybeSingle();
  if (!data) throw new MemberError("No such member.");
  const { error } = await service.auth.admin.updateUserById(userId, { password });
  if (error) throw new MemberError(`The password could not be changed: ${error.message}`);
}

/** Takes away member access. The account itself stays (its saved KP charts are kept). */
export async function removeMember(userId: string): Promise<void> {
  const { error } = await createServiceClient().from("tool_members").delete().eq("user_id", userId);
  if (error) throw new MemberError(`Could not remove the member: ${error.message}`);
}
