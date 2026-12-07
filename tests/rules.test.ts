// Attribution: Written with Claude Code (Anthropic, Claude Opus) under Jianyao Luo's direction,
// review and testing; changes with Claude Code (Anthropic) under teammate Wenqing Zhao's
// (csmasteruu) direction (uu-dev branch, PR #1). See ATTRIBUTIONS.md.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import * as rules from "../src/lib/rules.ts";
import * as data from "../src/data.ts";
import * as session from "../src/session.ts";
import { FISHER_TABLES, FISHER_LIBRARY, tableCapacity } from "../src/places.ts";
import { TABLE_POSITIONS } from "../src/fisher.ts";

const member = (over: Partial<rules.PublicMember> = {}): rules.PublicMember => ({
  member_id: crypto.randomUUID(), nickname: "Ada", school_group_id: "engineering", major: "Computer Science",
  course: "CIS 1200", lamp_color: "#5A9FF0", study_mode_level: 2, partner_preference: "multiple",
  open_to_connect: true, status: "arrived", is_me: false, ...over,
});
const table = (members: rules.PublicMember[], capacity = 4): rules.ServerTable => ({
  id: "fisher-1-0", floor: 1, position_index: 0, area: "Apse", x: 10, y: 20, capacity, group_id: members.length ? "g" : null, members,
});

test("production code has no simulated world, demo users or extra libraries", () => {
  assert.equal("createWorld" in session, false);
  assert.equal("worldReducer" in session, false);
  assert.equal("getPlaces" in data, false);
  assert.deepEqual(data.LIBRARIES, ["Fisher Fine Arts Library"]);
  for (const file of ["src/App.tsx", "src/StudyScreens.tsx"]) {
    const src = readFileSync(file, "utf8");
    assert.ok(!/DemoControls|EXPLORE_AS_VISITOR|createWorld|Van Pelt|Biotech/.test(src), file);
  }
});

test("fixed Fisher tables follow artwork positions; each furniture type has one capacity", () => {
  assert.equal(FISHER_LIBRARY.id, "fisher");
  const total = Object.values(TABLE_POSITIONS).reduce((n, p) => n + p.length, 0);
  assert.equal(FISHER_TABLES.length, total);
  assert.equal(new Set(FISHER_TABLES.map((t) => t.id)).size, total);
  for (const floor of [0, 1, 2, 3, 4]) {
    const ts = FISHER_TABLES.filter((t) => t.floor === floor);
    assert.deepEqual(ts.map(({ x, y, area, type }) => ({ x, y, area, type })), TABLE_POSITIONS[floor].map(({ x, y, area, type }) => ({ x, y, area, type })));
  }
  for (const t of FISHER_TABLES) {
    if (t.type === "long") assert.ok(t.capacity >= 5 && t.capacity <= 8, `${t.id}: long tables use their drawn chair count`);
    else assert.equal(t.capacity, tableCapacity(t.type), `${t.id}: one capacity per furniture type`);
  }
  assert.deepEqual([tableCapacity("carrel"), tableCapacity("desk"), tableCapacity("small")], [1, 2, 4]);
  const count = (type: string) => FISHER_TABLES.filter((t) => t.type === type).length;
  assert.deepEqual([count("carrel"), count("desk"), count("small"), count("long")], [30, 22, 30, 21]);
  const seats = (id: string) => FISHER_TABLES.find((t) => t.id === id)!.capacity;
  assert.deepEqual(["fisher-0-12", "fisher-1-6", "fisher-3-0", "fisher-3-3", "fisher-3-17", "fisher-4-0"].map(seats), [6, 7, 5, 7, 7, 8], "chairs drawn in the artwork");
  const capacities = readFileSync("supabase/migrations/20261202000100_fisher_tables_by_furniture.sql", "utf8");
  for (const t of FISHER_TABLES) assert.ok(capacities.includes(`('${t.id}', 'fisher', ${t.floor}, ${t.positionIndex}, `) && capacities.includes(`, ${t.capacity})`), `tables migration has ${t.id}`);
  const seed = readFileSync("supabase/migrations/20261130000300_seed_fisher.sql", "utf8");
  assert.ok(!/group_members|profiles/.test(seed.replace(/--.*$/gm, "")), "seed contains places only, never members");
});

test("partner preference keeps its three meanings and is never a hard cap", () => {
  assert.equal(rules.partnerPreferenceFromSize(1), "solo");
  assert.equal(rules.partnerPreferenceFromSize(2), "one");
  assert.equal(rules.partnerPreferenceFromSize(4), "multiple");
  assert.equal(rules.partnerLimit("solo"), 1);
  assert.equal(rules.partnerLimit("one"), 2);
  assert.equal(rules.partnerLimit("multiple"), Infinity, "internal default 4 is not a six-seat limit");
  for (const p of ["solo", "one", "multiple"] as const) assert.equal(rules.partnerPreferenceFromSize(rules.sizeFromPartnerPreference(p)), p);
});

