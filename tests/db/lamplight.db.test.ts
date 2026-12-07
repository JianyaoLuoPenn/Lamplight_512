// Attribution: Written with Claude Code (Anthropic, Claude Opus) under Jianyao Luo's direction,
// review and testing. See ATTRIBUTIONS.md.
// Real-database integration tests. Run against an isolated local stack:
//   supabase start && pnpm test:db
// Uses real Auth users (email OTP), real RPCs, real concurrent transactions.
import assert from "node:assert/strict";
import { before, test } from "node:test";
import { randomUUID } from "node:crypto";
import { admin, anonClient, arrive, call, claim, newUser, PREFS, ready, resetActivity, rid, secondDevice, tableState } from "./helpers.ts";

before(async () => {
  await resetActivity();
});

const ago = (ms: number) => new Date(Date.now() - ms).toISOString();

test("username + password accounts: sign up, wrong password, second device, nickname only, no login id exposure", async () => {
  const a = await newUser("wren", "");
  const state0 = await call(a, "get_my_state");
  assert.equal(state0.profile, null, "first login has no nickname yet");
  assert.equal((await call(a, "set_nickname", { p_nickname: "a@b" })).code, "invalid_nickname");
  assert.equal((await call(a, "set_nickname", { p_nickname: "  Wren  " })).nickname, "Wren");
  // Same username again is refused.
  const dup = await anonClient().auth.signUp({ email: a.email, password: "another-password-1" });
  assert.ok(dup.error || !dup.data.session || dup.data.user?.identities?.length === 0, "duplicate username cannot get a second account");
  // Wrong password fails; right password on a second device restores the same account.
  const wrong = await anonClient().auth.signInWithPassword({ email: a.email, password: "not-the-password" });
  assert.ok(wrong.error);
  const phone2 = await secondDevice(a);
  assert.equal((await call(phone2, "get_my_state")).profile.nickname, "Wren");
  // Password change works and the old password stops working.
  const changed = await phone2.client.auth.updateUser({ password: "brand-new-password-9" });
  assert.equal(changed.error, null);
  assert.ok((await anonClient().auth.signInWithPassword({ email: a.email, password: a.password })).error);
  assert.equal((await anonClient().auth.signInWithPassword({ email: a.email, password: "brand-new-password-9" })).error, null);
  // Public map data never contains the username, the placeholder address or user ids.
  await ready(a);
  const c = await claim(a, "fisher-3-0");
  assert.equal(c.ok, true);
  const other = await newUser("viewer");
  const lib = JSON.stringify(await call(other, "get_library_state", { p_library_id: "fisher" }));
  assert.ok(lib.includes("Wren"));
  assert.ok(!lib.includes(a.username) && !lib.includes("lamplight.invalid"), "no login identifiers in public map data");
  assert.ok(!lib.includes(a.id), "no user ids in public map data");
  await call(a, "end_study", { p_request_id: rid(), p_membership_id: c.membership.id });
});

test("preferences: immutable history, dedupe, adopt creates a new version, private to owner", async () => {
  const a = await newUser("prefA");
  const b = await newUser("prefB");
  const first = await ready(a);
  const same = await ready(a);
  assert.equal(same.created, false, "confirming an unchanged form adds no history entry");
  const second = await ready(a, { p_study_mode_level: 5, p_course: "MATH 2400" });
  assert.notEqual(second.preference.id, first.preference.id);
  const adopted = await call(a, "adopt_preference_version", { p_request_id: rid(), p_version_id: first.preference.id });
  assert.equal(adopted.ok, true);
  assert.notEqual(adopted.preference.id, first.preference.id);
  assert.equal(adopted.preference.adopted_from, first.preference.id);
  assert.equal(adopted.preference.study_mode_level, 2);
  const history = await call(a, "get_preference_history", { p_limit: 50 }) as unknown as any[];
  assert.equal(history.length, 3);
  assert.equal(history.find((h) => h.id === first.preference.id).study_mode_level, 2, "old entry unchanged");
  const state = await call(a, "get_my_state");
  assert.equal(state.latest_preference.id, adopted.preference.id);
  // Retry with the same request id does not create another row.
  const req = rid();
  const r1 = await call(a, "save_preferences", { p_request_id: req, ...PREFS, p_study_mode_level: 4 });
  const r2 = await call(a, "save_preferences", { p_request_id: req, ...PREFS, p_study_mode_level: 4 });
  assert.equal(r1.preference.id, r2.preference.id);
  // Privacy: B sees none of A's history, and cannot adopt it.
  const { data: leaked } = await b.client.from("preference_versions").select("*").eq("user_id", a.id);
  assert.deepEqual(leaked, []);
  assert.equal((await call(b, "adopt_preference_version", { p_request_id: rid(), p_version_id: first.preference.id })).code, "not_found");
  // Direct writes are rejected.
  const { error } = await a.client.from("preference_versions").update({ study_mode_level: 1 }).eq("id", first.preference.id);
  assert.ok(error);
});

