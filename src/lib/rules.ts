// Attribution: Written with Claude Code (Anthropic, Claude Opus) under Jianyao Luo's direction,
// review and testing; changes with Claude Code (Anthropic) under teammate Wenqing Zhao's
// (csmasteruu) direction (uu-dev branch, PR #1). See ATTRIBUTIONS.md.
// Pure product rules shared by the UI and unit tests. No React or network code.
// The database is the authority for every seat decision; these helpers only
// describe server state and pre-check UI affordances.
import { academicLampColor, type Place, type Preferences } from "../data.ts";

export type PartnerPreference = "solo" | "one" | "multiple";
export type PublicMemberStatus = "reserved" | "arrived";

export type PublicMember = {
  member_id: string;
  nickname: string;
  avatar_path?: string | null;
  school_group_id: string;
  major: string;
  course: string;
  lamp_color: string;
  study_mode_level: number;
  partner_preference: PartnerPreference;
  open_to_connect: boolean;
  status: PublicMemberStatus;
  is_me: boolean;
};

export type ServerTable = {
  id: string;
  floor: number;
  position_index: number;
  area: string;
  x: number;
  y: number;
  capacity: number;
  group_id: string | null;
  members: PublicMember[];
};

export type LibraryState = {
  server_now: string;
  library: { id: string; name: string; is_open: boolean } | null;
  tables: ServerTable[];
};

export type PreferenceVersion = {
  id: string;
  created_at: string;
  study_mode_level: number;
  school_group_id: string;
  major: string;
  course: string;
  lamp_color: string;
  partner_preference: PartnerPreference;
  open_to_connect: boolean;
  adopted_from: string | null;
};

export type MembershipSnapshot = {
  nickname: string;
  school_group_id: string;
  major: string;
  course: string;
  lamp_color: string;
  study_mode_level: number;
  partner_preference: PartnerPreference;
  open_to_connect: boolean;
};

export type Membership = {
  id: string;
  group_id: string;
  table_id: string;
  status: "reserved" | "arrived" | "expired" | "left";
  reserved_at: string;
  reserve_expires_at: string;
  arrived_at: string | null;
  ended_at: string | null;
  end_reason: string | null;
  preference_version_id: string;
  snapshot: MembershipSnapshot;
  table?: { id: string; library_id: string; floor: number; area: string; x: number; y: number; capacity: number };
  members?: PublicMember[];
};

export type MyState = {
  server_now: string;
  user_id: string;
  profile: { nickname: string; reminders_enabled: boolean; reminder_interval_minutes?: number; avatar_path?: string | null } | null;
  latest_preference: PreferenceVersion | null;
  membership: Membership | null;
};

export type StudyRecord = {
  id: string;
  membership_id: string;
  library_id: string;
  library_name: string;
  table_id: string;
  floor: number;
  area: string;
  started_at: string;
  ended_at: string;
  duration_seconds: number;
  end_reason: "finished" | "swapped";
  end_requested_at: string | null;
  synced_at: string;
  /** People seated at the same table while this session ran (2026-12-03). */
  companions?: Companion[];
};

export type Companion = { member_id: string; nickname: string; lamp_color: string; avatar_path?: string | null };

/** What a study-log companion card shows. Phone/email are empty unless they chose “Connect later: Yes”. */
export type CompanionCard = {
  nickname: string;
  avatar_path?: string | null;
  lamp_color: string;
  school_group_id: string;
  major: string;
  open_to_connect: boolean;
  phone: string;
  email: string;
};

export const PHONE_PATTERN = /^\+?[0-9][0-9 ().-]{4,28}$/;
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function contactError(phone: string, email: string): string | null {
  const p = phone.trim(), e = email.trim();
  if (p && !PHONE_PATTERN.test(p)) return MESSAGES.invalid_phone;
  if (e && (e.length > 254 || !EMAIL_PATTERN.test(e))) return MESSAGES.invalid_email;
  return null;
}