const opts = (myPreference: rules.PartnerPreference = "multiple") => ({ canAct: true, ownTableId: null, myPreference });

const access = (members: ReturnType<typeof member>[], mine: "solo" | "one" | "multiple", capacity = 4) => rules.tableAccess(table(members, capacity), mine);

test("empty tables are lit for everyone; only full tables block joining", () => {
  for (const mine of ["solo", "one", "multiple"] as const) {
    assert.deepEqual(access([], mine), { lit: true, joinable: true, reason: null, notice: null }, mine);
    const full = access([member(), member(), member(), member()], mine);
    assert.equal(full.lit, false); assert.equal(full.joinable, false); assert.equal(full.reason, "No seats available");
  }
  const full = rules.tableToPlace(table([member(), member(), member(), member()]), opts());
  assert.equal(full.joinable, false); assert.equal(full.openToMe, false); assert.equal(full.fullReason, "No seats available");
  const six = rules.tableToPlace(table([1, 2, 3, 4, 5].map(() => member()), 6), opts());
  assert.equal(six.joinable, true, "five people at a six-seat table still leaves a seat");
});

test("study company never blocks a free seat: dark tables stay joinable with a reminder", () => {
  for (const mine of ["solo", "one", "multiple"] as const) for (const other of ["solo", "one", "multiple"] as const) {
    const a = access([member({ partner_preference: other })], mine);
    assert.equal(a.joinable, true, `${mine} joining ${other}`);
    assert.equal(a.lit, a.notice === null, "dark exactly when there is a reminder");
  }
  const place = rules.tableToPlace(table([member({ partner_preference: "solo" })]), opts("multiple"));
  assert.equal(place.joinable, true); assert.equal(place.openToMe, false); assert.equal(place.kind, "partner");
});

test("Multiple study partners joining a pair that wants one partner: dark, reminder names who wants fewer", () => {
  const a = access([member({ nickname: "Mei", partner_preference: "one" })], "multiple", 6);
  assert.equal(a.lit, false); assert.equal(a.joinable, true);
  assert.equal(a.notice!.kind, "others_want_fewer");
  assert.equal(a.notice!.title, "Someone here prefers a smaller study group");
  assert.deepEqual(a.notice!.lines, ["Mei chose “One study partner”."]);
  const mixed = access([member(), member({ nickname: "Kai", partner_preference: "one" })], "multiple", 6);
  assert.deepEqual(mixed.notice!.lines, ["Kai chose “One study partner”."], "only the people who want fewer are named");
  assert.equal(access([member(), member(), member()], "multiple", 6).lit, true);
});

test("Just me at a table: others are reminded first, ahead of their own preference", () => {
  const a = access([member({ nickname: "Ada", partner_preference: "solo" })], "multiple");
  assert.equal(a.notice!.kind, "others_want_fewer"); assert.match(a.notice!.lines[0], /Ada chose “Just me”/);
  const mine = access([member()], "solo");
  assert.equal(mine.notice!.kind, "you_want_fewer"); assert.equal(mine.notice!.lines[0], "You chose “Just me”, and 1 person is already here.");
});

test("One study partner: lit only with exactly one person who also wants one", () => {
  assert.equal(access([member({ partner_preference: "one" })], "one").lit, true);
  assert.equal(access([member({ partner_preference: "one", status: "reserved" })], "one").lit, true, "on-the-way members count");
  const grow = access([member({ nickname: "Bo", partner_preference: "multiple" })], "one");
  assert.equal(grow.notice!.kind, "may_grow"); assert.equal(grow.notice!.title, "This table may grow");
  const pair = access([member({ partner_preference: "one" }), member({ partner_preference: "one" })], "one");
  assert.equal(pair.notice!.kind, "others_want_fewer", "a third person exceeds the pair's wish");
  const busy = access([member(), member()], "one");
  assert.equal(busy.notice!.kind, "you_want_fewer"); assert.match(busy.notice!.lines[0], /2 people are already here/);
});

test("major and discussion level never change lighting or reminders", () => {
  const base = table([member({ partner_preference: "multiple" })]);
  const different = table([member({ partner_preference: "multiple", study_mode_level: 5, school_group_id: "law", major: "Law" })]);
  for (const mine of ["solo", "one", "multiple"] as const) assert.deepEqual(rules.tableAccess(base, mine), rules.tableAccess(different, mine));
  assert.equal(rules.hasSoloMember(table([member({ partner_preference: "solo" })]).members), true);
});