test("current session keeps its join-time snapshot when preferences change", async () => {
  const a = await newUser("snap");
  await ready(a, { p_study_mode_level: 1, p_major: "Architecture", p_school_group_id: "design-architecture", p_lamp_color: "#7ACCE0" });
  const c = await claim(a, "fisher-3-1");
  await ready(a, { p_study_mode_level: 5, p_major: "Finance", p_school_group_id: "business", p_lamp_color: "#E5BD63" });
  const t = await tableState(a, "fisher-3-1");
  assert.equal(t.members[0].major, "Architecture");
  assert.equal(t.members[0].study_mode_level, 1);
  assert.equal(t.members[0].lamp_color, "#7ACCE0");
  await call(a, "end_study", { p_request_id: rid(), p_membership_id: c.membership.id });
});

test("three-minute hold: retries keep the deadline, expired holds free the seat before the sweeper runs, arrival vs expiry", async () => {
  const a = await newUser("hold");
  const b = await newUser("holdB");
  await ready(a); await ready(b);
  const req = rid();
  const c = await claim(a, "fisher-3-2", false, req);
  assert.equal(c.ok, true); assert.equal(c.code, "created"); assert.equal(c.membership.status, "reserved");
  const ms = Date.parse(c.membership.reserve_expires_at) - Date.parse(c.server_now);
  assert.ok(Math.abs(ms - 180_000) < 2000, `deadline is 3 minutes from server confirmation (${ms})`);
  const retry = await claim(a, "fisher-3-2", false, req);
  assert.equal(retry.membership.reserve_expires_at, c.membership.reserve_expires_at, "same request id returns the same result");
  const again = await claim(a, "fisher-3-2");
  assert.equal(again.code, "already_here");
  assert.equal(again.membership.reserve_expires_at, c.membership.reserve_expires_at, "a second tap/device never resets the deadline");
  const t0 = await tableState(b, "fisher-3-2");
  assert.equal(t0.members.length, 1); assert.equal(t0.members[0].status, "reserved");

  // Expire it (simulated clock) without running the sweeper.
  await admin.from("group_members").update({ reserve_expires_at: ago(1000) }).eq("id", c.membership.id);
  const t1 = await tableState(b, "fisher-3-2");
  assert.equal(t1.members.length, 0, "expired hold not counted even before cleanup");
  assert.equal((await arrive(a, c.membership.id)).code, "reservation_expired");
  assert.equal((await call(a, "get_my_state")).membership, null);
  // The table is an empty table again; B can start a new group there.
  const cb = await claim(b, "fisher-3-2");
  assert.equal(cb.code, "created");
  // Arrival before the deadline succeeds and is idempotent.
  const ok = await arrive(b, cb.membership.id);
  assert.equal(ok.ok, true); assert.equal(ok.membership.status, "arrived");
  const ok2 = await arrive(b, cb.membership.id);
  assert.equal(ok2.code, "already_arrived");
  assert.equal(ok2.membership.arrived_at, ok.membership.arrived_at);
  await call(b, "end_study", { p_request_id: rid(), p_membership_id: cb.membership.id });
});

test("server sweeper expires abandoned holds and ends empty groups", async () => {
  const a = await newUser("sweep");
  await ready(a);
  const c = await claim(a, "fisher-3-3");
  await admin.from("group_members").update({ reserve_expires_at: ago(1000) }).eq("id", c.membership.id);
  const r = await admin.rpc("run_maintenance");
  assert.equal(r.error, null);
  const { data: m } = await admin.from("group_members").select("status,end_reason").eq("id", c.membership.id).single();
  assert.deepEqual(m, { status: "expired", end_reason: "expired" });
  const { data: g } = await admin.from("study_groups").select("ended_at").eq("id", c.membership.group_id).single();
  assert.ok(g!.ended_at);
  // Clients cannot invoke maintenance.
  assert.equal((await call(a, "run_maintenance")).ok, false);
});

