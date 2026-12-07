// Attribution: Written with Claude Code (Anthropic, Claude Opus) under Jianyao Luo's direction,
// review and testing. See ATTRIBUTIONS.md.
// Integration-test helpers for an ISOLATED Supabase stack (local `supabase start`).
// Creates real Auth users and signs them in with real email OTP codes.
import { execSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

function localEnv() {
  const out = execSync("supabase status -o env", { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  const env: Record<string, string> = {};
  for (const line of out.split("\n")) {
    const m = line.match(/^([A-Z_]+)="?(.*?)"?$/);
    if (m) env[m[1]] = m[2];
  }
  return env;
}

const local = process.env.SUPABASE_URL ? {} as Record<string, string> : localEnv();
export const URL = process.env.SUPABASE_URL ?? local.API_URL;
export const ANON = process.env.SUPABASE_PUBLISHABLE_KEY ?? local.PUBLISHABLE_KEY ?? local.ANON_KEY;
export const SERVICE = process.env.SUPABASE_SECRET_KEY ?? local.SECRET_KEY ?? local.SERVICE_ROLE_KEY;

if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(URL ?? "") && process.env.LAMPLIGHT_ALLOW_REMOTE_TESTS !== "1") {
  throw new Error("DB tests create users and reset data: refusing to run against a non-local Supabase.");
}

export const admin = createClient(URL, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });

export function anonClient() {
  return createClient(URL, ANON, { auth: { persistSession: false, autoRefreshToken: false } });
}

export const rid = () => randomUUID();

export type TestUser = { id: string; email: string; username: string; password: string; client: SupabaseClient };

const ACCOUNT_DOMAIN = "users.lamplight.invalid"; // same mapping as src/lib/rules.ts

/** Real account created through the same username + password sign-up the app uses. */
export async function newUser(label: string, nickname = label): Promise<TestUser> {
  const username = `${label.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 10) || "u"}_${randomUUID().replace(/-/g, "").slice(0, 8)}`;
  const email = `${username}@${ACCOUNT_DOMAIN}`;
  const password = `pw-${randomUUID()}`;
  const client = anonClient();
  const { data, error } = await client.auth.signUp({ email, password });
  if (error) throw error;
  if (!data.session) throw new Error("sign-up returned no session (is email confirmation enabled?)");
  const user = { id: data.user!.id, email, username, password, client };
  if (nickname) {
    const r = await call(user, "set_nickname", { p_nickname: nickname });
    if (!r.ok) throw new Error(`nickname failed ${JSON.stringify(r)}`);
  }
  return user;
}

/** A second "device": same account, independent password sign-in. */
export async function secondDevice(user: TestUser): Promise<TestUser> {
  const client = anonClient();
  const { error } = await client.auth.signInWithPassword({ email: user.email, password: user.password });
  if (error) throw error;
  return { ...user, client };
}

export async function call(user: TestUser, fn: string, args: Record<string, unknown> = {}) {
  const { data, error } = await user.client.rpc(fn, args);
  if (error) return { ok: false, code: error.message, pgcode: error.code } as Record<string, any>;
  return data as Record<string, any>;
}

export const PREFS = {
  p_study_mode_level: 2,
  p_school_group_id: "engineering",
  p_major: "Computer Science",
  p_course: "CIS 1200",
  p_lamp_color: "hsl(214 84% 68%)",
  p_partner_preference: "multiple",
  p_open_to_connect: true,
};

export async function ready(user: TestUser, prefs: Partial<typeof PREFS> = {}) {
  const r = await call(user, "save_preferences", { p_request_id: rid(), ...PREFS, ...prefs });
  if (!r.ok) throw new Error(`prefs failed ${JSON.stringify(r)}`);
  return r;
}

export async function claim(user: TestUser, table: string, allowSwap = false, requestId = rid()) {
  return call(user, "claim_seat", { p_request_id: requestId, p_table_id: table, p_allow_swap: allowSwap });
}

export async function arrive(user: TestUser, membershipId: string) {
  return call(user, "confirm_arrival", { p_request_id: rid(), p_membership_id: membershipId });
}

export async function tableState(user: TestUser, tableId: string) {
  const r = await call(user, "get_library_state", { p_library_id: "fisher" });
  return (r.tables as any[]).find((t) => t.id === tableId);
}

/** Ends every active group (test isolation between runs on the local stack). */
export async function resetActivity() {
  const now = new Date().toISOString();
  await admin.from("group_members").update({ status: "left", ended_at: now, end_reason: "left" }).is("ended_at", null);
  await admin.from("study_groups").update({ ended_at: now }).is("ended_at", null);
}
