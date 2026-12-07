// Attribution: Written with Claude Code (Anthropic, Claude Opus) under Jianyao Luo's direction,
// review and testing. See ATTRIBUTIONS.md.
// Demo study groups: 35 people across every floor, seated by quietness (1 Silent … 5 most discussion).
// Silent people take carrels and upper floors; discussion groups take long and small tables on Ground/1F.
// Scenarios: full tables (a six-person long table, a four-person table, carrels), pairs who both want
// one study partner, and tables with a single person.
//
// LOCAL (default): node --experimental-strip-types scripts/seed-demo.ts
//   Local stack only. Ends every active seat on the local stack first (DB-test leftovers). Password "lamplight-demo".
// PRODUCTION (user-approved 2026-12-02):
//   LAMPLIGHT_DEMO_TARGET=production LAMPLIGHT_DEMO_PASSWORD=<secret, not in git> \
//   VITE_SUPABASE_URL=... VITE_SUPABASE_PUBLISHABLE_KEY=... node --experimental-strip-types scripts/seed-demo.ts
//   Uses only the public URL + publishable key (no service role). NEVER ends anyone's seat: a table already
//   used by someone who is not a demo person is skipped. Reruns keep or retake the demo seats.
// Remove the demo people from production with: scripts/seed-demo.ts --leave (same env), which ends only their seats.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { lampColorFor, usernameToAuthEmail } from "../src/lib/rules.ts";

const PRODUCTION = process.env.LAMPLIGHT_DEMO_TARGET === "production";
const LEAVE = process.argv.includes("--leave");
let URL: string, KEY: string, PASSWORD: string;
if (PRODUCTION) {
  URL = process.env.VITE_SUPABASE_URL ?? "";
  KEY = process.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? "";
  PASSWORD = process.env.LAMPLIGHT_DEMO_PASSWORD ?? "";
  if (!URL.startsWith("https://") || !KEY || PASSWORD.length < 12) throw new Error("production needs VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY and a LAMPLIGHT_DEMO_PASSWORD of 12+ characters");
} else {
  const helpers = await import("../tests/db/helpers.ts"); // refuses non-local stacks
  URL = helpers.URL; KEY = helpers.ANON; PASSWORD = "lamplight-demo";
  if (!LEAVE) await helpers.resetActivity();
}

type Pref = "solo" | "one" | "multiple";
type Person = { username: string; nickname: string; school: string; major: string; course: string; level: number; pref: Pref; connect: boolean };
const p = (username: string, nickname: string, school: string, major: string, course: string, level: number, pref: Pref, connect = true): Person =>
  ({ username, nickname, school, major, course, level, pref, connect });