export const RESERVATION_MS = 3 * 60_000;
export const DEFAULT_LAMP_COLOR = "#3f6d50";
export const AVAILABILITY_NOTICE = "Availability reflects Lamplight check-ins, not live seat sensors. Actual seats may differ.";
export const CROWDING_NOTICE = "Some people at this table prefer fewer study partners.";
export const SOLO_NOTICE = "Someone here prefers to study solo. Sharing a table isn’t an invitation to chat — please keep to yourself unless they say hello.";
export const DISCLOSURE_NOTICE = "When you join, your nickname, profile photo and this session’s preferences (school, major, course, discussion level, partner preference, open to connecting) are shown to other signed-in Lamplight users at this table. Your contact details go only to people you study with, and only if you’re open to connecting.";

// ---------------------------------------------------------------------------
// Partner preference
// ---------------------------------------------------------------------------
/** Headcount behind each preference, used for the crowding notice and for which tables are lit (tableAccess). "multiple" is never a hard cap (six-seat tables stay fully usable). */
export function partnerLimit(preference: PartnerPreference): number {
  return preference === "solo" ? 1 : preference === "one" ? 2 : Number.POSITIVE_INFINITY;
}

/** Maps the form's existing maxGroupSize semantics (1 / 2 / internal 4) to the stored preference. */
export function partnerPreferenceFromSize(maxGroupSize: number): PartnerPreference {
  return maxGroupSize <= 1 ? "solo" : maxGroupSize === 2 ? "one" : "multiple";
}

export function sizeFromPartnerPreference(preference: PartnerPreference): number {
  return preference === "solo" ? 1 : preference === "one" ? 2 : 4;
}

export const PARTNER_LABELS: Record<PartnerPreference, string> = {
  solo: "Just me",
  one: "One study partner",
  multiple: "Multiple study partners",
};

// ---------------------------------------------------------------------------
// Preferences <-> server
// ---------------------------------------------------------------------------
export function lampColorFor(schoolGroupId: string, major: string) {
  return academicLampColor(schoolGroupId, major) ?? DEFAULT_LAMP_COLOR;
}

export type PreferencePayload = {
  p_study_mode_level: number;
  p_school_group_id: string;
  p_major: string;
  p_course: string;
  p_lamp_color: string;
  p_partner_preference: PartnerPreference;
  p_open_to_connect: boolean;
};

export function preferencesToPayload(p: Preferences): PreferencePayload {
  const level = Math.max(1, Math.min(5, Math.round(p.studyModeLevel)));
  const major = p.major.trim().slice(0, 80);
  return {
    p_study_mode_level: level,
    p_school_group_id: p.schoolGroupId,
    p_major: major,
    p_course: p.currentCourse.trim().slice(0, 30),
    p_lamp_color: lampColorFor(p.schoolGroupId, major),
    p_partner_preference: partnerPreferenceFromSize(p.maxGroupSize),
    p_open_to_connect: p.social,
  };
}

export function versionToPreferences(v: PreferenceVersion | MembershipSnapshot, library: string): Preferences {
  const maxGroupSize = sizeFromPartnerPreference(v.partner_preference);
  return {
    library,
    schoolGroupId: v.school_group_id,
    major: v.major,
    currentCourse: v.course,
    studyModeLevel: v.study_mode_level,
    mode: v.study_mode_level - 1,
    maxGroupSize,
    subjects: [],
    social: v.open_to_connect,
    group: maxGroupSize > 1,
  };
}

// ---------------------------------------------------------------------------
// Tables
// ---------------------------------------------------------------------------
export function tableOccupancy(table: Pick<ServerTable, "capacity" | "members">) {
  const occupied = table.members.length; // reserved ("on the way") members hold a seat too
  return { occupied, capacity: table.capacity, free: Math.max(0, table.capacity - occupied) };
}

/** Non-blocking: true when someone already at the table prefers fewer people than there would be. */
export function crowdingWarning(members: Pick<PublicMember, "partner_preference" | "is_me">[], countAfterJoin: number) {
  return members.some((m) => !m.is_me && partnerLimit(m.partner_preference) < countAfterJoin);
}

export function hasSoloMember(members: Pick<PublicMember, "partner_preference" | "is_me">[]) {
  return members.some((m) => !m.is_me && m.partner_preference === "solo");
}

