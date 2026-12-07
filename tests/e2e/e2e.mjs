// Attribution: Written with Claude Code (Anthropic, Claude Opus) under Jianyao Luo's direction,
// review and testing; changes with Claude Code (Anthropic) under teammate Wenqing Zhao's
// (csmasteruu) direction (uu-dev branch, PR #1). See ATTRIBUTIONS.md.
// Manual Playwright E2E against the LOCAL stack + `pnpm dev` (not part of pnpm test).
// Setup: npm i -D playwright (or run from a scratch dir), supabase start, pnpm dev; optional CHROMIUM_PATH.
import { chromium, devices } from "playwright";
const OUT = process.env.SHOTS_DIR || "/tmp/lamplight-shots/";
import { mkdirSync } from "node:fs"; mkdirSync(OUT, { recursive: true });
const APP = "http://127.0.0.1:8443/";
const exe = process.env.CHROMIUM_PATH || undefined;
const browser = await chromium.launch({ executablePath: exe });
const phone = { ...devices["iPhone 13"], defaultBrowserType: undefined };
const log = (...a) => console.log(...a);
const errors = [];


async function signUp(name) {
  const ctx = await browser.newContext(phone);
  const page = await ctx.newPage();
  page.on("pageerror", e => errors.push(`${name}: ${e.message}`));
  page.on("console", m => { if (m.type() === "error") errors.push(`${name} console: ${m.text()}`); });
  const username = `${name.toLowerCase()}${Date.now() % 1e6}`;
  const password = "lamplight-test-pw";
  await page.goto(APP);
  await page.getByRole("button", { name: /Tap to enter/ }).click();
  await page.getByRole("tab", { name: "Create account" }).click();
  await page.locator("#auth-username").fill(username);
  await page.locator("#auth-password").fill(password);
  await page.locator("#auth-confirm").fill(password);
  await page.screenshot({ path: OUT + `${name}-01-signup.png` });
  await page.locator("form").getByRole("button", { name: /Create account/ }).click();
  await page.locator("#nickname").fill(name);
  await page.screenshot({ path: OUT + `${name}-02-nickname.png` });
  await page.getByRole("button", { name: /Continue/ }).click();
  // Step 1 of 2: study style (discussion level, study company, connecting later)
  if (name === "Ada") await page.getByRole("button", { name: "Just me" }).click();
  await page.getByRole("button", { name: "Next preference page" }).click();
  // Step 2 of 2: school & major
  await page.getByRole("button", { name: /Engineering/ }).click();
  await page.locator("#current-course").fill(name === "Ada" ? "CIS 1200" : "MATH 2400");
  await page.screenshot({ path: OUT + `${name}-03-prefs.png` });
  await page.getByRole("button", { name: "Confirm preferences" }).click();
  await page.getByRole("button", { name: "Pull the lamp chain" }).click();
  await page.waitForSelector(".fisher-map");
  await page.waitForTimeout(800);
  return { ctx, page, username, password };
}

const A = await signUp("Ada");
await A.page.screenshot({ path: OUT + "Ada-04-map.png" });
await A.page.locator('[data-table-id="fisher-1-2"]').click();
await A.page.screenshot({ path: OUT + "Ada-05-empty-details.png" });
await A.page.getByRole("button", { name: /Start a table here/ }).click();
await A.page.waitForSelector(".lp-countdown");
log("A countdown:", await A.page.locator(".lp-countdown").innerText());
await A.page.screenshot({ path: OUT + "Ada-06-hold.png" });

const B = await signUp("Bram");
await B.page.locator('[data-table-id="fisher-1-2"]').click();
await B.page.waitForSelector(".lp-member");
log("B sees members:", (await B.page.locator(".lp-member").allInnerTexts()).map(t => t.replace(/\n/g, " | ")));
log("B notices:", await B.page.locator(".lp-notice").allInnerTexts());
await B.page.screenshot({ path: OUT + "Bram-05-details-before-join.png", fullPage: false });
await B.page.getByRole("button", { name: /Join this table/ }).click();
// Ada chose "Just me": Bram (multiple) can still join, after a study-company reminder.
await B.page.waitForSelector(".company-notice");
log("B reminder:", (await B.page.locator(".company-notice").innerText()).replace(/\n+/g, " | "));
if (!/Ada chose “Just me”/.test(await B.page.locator(".company-notice").innerText())) throw new Error("reminder should name Ada's Just me");
await B.page.screenshot({ path: OUT + "Bram-05b-company-reminder.png" });
await B.page.getByRole("button", { name: "Join anyway" }).click();
await B.page.waitForSelector(".lp-countdown");