test("being offline disables the join button but does not darken a lit table", () => {
  const t = table([member()]);
  const offline = rules.tableToPlace(t, { ...opts(), canAct: false });
  assert.equal(offline.joinable, false); assert.equal(offline.openToMe, true);
  const own = rules.tableToPlace(table([member({ partner_preference: "solo", is_me: true })]), { ...opts("solo"), ownTableId: t.id });
  assert.equal(own.openToMe, true, "your own table stays lit"); assert.equal(own.joinable, false);
});

test("reserved (on the way) members hold a seat", () => {
  const t = table([member({ status: "reserved" }), member()]);
  assert.deepEqual(rules.tableOccupancy(t), { occupied: 2, capacity: 4, free: 2 });
  assert.equal(rules.floorFreeSeats([t, { ...table([]), id: "x", capacity: 6 }], 1), 8);
});

test("crowding notice is per person and non-blocking", () => {
  const members = [member({ partner_preference: "one" }), member({ partner_preference: "multiple" })];
  assert.equal(rules.crowdingWarning(members, 3), true);
  assert.equal(rules.crowdingWarning([member({ partner_preference: "one" })], 2), false);
  assert.equal(rules.crowdingWarning([member({ partner_preference: "solo", is_me: true })], 2), false, "own preference is not a notice about others");
  assert.equal(rules.CROWDING_NOTICE, "Some people at this table prefer fewer study partners.");
  assert.match(rules.AVAILABILITY_NOTICE, /not live seat sensors/);
  assert.match(rules.DISCLOSURE_NOTICE, /profile photo/);
  assert.match(rules.DISCLOSURE_NOTICE, /contact details go only to people you study with/);
});

test("every member keeps an individual lamp on the details list", () => {
  const place = rules.tableToPlace(table([member({ school_group_id: "law", major: "" }), member({ school_group_id: "business", major: "Finance" })]), opts());
  assert.equal(place.occupants!.length, 2);
  assert.notEqual(data.academicLampColor(place.occupants![0].schoolGroupId, place.occupants![0].major), data.academicLampColor(place.occupants![1].schoolGroupId, place.occupants![1].major));
});

test("offline or own table disables joining in the UI (server still decides)", () => {
  const t = table([member()]);
  assert.equal(rules.tableToPlace(t, { ...opts(), canAct: false }).joinable, false);
  assert.equal(rules.tableToPlace(t, { ...opts(), ownTableId: t.id }).joinable, false);
});

