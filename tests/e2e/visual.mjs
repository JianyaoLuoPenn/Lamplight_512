// Attribution: Written with Claude Code (Anthropic, Claude Opus) under Jianyao Luo's direction,
// review and testing; changes with Claude Code (Anthropic) under teammate Wenqing Zhao's
// (csmasteruu) direction (uu-dev branch, PR #1). See ATTRIBUTIONS.md.
// Manual Playwright E2E against the LOCAL stack + `pnpm dev` (not part of pnpm test).
// Setup: npm i -D playwright (or run from a scratch dir), supabase start, pnpm dev; optional CHROMIUM_PATH.
import { chromium, devices } from "playwright";
import { execSync } from "node:child_process";
import { createClient } from "@supabase/supabase-js";
const env = Object.fromEntries(execSync("supabase status -o env", { cwd: process.cwd(), encoding: "utf8", stdio: ["ignore","pipe","ignore"] }).split("\n").map(l => l.match(/^([A-Z_]+)="?(.*?)"?$/)).filter(Boolean).map(m => [m[1], m[2]]));
const admin = createClient(env.API_URL, env.SECRET_KEY, { auth: { persistSession: false } });
const OUT = process.env.SHOTS_DIR || "/tmp/lamplight-shots/";
const schools = [["law","","#DD86BA"],["business","Finance","#E5BD63"],["arts-sciences","Biology","#B49AE7"],["design-architecture","Architecture","#7ACCE0"],["health-medicine","Nursing","#6FC5A5"]];
await admin.from("group_members").update({ status: "left", ended_at: new Date().toISOString(), end_reason: "left" }).is("ended_at", null);
await admin.from("study_groups").update({ ended_at: new Date().toISOString() }).is("ended_at", null);
for (const [i, [school, major, color]] of schools.entries()) {
  const email = `seat${i}-${Date.now()}@example.test`;
  const { data } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  const c = createClient(env.API_URL, env.PUBLISHABLE_KEY, { auth: { persistSession: false } });
  await c.auth.verifyOtp({ email, token: data.properties.email_otp, type: "email" });
  await c.rpc("set_nickname", { p_nickname: ["Juniper Wolfe-Hargreaves", "Ko", "Marisol", "Teodor", "Priya"][i] });
  await c.rpc("save_preferences", { p_request_id: crypto.randomUUID(), p_study_mode_level: i + 1, p_school_group_id: school, p_major: major, p_course: i % 2 ? "ARCH 5010" : "", p_lamp_color: color, p_partner_preference: ["solo","one","multiple","multiple","one"][i], p_open_to_connect: i % 2 === 0 });
  const r = await c.rpc("claim_seat", { p_request_id: crypto.randomUUID(), p_table_id: "fisher-1-4", p_allow_swap: false });
  if (i % 2 === 0) await c.rpc("confirm_arrival", { p_request_id: crypto.randomUUID(), p_membership_id: r.data.membership.id });
}
const exe = process.env.CHROMIUM_PATH || undefined;
const browser = await chromium.launch({ executablePath: exe });
const ctx = await browser.newContext({ ...devices["iPhone SE"], reducedMotion: "reduce" });
const page = await ctx.newPage();
const errors = []; page.on("pageerror", e => errors.push(e.message));
const email = `viewer-${Date.now()}@example.test`;
const { data } = await admin.auth.admin.generateLink({ type: "magiclink", email });
await page.goto("http://127.0.0.1:8443/");
await page.getByRole("button", { name: /Tap to enter/ }).click();
await page.locator("#auth-email").fill(email);
await page.evaluate(() => {});
// Use the generated OTP (avoids a second email) — the UI still verifies it with GoTrue.
await page.getByRole("button", { name: /Send my code/ }).click();
await page.waitForTimeout(800);
const res = await fetch(`http://127.0.0.1:54324/api/v1/search?query=${encodeURIComponent("to:" + email)}`).then(r => r.json());
const msg = await fetch(`http://127.0.0.1:54324/api/v1/message/${res.messages[0].ID}`).then(r => r.json());
await page.locator("#auth-code").fill((msg.Text + msg.HTML).match(/\b(\d{6})\b/)[1]);
await page.getByRole("button", { name: /^Sign in/ }).click();
await page.locator("#nickname").fill("Viewer");
await page.getByRole("button", { name: /Continue/ }).click();
await page.getByRole("button", { name: "Next preference page" }).click();
await page.waitForTimeout(600);
await page.screenshot({ path: OUT + "se-step2.png" });
const overlap = await page.evaluate(() => { const a = document.querySelector('[aria-label="Confirm preferences"]').getBoundingClientRect(); const els = document.elementsFromPoint(a.left + a.width/2, a.top + a.height/2); return els[0].closest("button")?.getAttribute("aria-label"); });
console.log("element under Confirm arrow:", overlap);
await page.getByRole("button", { name: "Confirm preferences" }).click();
await page.waitForTimeout(600);
await page.screenshot({ path: OUT + "se-lamp.png" });
await page.getByRole("button", { name: "Pull the lamp chain" }).click();
await page.waitForSelector(".fisher-map"); await page.waitForTimeout(1500);
await page.screenshot({ path: OUT + "se-map.png" });
await page.locator('[data-table-id="fisher-1-4"]').focus(); await page.keyboard.press('Enter');
await page.waitForSelector(".lp-member"); await page.waitForTimeout(500);
await page.screenshot({ path: OUT + "se-details-top.png" });
const scroll = await page.evaluate(() => { const el = document.querySelector(".discovery-aside"); const r = el.getBoundingClientRect(); return { scrollable: el.scrollHeight > el.clientHeight, fitsScreen: r.top >= 0 && r.bottom <= innerHeight, members: document.querySelectorAll(".lp-member").length, lamps: document.querySelectorAll(".lp-member .pixel-lamp").length }; });
console.log("details:", JSON.stringify(scroll));
await page.evaluate(() => { const el = document.querySelector(".discovery-aside"); el.scrollTop = el.scrollHeight; });
await page.waitForTimeout(300);
await page.screenshot({ path: OUT + "se-details-bottom.png" });
console.log("join button:", await page.locator(".lp-details .wood-button").innerText());
console.log("errors:", errors);
await browser.close();