// ---------------------------------------------------------------------------
// Which tables are lit for me, and when joining needs a reminder
// (2026-12-02, uu-dev; softened the same day by user decision on feature/soft-study-company)
// ---------------------------------------------------------------------------
/** Why a table with free seats is not lit for you. Joining is still allowed after a reminder. */
export type CompanyNotice = {
  kind: "others_want_fewer" | "you_want_fewer" | "may_grow";
  title: string;
  lines: string[];
};
export type TableAccess = {
  /** Lit on the map: free seats and everyone's study company fits (yours and theirs). */
  lit: boolean;
  /** Only a full table blocks joining. Study company is a soft preference. */
  joinable: boolean;
  /** One short line for the map preview and screen readers. */
  reason: string | null;
  /** Shown before joining a table that is not lit. */
  notice: CompanyNotice | null;
};

function people(n: number) { return n === 1 ? "1 person is" : `${n} people are`; }

/**
 * Whether a table is lit for someone with study company `mine`, and what to remind them of.
 * Only free seats and study company decide this, never major or discussion level.
 * - Full tables are dark and cannot be joined.
 * - Empty tables are lit.
 * - A table with people is lit only if, with you, nobody (you included) ends up in a bigger group
 *   than they asked for, and nobody there wants a smaller group than you do. Otherwise it is dark
 *   but joinable, and joining first shows a reminder (others' wishes come first in the reminder).
 */
export function tableAccess(table: Pick<ServerTable, "capacity" | "members">, mine: PartnerPreference): TableAccess {
  const { occupied, free } = tableOccupancy(table);
  if (free === 0) return { lit: false, joinable: false, reason: "No seats available", notice: null };
  const lit: TableAccess = { lit: true, joinable: true, reason: null, notice: null };
  if (occupied === 0) return lit;
  const others = table.members.filter((m) => !m.is_me);
  const after = occupied + 1;
  const mineLimit = partnerLimit(mine);
  const soft = (notice: CompanyNotice, reason: string): TableAccess => ({ lit: false, joinable: true, reason, notice });
  const fewer = others.filter((m) => partnerLimit(m.partner_preference) < after || partnerLimit(m.partner_preference) < mineLimit);
  if (fewer.length) {
    return soft({
      kind: "others_want_fewer",
      title: "Someone here prefers a smaller study group",
      lines: fewer.map((m) => `${m.nickname || "Someone"} chose “${PARTNER_LABELS[m.partner_preference]}”.`),
    }, "Someone here prefers a smaller group.");
  }
  if (mineLimit < after) {
    return soft({
      kind: "you_want_fewer",
      title: "This table is busier than you asked for",
      lines: [`You chose “${PARTNER_LABELS[mine]}”, and ${people(occupied)} already here.`],
    }, "More people than you asked for.");
  }
  const more = others.filter((m) => partnerLimit(m.partner_preference) > mineLimit);
  if (more.length) {
    return soft({
      kind: "may_grow",
      title: "This table may grow",
      lines: [...more.map((m) => `${m.nickname || "Someone"} chose “${PARTNER_LABELS[m.partner_preference]}”.`),
        `You chose “${PARTNER_LABELS[mine]}”, and more people may join after you.`],
    }, "More people may join later.");
  }
  return lit;
}

export function tableToPlace(table: ServerTable, opts: { canAct: boolean; ownTableId: string | null; myPreference: PartnerPreference }): Place {
  const { occupied, free, capacity } = tableOccupancy(table);
  const isOwn = opts.ownTableId === table.id;
  // Members arrive ordered by join time, so the first one started this group.
  const first = table.members[0];
  const access: TableAccess = isOwn ? { lit: true, joinable: false, reason: null, notice: null } : tableAccess(table, opts.myPreference);
  const joinable = opts.canAct && !isOwn && access.joinable;
  return {
    id: table.id,
    kind: occupied > 0 ? (free > 0 || isOwn ? "partner" : "unavailable") : "seat",
    x: Number(table.x),
    y: Number(table.y),
    mode: (first?.study_mode_level ?? 3) - 1,
    studyModeLevel: first?.study_mode_level ?? 3,
    subject: first?.major ?? "",
    area: table.area,
    group: occupied > 0,
    social: table.members.some((m) => m.open_to_connect),
    verified: false,
    schoolGroupId: first?.school_group_id ?? "",
    major: first?.major ?? "",
    currentCourse: first?.course ?? "",
    groupId: table.group_id ?? undefined,
    members: occupied,
    capacity,
    availableSeats: free,
    isOwn,
    joinable,
    openToMe: access.lit,
    closedReason: access.reason ?? undefined,
    fullReason: free === 0 && !isOwn ? "No seats available" : undefined,
    occupants: table.members.map((m) => ({
      id: m.member_id,
      schoolGroupId: m.school_group_id,
      major: m.major,
      currentCourse: m.course,
      studyModeLevel: m.study_mode_level,
      social: m.open_to_connect,
      nickname: m.nickname,
      status: m.status,
      partnerPreference: m.partner_preference,
      isMe: m.is_me,
    })),
  };
}

