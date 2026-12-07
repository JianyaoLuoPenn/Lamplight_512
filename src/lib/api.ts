// Attribution: Written with Claude Code (Anthropic, Claude Opus) under Jianyao Luo's direction,
// review and testing. See ATTRIBUTIONS.md.
import { supabase } from "./supabase";
import type { LibraryState, MyState, PreferencePayload, PreferenceVersion, StudyRecord, Membership, CompanionCard } from "./rules";

export type Outcome<T> = ({ ok: true; code?: string } & T) | { ok: false; code: string; [k: string]: unknown };

const TRANSIENT = new Set(["40P01", "40001", "55P03"]); // deadlock, serialization, lock not available

function isNetworkError(message: string) {
  return /Failed to fetch|NetworkError|Load failed|network|fetch failed/i.test(message);
}

/** Calls an RPC. Mutations carry a request id, so retries are safe (the server de-duplicates). */
export async function rpc<T>(fn: string, args: Record<string, unknown> = {}, attempts = 3): Promise<Outcome<T>> {
  if (!supabase) return { ok: false, code: "not_configured" };
  if (typeof navigator !== "undefined" && navigator.onLine === false) return { ok: false, code: "offline" };
  let last = "unknown";
  for (let attempt = 0; attempt < attempts; attempt++) {
    const { data, error } = await supabase.rpc(fn, args);
    if (!error) {
      if (data && typeof data === "object" && "ok" in (data as object)) return data as Outcome<T>;
      return { ok: true, ...(data as T) } as Outcome<T>;
    }
    last = error.message;
    const transient = TRANSIENT.has(error.code ?? "") || isNetworkError(error.message);
    if (!transient || attempt === attempts - 1) break;
    await new Promise((r) => setTimeout(r, 200 * 2 ** attempt + Math.random() * 150));
  }
  if (isNetworkError(last)) return { ok: false, code: "network" };
  if (/not_authenticated|JWT/i.test(last)) return { ok: false, code: "not_authenticated" };
  return { ok: false, code: last || "unknown" };
}

/** Plain read RPC returning raw JSON. */
async function read<T>(fn: string, args: Record<string, unknown> = {}): Promise<{ data: T | null; code?: string }> {
  if (!supabase) return { data: null, code: "not_configured" };
  const { data, error } = await supabase.rpc(fn, args);
  if (error) return { data: null, code: isNetworkError(error.message) ? "network" : error.message };
  return { data: data as T };
}

export const newRequestId = () => crypto.randomUUID();

export const api = {
  myState: () => read<MyState>("get_my_state"),
  libraryState: (libraryId: string) => read<LibraryState>("get_library_state", { p_library_id: libraryId }),
  preferenceHistory: () => read<PreferenceVersion[]>("get_preference_history", { p_limit: 50 }),
  studyRecords: () => read<StudyRecord[]>("get_study_records", { p_limit: 100 }),
  companionCard: (memberId: string) => rpc<{ card: CompanionCard }>("get_companion_card", { p_member_id: memberId }, 2),
  myContact: () => rpc<{ phone: string; email: string }>("get_my_contact", {}, 2),
  setMyContact: (phone: string, email: string) => rpc<{ phone: string; email: string }>("set_my_contact", { p_phone: phone, p_email: email }),
  setNickname: (nickname: string) => rpc<{ nickname: string }>("set_nickname", { p_nickname: nickname }),
  setReminders: (enabled: boolean) => rpc<{ reminders_enabled: boolean }>("set_reminders", { p_enabled: enabled }),
  setReminderInterval: (minutes: number) => rpc<{ reminder_interval_minutes: number }>("set_reminder_interval", { p_minutes: minutes }),
  savePreferences: (requestId: string, payload: PreferencePayload) =>
    rpc<{ created: boolean; preference: PreferenceVersion }>("save_preferences", { p_request_id: requestId, ...payload }),
  adoptPreference: (requestId: string, versionId: string) =>
    rpc<{ preference: PreferenceVersion }>("adopt_preference_version", { p_request_id: requestId, p_version_id: versionId }),
  claimSeat: (requestId: string, tableId: string, allowSwap: boolean) =>
    rpc<{ membership: Membership; swapped_record_id: string | null; server_now: string }>("claim_seat", {
      p_request_id: requestId, p_table_id: tableId, p_allow_swap: allowSwap,
    }),
  confirmArrival: (requestId: string, membershipId: string) =>
    rpc<{ membership: Membership; server_now: string }>("confirm_arrival", { p_request_id: requestId, p_membership_id: membershipId }),
  endStudy: (requestId: string, membershipId: string, endedAt: string | null) =>
    rpc<{ record: StudyRecord | null }>("end_study", { p_request_id: requestId, p_membership_id: membershipId, p_ended_at: endedAt }),
  upsertPush: (sub: { endpoint: string; p256dh: string; auth: string }) =>
    rpc("upsert_push_subscription", { p_endpoint: sub.endpoint, p_p256dh: sub.p256dh, p_auth: sub.auth, p_user_agent: navigator.userAgent.slice(0, 300) }),
  removePush: (endpoint: string) => rpc("remove_push_subscription", { p_endpoint: endpoint }, 1),
};