/** table id → people, in join order (the first person starts the table and owns its lamp). */
const SEATING: { table: string; note: string; people: Person[] }[] = [
  // Ground Floor: discussion
  { table: "fisher-0-12", note: "B39 long table, FULL 6/6, lively group", people: [
    p("maya_chen", "Maya", "design-architecture", "Architecture", "ARCH 5010", 5, "multiple"),
    p("leo_park", "Leo", "design-architecture", "Architecture", "ARCH 5010", 5, "multiple"),
    p("sofia_r", "Sofia", "design-architecture", "Landscape Architecture", "LARP 5010", 5, "multiple"),
    p("omar_h", "Omar", "design-architecture", "City Planning", "CPLN 5000", 4, "multiple"),
    p("grace_w", "Grace", "arts-sciences", "History of Art", "ARTH 1010", 5, "multiple"),
    p("ben_ok", "Ben", "design-architecture", "Fine Arts", "FNAR 1230", 4, "multiple"),
  ] },
  { table: "fisher-0-0", note: "two-seat desk, FULL: a pair who both want one study partner", people: [
    p("ivy_l", "Ivy", "business", "Finance", "FNCE 1000", 4, "one"),
    p("noah_k", "Noah", "business", "Accounting", "ACCT 1010", 4, "one"),
  ] },
  { table: "fisher-0-3", note: "two-seat desk, ONE person who wants one study partner", people: [
    p("ava_m", "Ava", "communication-media", "Communication", "COMM 1230", 3, "one"),
  ] },
  // 1F: discussion and conversation
  { table: "fisher-1-4", note: "four-person table, FULL 4/4", people: [
    p("ethan_z", "Ethan", "engineering", "Computer Science", "CIS 1200", 4, "multiple"),
    p("chloe_t", "Chloe", "engineering", "Computer Science", "CIS 1200", 4, "multiple"),
    p("lucas_b", "Lucas", "engineering", "Electrical Engineering", "ESE 1500", 4, "multiple"),
    p("zoe_a", "Zoe", "engineering", "Data Science", "CIS 5450", 3, "multiple"),
  ] },
  { table: "fisher-1-0", note: "apse four-seat table, a pair who both want one study partner", people: [
    p("mia_s", "Mia", "law", "Law", "LAW 5010", 3, "one"),
    p("jack_d", "Jack", "law", "Law", "LAW 5010", 3, "one"),
  ] },
  { table: "fisher-1-6", note: "long reading table, 3/6, open group", people: [
    p("lily_n", "Lily", "health-medicine", "Nursing", "NURS 1020", 4, "multiple"),
    p("ryan_c", "Ryan", "health-medicine", "Public Health", "PUBH 5000", 4, "multiple"),
    p("emma_g", "Emma", "health-medicine", "Medicine", "BIOM 6000", 3, "multiple", false),
  ] },
  { table: "fisher-1-10", note: "south stacks, ONE person who wants to study alone", people: [
    p("hana_y", "Hana", "arts-sciences", "English", "ENGL 2000", 2, "solo", false),
  ] },
  // 2F: quieter
  { table: "fisher-2-12", note: "north reading room desk, FULL pair who both want one partner", people: [
    p("kai_w", "Kai", "arts-sciences", "Mathematics", "MATH 2400", 2, "one"),
    p("nora_p", "Nora", "arts-sciences", "Physics", "PHYS 1510", 2, "one"),
  ] },
  { table: "fisher-2-0", note: "apse four-seat table, ONE person open to a group", people: [
    p("diego_f", "Diego", "education-social-policy", "Education", "EDUC 5450", 3, "multiple"),
  ] },
  { table: "fisher-2-4", note: "carrel, FULL 1/1", people: [p("ruby_q", "Ruby", "arts-sciences", "Philosophy", "PHIL 1000", 1, "solo", false)] },
  { table: "fisher-2-5", note: "carrel, FULL 1/1", people: [p("sam_v", "Sam", "engineering", "Mechanical Engineering", "MEAM 2100", 1, "solo")] },
  // 3F: quiet
  { table: "fisher-3-0", note: "south long table, 2/6, quiet group", people: [
    p("aria_j", "Aria", "education-social-policy", "Social Policy", "SWRK 6010", 2, "multiple"),
    p("theo_l", "Theo", "arts-sciences", "Economics", "ECON 0100", 3, "multiple"),
  ] },
  { table: "fisher-3-15", note: "north long table, ONE person who wants one partner", people: [
    p("june_h", "June", "communication-media", "Communication", "COMM 2750", 2, "one"),
  ] },
  { table: "fisher-3-6", note: "carrel, FULL 1/1", people: [p("eli_b", "Eli", "law", "Law", "LAW 6200", 1, "solo", false)] },
  { table: "fisher-3-9", note: "carrel, FULL 1/1", people: [p("nina_x", "Nina", "health-medicine", "Dental Medicine", "DENT 5100", 1, "solo")] },
  // 4F: quietest
  { table: "fisher-4-12", note: "north four-seat table, FULL 4/4, very quiet group", people: [
    p("owen_r", "Owen", "engineering", "Bioengineering", "BE 2000", 2, "multiple"),
    p("isla_m", "Isla", "engineering", "Bioengineering", "BE 2000", 2, "multiple"),
    p("felix_s", "Felix", "engineering", "Chemical Engineering", "CBE 1600", 2, "multiple"),
    p("rose_k", "Rose", "engineering", "Materials Science", "MSE 2200", 1, "multiple", false),
  ] },
  { table: "fisher-4-0", note: "south long table, ONE person, very quiet", people: [
    p("adam_t", "Adam", "business", "Marketing", "MKTG 1010", 2, "multiple"),
  ] },
  { table: "fisher-4-4", note: "carrel, FULL 1/1", people: [p("luna_e", "Luna", "arts-sciences", "Music", "MUSC 1300", 1, "solo", false)] },
];