export function floorFreeSeats(tables: ServerTable[], floor: number) {
  return tables.filter((t) => t.floor === floor).reduce((sum, t) => sum + tableOccupancy(t).free, 0);
}

// ---------------------------------------------------------------------------
// Time (always derived from persisted server timestamps)
// ---------------------------------------------------------------------------
/** Offset to add to Date.now() to approximate server time. */
export function clockOffset(serverNowIso: string, requestStartedAt: number, responseAt: number) {
  const midpoint = (requestStartedAt + responseAt) / 2;
  return Date.parse(serverNowIso) - midpoint;
}

export function reservationRemainingMs(expiresAtIso: string, nowMs: number, offsetMs: number) {
  // Clamp to the hold length so clock jitter never shows more than 3:00.
  return Math.min(RESERVATION_MS, Math.max(0, Date.parse(expiresAtIso) - (nowMs + offsetMs)));
}

export function elapsedStudyMs(arrivedAtIso: string | null, nowMs: number, offsetMs: number) {
  if (!arrivedAtIso) return 0;
  return Math.max(0, nowMs + offsetMs - Date.parse(arrivedAtIso));
}

export function completedHours(arrivedAtIso: string | null, nowMs: number, offsetMs: number) {
  return completedIntervals(arrivedAtIso, nowMs, offsetMs, 60);
}

/** Number of full reminder intervals (in minutes) studied so far. */
export function completedIntervals(arrivedAtIso: string | null, nowMs: number, offsetMs: number, minutes: number) {
  return Math.floor(elapsedStudyMs(arrivedAtIso, nowMs, offsetMs) / (Math.max(1, minutes) * 60_000));
}

