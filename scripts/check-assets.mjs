// Attribution: Written with Claude Code (Anthropic, Claude Opus) under Jianyao Luo's direction,
// review and testing. See ATTRIBUTIONS.md.
// Fails the build if any shipped binary is a Git LFS pointer or otherwise invalid,
// and (on Vercel) if required public env vars are missing.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const MAGIC = {
  ".png": [0x89, 0x50, 0x4e, 0x47],
  ".ttf": [0x00, 0x01, 0x00, 0x00],
  ".woff2": [0x77, 0x4f, 0x46, 0x32],
};
const required = ["public/fisher/pixel-1-clean.png", "public/fisher/pixel-2-clean.png", "public/fisher/pixel-3-clean.png",
  "public/fisher/pixel-4-clean.png", "public/fisher/pixel-5-clean.png", "public/fonts/pixelify-sans.ttf", "public/fonts/vt323.ttf", "public/fonts/lamplight-digits.ttf",
  "public/icons/icon-192.png", "public/icons/icon-512.png", "public/icons/icon-maskable-512.png", "public/icons/apple-touch-icon.png"];

const problems = [];
const walk = (dir) => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  return statSync(path).isDirectory() ? walk(path) : [path];
});
for (const path of walk("public")) {
  const ext = Object.keys(MAGIC).find((e) => path.endsWith(e));
  if (!ext) continue;
  const bytes = readFileSync(path);
  if (bytes.subarray(0, 40).toString("utf8").startsWith("version https://git-lfs")) problems.push(`${path} is a Git LFS pointer, not the real file (enable LFS on the host or commit the binary)`);
  else if (!MAGIC[ext].every((b, i) => bytes[i] === b)) problems.push(`${path} does not look like a valid ${ext} file`);
}
for (const path of required) {
  try { if (statSync(path).size < 1000) problems.push(`${path} is suspiciously small`); } catch { problems.push(`${path} is missing`); }
}
if (process.env.VERCEL) {
  for (const name of ["VITE_SUPABASE_URL"]) if (!process.env[name]) problems.push(`env ${name} is not set`);
  if (!process.env.VITE_SUPABASE_PUBLISHABLE_KEY && !process.env.VITE_SUPABASE_ANON_KEY) problems.push("env VITE_SUPABASE_PUBLISHABLE_KEY (or VITE_SUPABASE_ANON_KEY) is not set");
  if (!process.env.VITE_VAPID_PUBLIC_KEY) console.warn("warning: VITE_VAPID_PUBLIC_KEY not set; lock-screen push will be unavailable (in-app reminders still work)");
}
if (problems.length) {
  console.error("Asset/env check failed:\n - " + problems.join("\n - "));
  process.exit(1);
}
console.log("Assets OK");