test("preferences round-trip to the stored payload with the existing color and brightness rules", () => {
  const prefs = { ...session.defaultPreferences(), schoolGroupId: "engineering", major: " Comp Sci ", currentCourse: "CIS 1200", studyModeLevel: 4, maxGroupSize: 2, social: false };
  const payload = rules.preferencesToPayload(prefs);
  assert.equal(payload.p_major, "Comp Sci");
  assert.equal(payload.p_lamp_color, data.academicLampColor("engineering", "Computer Science"));
  assert.equal(payload.p_partner_preference, "one");
  assert.equal(payload.p_open_to_connect, false);
  assert.match(payload.p_lamp_color, /^(#[0-9A-Fa-f]{6}|hsl\(\d{1,3} \d{1,3}% \d{1,3}%\))$/, "matches the DB check constraint");
  assert.equal(rules.preferencesToPayload({ ...prefs, schoolGroupId: "", major: "" }).p_lamp_color, rules.DEFAULT_LAMP_COLOR);
  const back = rules.versionToPreferences({ id: "v", created_at: "", adopted_from: null, study_mode_level: 4, school_group_id: "engineering", major: "Comp Sci", course: "CIS 1200", lamp_color: payload.p_lamp_color, partner_preference: "one", open_to_connect: false }, data.LIBRARIES[0]);
  assert.equal(back.maxGroupSize, 2); assert.equal(back.mode, 3); assert.equal(back.social, false);
  // Every school/major color the client can produce passes the DB format check.
  for (const s of data.SCHOOLS) for (const m of ["", "Computer Science", "Unknown program"])
    assert.match(rules.lampColorFor(s.id, m), /^(#[0-9A-Fa-f]{6}|hsl\(\d{1,3} \d{1,3}% \d{1,3}%\))$/);
});

test("timers derive from persisted server timestamps with a clock offset", () => {
  const arrived = "2026-11-30T10:00:00.000Z";
  const offset = rules.clockOffset("2026-11-30T11:00:00.000Z", Date.parse("2026-11-30T10:59:59.000Z"), Date.parse("2026-11-30T10:59:59.000Z"));
  assert.equal(offset, 1000);
  assert.equal(rules.elapsedStudyMs(arrived, Date.parse("2026-11-30T11:30:00.000Z"), 0), 90 * 60_000);
  assert.equal(rules.completedHours(arrived, Date.parse("2026-11-30T12:59:59.000Z"), 0), 2);
  assert.equal(rules.elapsedStudyMs(null, Date.now(), 0), 0);
  assert.equal(rules.reservationRemainingMs("2026-11-30T10:03:00.000Z", Date.parse("2026-11-30T10:01:30.000Z"), 0), 90_000);
  assert.equal(rules.reservationRemainingMs("2026-11-30T10:03:00.000Z", Date.parse("2026-11-30T10:04:00.000Z"), 0), 0);
  assert.equal(rules.formatCountdown(179_001), "3:00");
  assert.equal(rules.formatCountdown(61_000), "1:01");
  assert.equal(rules.formatDuration(3725), "1h 2m");
  assert.equal(session.formatStudyDuration(3661000), "01:01:01");
  assert.equal(session.formatStudyDuration(-1), "00:00:00");
});

test("reminder intervals are chosen in mins", () => {
  const arrived = "2026-11-30T10:00:00.000Z";
  assert.equal(rules.completedIntervals(arrived, Date.parse("2026-11-30T10:44:59.000Z"), 0, 15), 2);
  assert.equal(rules.completedIntervals(arrived, Date.parse("2026-11-30T10:45:00.000Z"), 0, 15), 3);
  assert.equal(rules.reminderMinutes(null), 60, "default is 60 mins");
  assert.equal(rules.reminderMinutes({ nickname: "a", reminders_enabled: true, reminder_interval_minutes: 25 }), 25);
  assert.equal(rules.reminderMessage(3, 15), "You’ve studied for 45 mins. Your seat is still yours.");
  assert.equal(rules.reminderIntervalError(1), null);
  assert.equal(rules.reminderIntervalError(240), null);
  assert.notEqual(rules.reminderIntervalError(0), null);
  assert.notEqual(rules.reminderIntervalError(241), null);
  assert.notEqual(rules.reminderIntervalError(12.5), null);
});

test("in-app reminders announce only the latest hour, never a backlog", () => {
  assert.equal(rules.inAppReminderHour(0, 0), null);
  assert.equal(rules.inAppReminderHour(1, 0), 1);
  assert.equal(rules.inAppReminderHour(3, 0), 3, "reopening after 3h announces once, not 1,2,3");
  assert.equal(rules.inAppReminderHour(3, 3), null);
});

test("a pending offline end applies only to its own session", () => {
  const pending: rules.PendingEnd = { membershipId: "old", requestId: "r", endedAt: "", createdAt: "", arrivedAt: null, area: "", floor: 1, schoolGroupId: "", major: "" };
  assert.equal(rules.pendingEndAppliesTo(pending, { id: "old" }), true);
  assert.equal(rules.pendingEndAppliesTo(pending, { id: "new" }), false);
  assert.equal(rules.pendingEndSettled({ ok: true, code: "already_ended" }), true);
  assert.equal(rules.pendingEndSettled({ ok: false, code: "not_found" }), true);
  assert.equal(rules.pendingEndSettled({ ok: false, code: "network" }), false);
});

test("every server error code has a friendly message", () => {
  for (const code of ["table_full", "already_has_seat", "reservation_expired", "preferences_required", "offline", "network"])
    assert.notEqual(rules.messageFor(code), rules.messageFor("???"));
});

test("usernames map to private placeholder logins and are validated", () => {
  assert.equal(rules.normalizeUsername("  Wren_42 "), "wren_42");
  assert.equal(rules.usernameToAuthEmail("Wren_42"), "wren_42@users.lamplight.invalid");
  assert.equal(rules.authEmailToUsername("wren_42@users.lamplight.invalid"), "wren_42");
  assert.equal(rules.authEmailToUsername("someone@gmail.com"), null);
  for (const ok of ["abc", "wren_42", "a".repeat(20)]) assert.equal(rules.usernameError(ok), null, ok);
  for (const bad of ["ab", "1abc", "has space", "a@b", "a".repeat(21), "wren-42", ""]) assert.notEqual(rules.usernameError(bad), null, bad);
  assert.notEqual(rules.passwordError("short"), null);
  assert.equal(rules.passwordError("long enough"), null);
  assert.match(rules.authErrorMessage("User already registered"), /taken/);
  assert.match(rules.authErrorMessage("Invalid login credentials"), /incorrect/);
  assert.doesNotMatch(rules.authErrorMessage("Invalid login credentials"), /username is taken/);
});

test("contact details: optional, phone and email shapes checked before saving", async () => {
  const { contactError } = await import("../src/lib/rules.ts");
  assert.equal(contactError("", ""), null);
  assert.equal(contactError("+1 (215) 555-0101", "a.b@upenn.edu"), null);
  assert.match(contactError("call me", "") ?? "", /Phone/);
  assert.match(contactError("", "nope") ?? "", /email/);
});