type User = { id: string; client: SupabaseClient };
const client = () => createClient(URL, KEY, { auth: { persistSession: false, autoRefreshToken: false } });
async function account(person: Person, create: boolean): Promise<User | null> {
  const email = usernameToAuthEmail(person.username);
  const c = client();
  const signIn = await c.auth.signInWithPassword({ email, password: PASSWORD });
  if (!signIn.error) return { id: signIn.data.user!.id, client: c };
  if (!create) return null;
  const { data, error } = await c.auth.signUp({ email, password: PASSWORD });
  if (error || !data.session) throw new Error(`sign-up failed for ${person.username}: ${error?.message ?? "no session"}`);
  return { id: data.user!.id, client: c };
}
async function rpc(u: User, fn: string, args: Record<string, unknown> = {}) {
  const { data, error } = await u.client.rpc(fn, args);
  if (error) return { ok: false, code: error.message } as Record<string, any>;
  return data as Record<string, any>;
}

const demoNames = new Set(SEATING.flatMap((s) => s.people.map((p) => p.nickname)));
if (LEAVE) {
  let left = 0;
  for (const { people } of SEATING) for (const person of people) {
    const u = await account(person, false);
    if (!u) continue;
    const me = await rpc(u, "get_my_state");
    const m = me.membership;
    if (!m) continue;
    const r = await rpc(u, "end_study", { p_request_id: randomUUID(), p_membership_id: m.id });
    if (r.ok === false) console.log(`${person.username}: end_study → ${r.code}`); else left++;
  }
  console.log(`${left} demo seats ended.`);
  process.exit(0);
}

let seated = 0;
const skipped: string[] = [];
for (const { table, note, people } of SEATING) {
  const users: [Person, User][] = [];
  for (const person of people) {
    const u = (await account(person, true))!;
    const n = await rpc(u, "set_nickname", { p_nickname: person.nickname });
    if (!n.ok) throw new Error(`${person.username} nickname: ${JSON.stringify(n)}`);
    const pref = await rpc(u, "save_preferences", {
      p_request_id: randomUUID(), p_study_mode_level: person.level, p_school_group_id: person.school,
      p_major: person.major, p_course: person.course, p_lamp_color: lampColorFor(person.school, person.major),
      p_partner_preference: person.pref, p_open_to_connect: person.connect,
    });
    if (!pref.ok) throw new Error(`${person.username} preferences: ${JSON.stringify(pref)}`);
    users.push([person, u]);
  }
  // Never share a table with a real person: skip it if anyone who is not a demo person sits there.
  const state = await rpc(users[0][1], "get_library_state", { p_library_id: "fisher" });
  const current = (state.tables as any[]).find((t) => t.id === table);
  const stranger = current?.members?.find((m: any) => !m.is_me && !demoNames.has(m.nickname));
  if (stranger) { skipped.push(`${table} (someone else is there)`); continue; }
  for (const [person, u] of users) {
    const c = await rpc(u, "claim_seat", { p_request_id: randomUUID(), p_table_id: table, p_allow_swap: true });
    if (!c.ok) { skipped.push(`${person.username} → ${table}: ${c.code}`); continue; }
    if (c.membership.status !== "arrived") {
      const a = await rpc(u, "confirm_arrival", { p_request_id: randomUUID(), p_membership_id: c.membership.id });
      if (!a.ok) throw new Error(`${person.username} arrive: ${JSON.stringify(a)}`);
    }
    seated++;
  }
  console.log(`${table.padEnd(12)} ${people.length} · ${note}`);
}
if (skipped.length) console.log(`\nSkipped: ${skipped.join("; ")}`);
console.log(`\n${seated} demo people seated on ${PRODUCTION ? "PRODUCTION" : "the local stack"}.${PRODUCTION ? "" : ` Password "${PASSWORD}".`}`);