await A.page.getByRole("button", { name: /I’ve arrived/ }).click();
await A.page.waitForSelector(".study-room");
await B.page.getByRole("button", { name: /I’ve arrived/ }).click();
await B.page.waitForSelector(".matched-screen", { timeout: 4000 }).then(() => log("B saw matched animation")).catch(() => log("B: no matched screen"));
await B.page.waitForSelector(".study-room", { timeout: 6000 });
await A.page.waitForTimeout(2500);
log("A clock:", await A.page.locator(".study-clock time").innerText());
await A.page.screenshot({ path: OUT + "Ada-07-study.png" });

// Refresh restores the session and the persisted timer.
const before = Number(await A.page.locator(".study-clock time").getAttribute("data-elapsed-seconds"));
await A.page.reload();
await A.page.waitForSelector(".study-room", { timeout: 8000 });
const after = Number(await A.page.locator(".study-clock time").getAttribute("data-elapsed-seconds"));
log(`A after reload: study restored, elapsed ${before}s -> ${after}s`);

// Same account on a second phone restores the same state.
const A2ctx = await browser.newContext(phone); const A2 = await A2ctx.newPage();
await A2.goto(APP); await A2.getByRole("button", { name: /Return to your table|Tap to enter/ }).click();
await A2.locator("#auth-username").fill(A.username); await A2.locator("#auth-password").fill("wrong-password-1");
await A2.locator("form").getByRole("button", { name: /^Sign in/ }).click();
log("A2 wrong password:", await A2.locator(".auth-error").innerText());
await A2.locator("#auth-password").fill(A.password);
await A2.locator("form").getByRole("button", { name: /^Sign in/ }).click();
await A2.waitForSelector(".study-room, .reception", { timeout: 8000 });
log("A second phone scene:", await A2.evaluate(() => document.querySelector("main")?.className));

// B goes offline and ends: pending sync, then reconnects.
await B.ctx.setOffline(true);
await B.page.waitForSelector(".lp-connection");
log("B offline banner:", await B.page.locator(".lp-connection").innerText());
await B.page.getByRole("button", { name: /End Study/ }).click();
await B.page.getByRole("button", { name: "Finish Studying" }).click();
await B.page.waitForSelector(".study-completed");
log("B pending:", await B.page.locator(".lp-pending").innerText().catch(() => "none"));
await B.page.screenshot({ path: OUT + "Bram-08-pending.png" });
await B.ctx.setOffline(false);
await B.page.waitForSelector(".lp-pending", { state: "detached", timeout: 10000 }).then(() => log("B pending synced")).catch(() => log("B pending NOT synced"));
await A.page.waitForTimeout(1500);
log("A heading after B left:", await A.page.locator(".study-room-heading h1").innerText());

// A ends normally.
await A.page.getByRole("button", { name: /End Study/ }).click();
await A.page.getByRole("button", { name: "Finish Studying" }).click();
await A.page.waitForSelector(".study-completed");
log("A summary:", await A.page.locator(".completed-duration").innerText());
await A.page.screenshot({ path: OUT + "Ada-09-completed.png" });
await A.page.getByRole("button", { name: "Study log" }).click();
await A.page.waitForSelector(".lp-record");
log("A log:", (await A.page.locator(".lp-record").allInnerTexts()).map(t => t.replace(/\n/g, " | ")));
await A.page.screenshot({ path: OUT + "Ada-10-log.png" });

// Narrow screen (iPhone SE) details dialog with a crowded six-seat table is scrollable.
log("errors:", errors);
await browser.close();