test("concurrent requests for the last seat: exactly one wins", async () => {
  const table = "fisher-1-0"; // four seats
  const sitters = await Promise.all([1, 2, 3].map((i) => newUser(`sit${i}`)));
  for (const s of sitters) { await ready(s); assert.equal((await claim(s, table)).ok, true); }
  const racers = await Promise.all([1, 2, 3, 4, 5, 6].map((i) => newUser(`race${i}`)));
  await Promise.all(racers.map((r) => ready(r)));
  const results = await Promise.all(racers.map((r) => claim(r, table)));
  assert.equal(results.filter((r) => r.ok).length, 1, JSON.stringify(results.map((r) => r.code)));
  assert.ok(results.filter((r) => !r.ok).every((r) => r.code === "table_full"));
  const t = await tableState(sitters[0], table);
  assert.equal(t.members.length, 4);
});

test("concurrent creates on one empty table make one group and never exceed capacity", async () => {
  const table = "fisher-1-1"; // four seats
  const users = await Promise.all([1, 2, 3, 4, 5, 6, 7].map((i) => newUser(`create${i}`)));
  await Promise.all(users.map((u) => ready(u)));
  const results = await Promise.all(users.map((u) => claim(u, table)));
  assert.equal(results.filter((r) => r.ok).length, 4);
  assert.equal(results.filter((r) => r.code === "created").length, 1);
  assert.equal(new Set(results.filter((r) => r.ok).map((r) => r.membership.group_id)).size, 1);
  const { count } = await admin.from("study_groups").select("*", { count: "exact", head: true }).eq("table_id", table).is("ended_at", null);
  assert.equal(count, 1);
});

test("one account on two devices can never hold two seats", async () => {
  const a = await newUser("multi");
  await ready(a);
  const phone2 = await secondDevice(a);
  const [r1, r2] = await Promise.all([claim(a, "fisher-2-0"), claim(phone2, "fisher-2-1")]);
  assert.equal([r1, r2].filter((r) => r.ok).length, 1, JSON.stringify([r1.code, r2.code]));
  assert.equal([r1, r2].find((r) => !r.ok)!.code, "already_has_seat");
  const { count } = await admin.from("group_members").select("*", { count: "exact", head: true }).eq("user_id", a.id).is("ended_at", null);
  assert.equal(count, 1);
  // The second device restores the same state.
  const s2 = await call(phone2, "get_my_state");
  assert.equal(s2.membership.id, (r1.ok ? r1 : r2).membership.id);
  await call(a, "end_study", { p_request_id: rid(), p_membership_id: s2.membership.id });
});

test("Just me does not close the table; others may still join", async () => {
  const solo = await newUser("solo");
  const other = await newUser("joiner");
  await ready(solo, { p_partner_preference: "solo" });
  await ready(other);
  const c = await claim(solo, "fisher-2-2");
  const j = await claim(other, "fisher-2-2");
  assert.equal(j.ok, true);
  const t = await tableState(other, "fisher-2-2");
  assert.equal(t.members.length, 2);
  assert.equal(t.members.find((m: any) => !m.is_me).partner_preference, "solo");
  await call(solo, "end_study", { p_request_id: rid(), p_membership_id: c.membership.id });
  await call(other, "end_study", { p_request_id: rid(), p_membership_id: j.membership.id });
});