export function formatCountdown(ms: number) {
  const total = Math.ceil(Math.max(0, ms) / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

export function formatDuration(seconds: number) {
  const s = Math.max(0, Math.floor(seconds));
  if (s >= 3600) return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
  if (s >= 60) return `${Math.floor(s / 60)}m ${s % 60}s`;
  return `${s}s`;
}

// ---------------------------------------------------------------------------
// Study reminders every N mins (in-app while open; Web Push covers the lock screen)
// ---------------------------------------------------------------------------
export const REMINDER_DEFAULT_MINUTES = 60;
export const REMINDER_MIN_MINUTES = 1;
export const REMINDER_MAX_MINUTES = 240;

export function reminderMinutes(profile: MyState["profile"] | undefined) {
  return profile?.reminder_interval_minutes ?? REMINDER_DEFAULT_MINUTES;
}

export function reminderIntervalError(minutes: number) {
  return Number.isInteger(minutes) && minutes >= REMINDER_MIN_MINUTES && minutes <= REMINDER_MAX_MINUTES
    ? null : `Choose a whole number of mins from ${REMINDER_MIN_MINUTES} to ${REMINDER_MAX_MINUTES}.`;
}

/** Same wording as the lock-screen push (supabase/functions/hourly-reminders). */
export function reminderMessage(index: number, minutes: number) {
  return `You’ve studied for ${index * minutes} mins. Your seat is still yours.`;
}

/** Returns the interval index to announce, or null. Announces only the latest one, never a backlog. */
export function inAppReminderHour(hours: number, lastAnnounced: number) {
  return hours >= 1 && hours > lastAnnounced ? hours : null;
}

// ---------------------------------------------------------------------------
// Offline "End study" (one pending end per specific session)
// ---------------------------------------------------------------------------
export type PendingEnd = {
  membershipId: string;
  requestId: string;
  endedAt: string; // the user's intent time (server-clock estimate)
  createdAt: string;
  arrivedAt: string | null;
  area: string;
  floor: number;
  schoolGroupId: string;
  major: string;
};

/** A pending end never applies to a different (newer) session. */
export function pendingEndAppliesTo(pending: PendingEnd | null, membership: Pick<Membership, "id"> | null) {
  return !!pending && !!membership && pending.membershipId === membership.id;
}

/** Server outcomes after which the pending end can be dropped. */
export function pendingEndSettled(result: { ok: boolean; code?: string }) {
  return result.ok || result.code === "not_found";
}

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------
const MESSAGES: Record<string, string> = {
  table_full: "That table just filled up. Your current seat (if any) is unchanged.",
  table_not_found: "That table isn’t open on Lamplight.",
  already_has_seat: "You already hold a seat. Return to it, or swap from the map while studying.",
  profile_required: "Choose a nickname first.",
  preferences_required: "Visit the front desk to confirm your preferences first.",
  reservation_expired: "Your held seat was released after 3 minutes. Pick a table again when you’re ready.",
  membership_ended: "That session already ended.",
  invalid_interval: "Choose a whole number of mins from 1 to 240.",
  invalid_nickname: "Nicknames are 1–24 characters, without an @.",
  invalid_preferences: "Some preferences look invalid. Please check them again.",
  not_found: "That session couldn’t be found. It may have ended on another device.",
  offline: "You’re offline. This needs a connection so the library can confirm it.",
  network: "We couldn’t reach Lamplight. Your seat and timer are unchanged — try again.",
  invalid_phone: "Phone numbers can use digits, spaces, + ( ) - and . (5–30 characters).",
  invalid_email: "That email address doesn’t look right.",
  avatar_upload: "We couldn’t upload that photo. Please try again.",
  avatar_not_found: "That photo didn’t finish uploading. Please try again.",
  avatar_unreadable: "That file couldn’t be opened as a photo. Try a JPEG or PNG.",
};

export function messageFor(code: string | undefined) {
  return (code && MESSAGES[code]) || "Something went wrong. Please try again.";
}

// ---------------------------------------------------------------------------
// Username + password accounts
// ---------------------------------------------------------------------------
// Supabase Auth needs an email-shaped identifier, so a username maps to a
// placeholder address on a reserved, non-deliverable domain (RFC 2606 .invalid).
// It is never shown to anyone and never receives mail.
export const ACCOUNT_DOMAIN = "users.lamplight.invalid";
export const USERNAME_PATTERN = /^[a-z][a-z0-9_]{2,19}$/;
export const MIN_PASSWORD_LENGTH = 8;

export function normalizeUsername(raw: string) {
  return raw.normalize("NFKC").trim().toLowerCase();
}

export function usernameError(raw: string): string | null {
  const name = normalizeUsername(raw);
  if (!USERNAME_PATTERN.test(name)) return "Usernames are 3–20 characters: letters, numbers or _, starting with a letter.";
  return null;
}

export function passwordError(password: string): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) return `Passwords need at least ${MIN_PASSWORD_LENGTH} characters.`;
  if (password.length > 72) return "Passwords can be at most 72 characters.";
  return null;
}

export function usernameToAuthEmail(raw: string) {
  return `${normalizeUsername(raw)}@${ACCOUNT_DOMAIN}`;
}

export function authEmailToUsername(email: string | null | undefined) {
  if (!email) return null;
  const suffix = `@${ACCOUNT_DOMAIN}`;
  return email.toLowerCase().endsWith(suffix) ? email.slice(0, -suffix.length) : null;
}

export function authErrorMessage(message: string | null | undefined): string {
  const m = message ?? "";
  if (/already registered|already exists|user_already_exists/i.test(m)) return "That username is taken. Try another, or sign in.";
  if (/invalid login credentials|invalid_credentials/i.test(m)) return "Username or password is incorrect.";
  if (/password/i.test(m) && /(weak|short|least|characters)/i.test(m)) return `Passwords need at least ${MIN_PASSWORD_LENGTH} characters.`;
  if (/rate|too many|seconds/i.test(m)) return "Too many attempts. Please wait a minute and try again.";
  if (/signups not allowed|signup.*disabled/i.test(m)) return "New accounts are closed right now.";
  if (/fetch|network|load failed/i.test(m)) return messageFor("network");
  return "Something went wrong. Please try again.";
}