test("study log names companions; contact details only when they were open to connecting", async () => {
  const open = await newUser("openA");
  const closed = await newUser("closedB");
  const later = await newUser("laterD");
  const stranger = await newUser("strangerC");
  await ready(open, { p_open_to_connect: true });
  await ready(closed, { p_open_to_connect: false });
  await ready(later);
  await ready(stranger);
  // Contact details: validation, own read-back, no direct table access.
  assert.equal((await call(open, "set_my_contact", { p_phone: "call me", p_email: "" })).code, "invalid_phone");
  assert.equal((await call(open, "set_my_contact", { p_phone: "", p_email: "not-an-email" })).code, "invalid_email");
  assert.equal((await call(open, "set_my_contact", { p_phone: " +1 (215) 555-0101 ", p_email: "Open.A@Example.com" })).ok, true);
  assert.deepEqual(await call(open, "get_my_contact"), { ok: true, phone: "+1 (215) 555-0101", email: "open.a@example.com" });
  assert.equal((await call(closed, "set_my_contact", { p_phone: "215 555 0102", p_email: "closed@example.com" })).ok, true);
  const { data: direct, error: directErr } = await stranger.client.from("contact_cards").select("*");
  assert.ok(directErr || (direct ?? []).length === 0, "contact_cards is not readable directly");

  // open + closed study together; open leaves; later arrives after that.
  const a = await claim(open, "fisher-1-6"); await arrive(open, a.membership.id);
  const b = await claim(closed, "fisher-1-6"); await arrive(closed, b.membership.id);
  await call(open, "end_study", { p_request_id: rid(), p_membership_id: a.membership.id });
  const d = await claim(later, "fisher-1-6"); await arrive(later, d.membership.id);
  await call(closed, "end_study", { p_request_id: rid(), p_membership_id: b.membership.id });
  await call(later, "end_study", { p_request_id: rid(), p_membership_id: d.membership.id });

  const openLog = await call(open, "get_study_records", { p_limit: 5 }) as unknown as any[];
  assert.deepEqual(openLog[0].companions.map((c: any) => c.nickname), ["closedB"], "only people seated at the same time");
  const closedLog = await call(closed, "get_study_records", { p_limit: 5 }) as unknown as any[];
  assert.deepEqual(closedLog[0].companions.map((c: any) => c.nickname).sort(), ["laterD", "openA"]);
  const raw = JSON.stringify(closedLog);
  assert.ok(!raw.includes(open.id) && !raw.includes("555-0101") && !raw.includes(open.username), "log carries no ids or contact details");

  // Closed person's card: name, no contact details, even though they saved some.
  const closedCard = await call(open, "get_companion_card", { p_member_id: openLog[0].companions[0].member_id });
  assert.equal(closedCard.card.nickname, "closedB");
  assert.equal(closedCard.card.open_to_connect, false);
  assert.equal(closedCard.card.phone, "");
  assert.equal(closedCard.card.email, "");
  // Open person's card shows their details to someone who studied with them.
  const openMember = closedLog[0].companions.find((c: any) => c.nickname === "openA").member_id;
  const openCard = await call(closed, "get_companion_card", { p_member_id: openMember });
  assert.equal(openCard.card.open_to_connect, true);
  assert.equal(openCard.card.phone, "+1 (215) 555-0101");
  assert.equal(openCard.card.email, "open.a@example.com");
  // Never overlapped, or never at the table: not found.
  assert.equal((await call(open, "get_companion_card", { p_member_id: d.membership.id })).code, "not_found");
  assert.equal((await call(stranger, "get_companion_card", { p_member_id: openMember })).code, "not_found");
  assert.equal((await call(open, "get_companion_card", { p_member_id: a.membership.id })).code, "not_found", "not your own card");
  // Clearing both fields removes the details everywhere.
  assert.equal((await call(open, "set_my_contact", { p_phone: "", p_email: "" })).ok, true);
  const cleared = await call(closed, "get_companion_card", { p_member_id: openMember });
  assert.equal(cleared.card.open_to_connect, true);
  assert.equal(cleared.card.phone + cleared.card.email, "");
});

test("profile photos: own uploads only, shown to table members, removable", async () => {
  const a = await newUser("photoA");
  const b = await newUser("photoB");
  await ready(a); await ready(b);
  const jpeg = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 0xff, 0xd9])], { type: "image/jpeg" });
  const name = () => `${randomUUID().replace(/-/g, "")}.jpg`;
  const fileA = name();
  assert.equal((await a.client.storage.from("avatars").upload(fileA, jpeg, { contentType: "image/jpeg" })).error, null);
  // Bad names and other types are refused.
  assert.ok((await a.client.storage.from("avatars").upload(`${a.id}/x.jpg`, jpeg, { contentType: "image/jpeg" })).error);
  assert.ok((await a.client.storage.from("avatars").upload(name(), new Blob(["<svg/>"], { type: "image/svg+xml" }), { contentType: "image/svg+xml" })).error);
  // B cannot point their profile at A's file, nor delete it.
  assert.equal((await call(b, "set_avatar", { p_path: fileA })).code, "avatar_not_found");
  await b.client.storage.from("avatars").remove([fileA]);
  const set = await call(a, "set_avatar", { p_path: fileA });
  assert.equal(set.ok, true);
  assert.equal(set.previous, null);
  assert.equal((await call(a, "get_my_state")).profile.avatar_path, fileA, "file still there after B's delete attempt");
  // The public URL serves it.
  const res = await fetch(a.client.storage.from("avatars").getPublicUrl(fileA).data.publicUrl);
  assert.equal(res.status, 200);
  // Table members see A's photo.
  const c = await claim(a, "fisher-1-8");
  const t = await tableState(b, "fisher-1-8");
  assert.equal(t.members[0].avatar_path, fileA);
  // Stray uploads are capped.
  const strays = [name(), name(), name()];
  for (const f of strays) assert.equal((await a.client.storage.from("avatars").upload(f, jpeg, { contentType: "image/jpeg" })).error, null);
  assert.ok((await a.client.storage.from("avatars").upload(name(), jpeg, { contentType: "image/jpeg" })).error, "fourth stray upload refused");
  await a.client.storage.from("avatars").remove(strays);
  // Replace, then remove: previous path is returned so the app can delete it.
  const fileA2 = name();
  assert.equal((await a.client.storage.from("avatars").upload(fileA2, jpeg, { contentType: "image/jpeg" })).error, null);
  assert.equal((await call(a, "set_avatar", { p_path: fileA2 })).previous, fileA);
  assert.equal((await a.client.storage.from("avatars").remove([fileA])).error, null);
  const cleared = await call(a, "set_avatar", { p_path: null });
  assert.equal(cleared.previous, fileA2);
  assert.equal((await call(a, "get_my_state")).profile.avatar_path, null);
  await a.client.storage.from("avatars").remove([fileA2]);
  await call(a, "end_study", { p_request_id: rid(), p_membership_id: c.membership.id });
});

test("swap: failure keeps the old seat and timer; success records, re-holds and leaves others intact", async () => {
  const a = await newUser("swapA");
  const mate = await newUser("swapMate");
  await ready(a); await ready(mate);
  const c = await claim(a, "fisher-2-3");
  const arrived = await arrive(a, c.membership.id);
  const m = await claim(mate, "fisher-2-3");
  const mateArrived = await arrive(mate, m.membership.id);
  // Fill a four-seat target (small table).
  const full = "fisher-1-3";
  const fillers = await Promise.all([1, 2, 3, 4].map((i) => newUser(`fill${i}`)));
  for (const f of fillers) { await ready(f); await claim(f, full); }
  const fail = await claim(a, full, true);
  assert.equal(fail.code, "table_full");
  let mine = (await call(a, "get_my_state")).membership;
  assert.equal(mine.id, c.membership.id); assert.equal(mine.status, "arrived");
  assert.equal(mine.arrived_at, arrived.membership.arrived_at, "timer unchanged");
  assert.equal((await call(a, "get_study_records")).length ?? 0, 0);
  // Without allow_swap a second seat is refused.
  assert.equal((await claim(a, "fisher-2-6")).code, "already_has_seat");
  // Successful swap.
  await admin.from("group_members").update({ arrived_at: ago(10 * 60_000) }).eq("id", c.membership.id);
  const ok = await claim(a, "fisher-2-6", true);
  assert.equal(ok.ok, true);
  assert.equal(ok.membership.status, "reserved", "new table starts a fresh 3-minute hold");
  assert.ok(ok.swapped_record_id);
  const records = await call(a, "get_study_records") as unknown as any[];
  assert.equal(records.length, 1);
  assert.equal(records[0].end_reason, "swapped");
  assert.ok(records[0].duration_seconds >= 599);
  // The mate keeps their seat, group and clock.
  const mateState = (await call(mate, "get_my_state")).membership;
  assert.equal(mateState.id, m.membership.id);
  assert.equal(mateState.arrived_at, mateArrived.membership.arrived_at);
  assert.equal(mateState.members.length, 1);
  await call(a, "end_study", { p_request_id: rid(), p_membership_id: ok.membership.id });
  await call(mate, "end_study", { p_request_id: rid(), p_membership_id: m.membership.id });
});

test("last member leaving ends the group; remaining members keep their timers", async () => {
  const a = await newUser("lastA");
  const b = await newUser("lastB");
  await ready(a); await ready(b);
  const ca = await claim(a, "fisher-4-0");
  const aa = await arrive(a, ca.membership.id);
  const cb = await claim(b, "fisher-4-0");
  await arrive(b, cb.membership.id);
  await call(b, "end_study", { p_request_id: rid(), p_membership_id: cb.membership.id });
  const still = (await call(a, "get_my_state")).membership;
  assert.equal(still.arrived_at, aa.membership.arrived_at, "creator leaving or others leaving never resets timers");
  assert.equal(still.members.length, 1);
  const ended = await call(a, "end_study", { p_request_id: rid(), p_membership_id: ca.membership.id });
  assert.equal(ended.code, "ended");
  const t = await tableState(b, "fisher-4-0");
  assert.equal(t.group_id, null); assert.equal(t.members.length, 0);
});

test("offline end: idempotent, clamps the intent time, and an old request never ends a newer session", async () => {
  const a = await newUser("offline");
  await ready(a);
  const c = await claim(a, "fisher-4-1");
  await arrive(a, c.membership.id);
  await admin.from("group_members").update({ arrived_at: ago(60 * 60_000) }).eq("id", c.membership.id);
  const intent = ago(30 * 60_000);
  const req = rid();
  const e1 = await call(a, "end_study", { p_request_id: req, p_membership_id: c.membership.id, p_ended_at: intent });
  assert.equal(e1.code, "ended");
  assert.ok(Math.abs(e1.record.duration_seconds - 1800) <= 2, "duration uses the user's end intent");
  assert.equal(Date.parse(e1.record.end_requested_at), Date.parse(intent));
  assert.ok(Date.parse(e1.record.synced_at) > Date.parse(intent), "sync time recorded separately");
  const e2 = await call(a, "end_study", { p_request_id: req, p_membership_id: c.membership.id, p_ended_at: intent });
  assert.deepEqual(e2, e1, "retry returns the same result");
  // New session on another table, then a stale end for the OLD session arrives.
  const n = await claim(a, "fisher-4-2");
  await arrive(a, n.membership.id);
  const stale = await call(a, "end_study", { p_request_id: rid(), p_membership_id: c.membership.id, p_ended_at: intent });
  assert.equal(stale.code, "already_ended");
  const now = (await call(a, "get_my_state")).membership;
  assert.equal(now.id, n.membership.id); assert.equal(now.status, "arrived");
  // A future timestamp is clamped to server now; a time before arrival is clamped to arrival.
  const f = await call(a, "end_study", { p_request_id: rid(), p_membership_id: n.membership.id, p_ended_at: new Date(Date.now() + 3_600_000).toISOString() });
  assert.ok(f.record.duration_seconds < 30);
  const records = await call(a, "get_study_records") as unknown as any[];
  assert.equal(records.length, 2, "no duplicate records");
});

test("RLS: no reading others' private data, no direct writes that bypass RPCs", async () => {
  const a = await newUser("rlsA");
  const b = await newUser("rlsB");
  await ready(a); await ready(b);
  const c = await claim(a, "fisher-4-3");
  await arrive(a, c.membership.id);
  await call(a, "upsert_push_subscription", { p_endpoint: "https://push.example.test/a", p_p256dh: "k", p_auth: "s" });
  await call(a, "end_study", { p_request_id: rid(), p_membership_id: c.membership.id });
  for (const table of ["profiles", "preference_versions", "group_members", "study_records", "push_subscriptions"]) {
    const { data } = await b.client.from(table).select("*").eq("user_id", a.id);
    assert.deepEqual(data ?? [], [], `${table} hidden from other users`);
  }
  for (const table of ["study_groups", "reminder_deliveries"]) {
    const { data } = await b.client.from(table).select("*");
    assert.deepEqual(data ?? [], [], `${table} has no client read access`);
  }
  const insert = await b.client.from("group_members").insert({ group_id: c.membership.group_id, user_id: b.id, table_id: "fisher-4-3", status: "arrived" });
  assert.ok(insert.error, "cannot insert memberships directly");
  const cap = await b.client.from("study_tables").update({ capacity: 12 }).eq("id", "fisher-4-3").select();
  assert.ok(cap.error || (cap.data ?? []).length === 0, "cannot change capacity");
  const { data: t } = await admin.from("study_tables").select("capacity").eq("id", "fisher-4-3").single();
  assert.equal(t!.capacity, 8, "4F south long table has 8 chairs");
  const exp = await b.client.from("group_members").update({ reserve_expires_at: new Date(Date.now() + 1e9).toISOString() }).eq("user_id", b.id).select();
  assert.ok(exp.error || (exp.data ?? []).length === 0, "cannot extend own hold");
  assert.equal((await call(b, "claim_due_study_reminders")).ok, false, "service-only function denied");
  assert.equal((await call(b, "end_study", { p_request_id: rid(), p_membership_id: c.membership.id })).code, "not_found", "cannot end someone else's session");
  assert.equal((await call(b, "remove_push_subscription", { p_endpoint: "https://push.example.test/a" })).ok, true);
  const { count } = await admin.from("push_subscriptions").select("*", { count: "exact", head: true }).eq("endpoint", "https://push.example.test/a");
  assert.equal(count, 1, "cannot remove another account's device");
  const anon = anonClient();
  assert.equal((await anon.rpc("get_library_state", { p_library_id: "fisher" })).error !== null, true, "signed-out users get nothing");
  const { data: anonTables } = await anon.from("study_tables").select("*");
  assert.deepEqual(anonTables ?? [], []);
  // Switching accounts on a device moves the endpoint to the new account.
  await call(b, "upsert_push_subscription", { p_endpoint: "https://push.example.test/a", p_p256dh: "k2", p_auth: "s2" });
  const { data: owner } = await admin.from("push_subscriptions").select("user_id").eq("endpoint", "https://push.example.test/a").single();
  assert.equal(owner!.user_id, b.id);
});

test("hourly reminders: one current-hour claim, no backlog, dedupe, stop after end", async () => {
  const a = await newUser("remind");
  await ready(a);
  const fresh = await call(a, "get_my_state");
  assert.equal(fresh.profile.reminders_enabled, true, "reminders are on by default for new accounts");
  await call(a, "set_reminders", { p_enabled: false });
  assert.equal((await call(a, "get_my_state")).profile.reminders_enabled, false, "and can be turned off");
  await call(a, "set_reminders", { p_enabled: true });
  assert.equal((await call(a, "get_my_state")).profile.reminder_interval_minutes, 60, "default interval is 60 mins");
  assert.equal((await call(a, "set_reminder_interval", { p_minutes: 0 })).code, "invalid_interval");
  assert.equal((await call(a, "set_reminder_interval", { p_minutes: 241 })).code, "invalid_interval");
  await call(a, "upsert_push_subscription", { p_endpoint: `https://push.example.test/${rid()}`, p_p256dh: "k", p_auth: "s" });
  const c = await claim(a, "fisher-4-4");
  await arrive(a, c.membership.id);
  await admin.from("group_members").update({ arrived_at: ago(3.5 * 3_600_000) }).eq("id", c.membership.id);
  const first = await admin.rpc("claim_due_study_reminders", { p_limit: 100 });
  const mine = (first.data as any[]).filter((r) => r.membership_id === c.membership.id);
  assert.equal(mine.length, 1);
  assert.equal(mine[0].hour, 3, "only the latest completed hour, never hours 1 and 2 as a burst");
  assert.equal(mine[0].subscriptions.length, 1);
  await admin.rpc("record_reminder_result", { p_membership_id: c.membership.id, p_hour: 3, p_sent: 1, p_retry: false, p_gone_endpoints: [] });
  const second = await admin.rpc("claim_due_study_reminders", { p_limit: 100 });
  assert.equal((second.data as any[]).filter((r) => r.membership_id === c.membership.id).length, 0, "no duplicate for the same hour");
  assert.equal((await admin.rpc("reminder_still_due", { p_membership_id: c.membership.id })).data, true);
  await call(a, "end_study", { p_request_id: rid(), p_membership_id: c.membership.id });
  assert.equal((await admin.rpc("reminder_still_due", { p_membership_id: c.membership.id })).data, false);
  await admin.from("group_members").update({ arrived_at: ago(5 * 3_600_000) }).eq("id", c.membership.id);
  const third = await admin.rpc("claim_due_study_reminders", { p_limit: 100 });
  assert.equal((third.data as any[]).filter((r) => r.membership_id === c.membership.id).length, 0, "ended sessions get nothing");
});

test("reminders follow each account's own interval in mins", async () => {
  const a = await newUser("every15");
  await ready(a);
  assert.equal((await call(a, "set_reminder_interval", { p_minutes: 15 })).ok, true);
  assert.equal((await call(a, "get_my_state")).profile.reminder_interval_minutes, 15);
  await call(a, "upsert_push_subscription", { p_endpoint: `https://push.example.test/${rid()}`, p_p256dh: "k", p_auth: "s" });
  const c = await claim(a, "fisher-3-1");
  await arrive(a, c.membership.id);
  await admin.from("group_members").update({ arrived_at: ago(10 * 60_000) }).eq("id", c.membership.id);
  const early = await admin.rpc("claim_due_study_reminders", { p_limit: 100 });
  assert.equal((early.data as any[]).filter((r) => r.membership_id === c.membership.id).length, 0, "nothing before 15 mins");
  await admin.from("group_members").update({ arrived_at: ago(47 * 60_000) }).eq("id", c.membership.id);
  const due = (await admin.rpc("claim_due_study_reminders", { p_limit: 100 })).data as any[];
  const mine = due.filter((r) => r.membership_id === c.membership.id);
  assert.equal(mine.length, 1);
  assert.equal(mine[0].hour, 3, "47 mins at a 15-min interval is reminder #3 (45 mins), no backlog");
  assert.equal(mine[0].interval_minutes, 15);
  await call(a, "end_study", { p_request_id: rid(), p_membership_id: c.membership.id });
});

test("stress: 5 rounds of 12 accounts racing for one remaining seat on a six-seat table", async () => {
  const table = "fisher-0-13"; // six seats (B39 long table)
  const holders = await Promise.all([1, 2, 3, 4, 5].map((i) => newUser(`hold${i}`)));
  for (const h of holders) { await ready(h); await claim(h, table); }
  const racers = await Promise.all(Array.from({ length: 12 }, (_, i) => newUser(`stress${i}`)));
  await Promise.all(racers.map((r) => ready(r)));
  for (let round = 0; round < 5; round++) {
    const results = await Promise.all(racers.map((r) => claim(r, table)));
    const winners = results.map((r, i) => [r, racers[i]] as const).filter(([r]) => r.ok);
    assert.equal(winners.length, 1, `round ${round}: ${JSON.stringify(results.map((r) => r.code))}`);
    const t = await tableState(holders[0], table);
    assert.equal(t.members.length, 6);
    const [w, user] = winners[0];
    await call(user, "end_study", { p_request_id: rid(), p_membership_id: w.membership.id });
  }
});

test("cross swaps between two tables at the same time do not deadlock or overbook", async () => {
  const a = await newUser("crossA");
  const b = await newUser("crossB");
  await ready(a); await ready(b);
  const ca = await claim(a, "fisher-0-0");
  const cb = await claim(b, "fisher-0-1");
  await arrive(a, ca.membership.id); await arrive(b, cb.membership.id);
  for (let i = 0; i < 4; i++) {
    const [ra, rb] = await Promise.all([claim(a, i % 2 ? "fisher-0-0" : "fisher-0-1", true), claim(b, i % 2 ? "fisher-0-1" : "fisher-0-0", true)]);
    assert.equal(ra.ok, true, JSON.stringify(ra));
    assert.equal(rb.ok, true, JSON.stringify(rb));
  }
  const sa = (await call(a, "get_my_state")).membership;
  const sb = (await call(b, "get_my_state")).membership;
  assert.notEqual(sa.id, sb.id);
  assert.equal(sa.table_id, "fisher-0-0"); assert.equal(sb.table_id, "fisher-0-1");
  assert.equal((await tableState(a, "fisher-0-0")).members.length, 1);
  assert.equal((await tableState(a, "fisher-0-1")).members.length, 1);
  assert.equal((await call(a, "get_study_records") as unknown as any[]).length, 1, "only the arrived session is recorded; reserved holds that move create no record");
  await call(a, "end_study", { p_request_id: rid(), p_membership_id: sa.id });
  await call(b, "end_study", { p_request_id: rid(), p_membership_id: sb.id });
});

test("every table of the same furniture type has the same capacity", async () => {
  const { data, error } = await admin.from("study_tables").select("id, capacity").eq("library_id", "fisher");
  assert.ifError(error);
  const { FISHER_TABLES } = await import("../../src/places.ts");
  assert.equal(data!.length, FISHER_TABLES.length);
  for (const t of FISHER_TABLES) assert.equal(data!.find((r) => r.id === t.id)?.capacity, t.capacity, t.id);
  const carrel = await newUser("carrel"); const second = await newUser("carrel2");
  await ready(carrel); await ready(second);
  const c = await claim(carrel, "fisher-2-7");
  assert.equal(c.ok, true);
  assert.equal((await claim(second, "fisher-2-7")).code, "table_full", "a carrel seats one");
  await call(carrel, "end_study", { p_request_id: rid(), p_membership_id: c.membership.id });
});
