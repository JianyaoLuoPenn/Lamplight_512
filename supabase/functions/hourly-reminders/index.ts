// Attribution: Written with Claude Code (Anthropic, Claude Opus) under Jianyao Luo's direction,
// review and testing. See ATTRIBUTIONS.md.
// Sends "You've studied for N mins" Web Push reminders, every interval each user chose.
// Invoked every minute by pg_cron (private.dispatch_reminders) only when a reminder is due.
// Secrets (Edge Function secrets, never in the client bundle):
//   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT
// Caller check: header x-lamplight-cron-secret must equal the Vault secret
// lamplight_cron_secret (checked in the DB), or CRON_SECRET if that env is set (local dev).
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by the Edge runtime.
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2";

type Claim = {
  membership_id: string;
  hour: number; // reminder index = elapsed / interval
  interval_minutes: number;
  user_id: string;
  subscriptions: { endpoint: string; p256dh: string; auth: string }[];
};

function env(name: string) {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`missing env ${name}`);
  return value;
}

function timingSafeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function reminderPayload(claim: Pick<Claim, "membership_id" | "hour" | "interval_minutes">) {
  const minutes = claim.hour * (claim.interval_minutes || 60);
  return JSON.stringify({
    title: "Lamplight",
    body: `You've studied for ${minutes} mins. Your seat is still yours.`,
    tag: `lamplight-study-${claim.membership_id}-${claim.hour}`,
    url: "/?resume=study",
    membershipId: claim.membership_id,
    hour: claim.hour,
  });
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("forbidden", { status: 403 });
  const provided = req.headers.get("x-lamplight-cron-secret") ?? "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? env("SUPABASE_SECRET_KEY");
  const db = createClient(env("SUPABASE_URL"), serviceKey, { auth: { persistSession: false } });
  const localSecret = Deno.env.get("CRON_SECRET");
  const allowed = localSecret
    ? timingSafeEqual(provided, localSecret)
    : (await db.rpc("check_cron_secret", { p_secret: provided })).data === true;
  if (!allowed) return new Response("forbidden", { status: 403 });
  webpush.setVapidDetails(env("VAPID_SUBJECT"), env("VAPID_PUBLIC_KEY"), env("VAPID_PRIVATE_KEY"));

  const { data, error } = await db.rpc("claim_due_study_reminders", { p_limit: 200 });
  if (error) return new Response(JSON.stringify({ error: error.message }), { status: 500 });

  const summary = { claimed: 0, sent: 0, skipped: 0, gone: 0, retry: 0 };
  for (const claim of (data ?? []) as Claim[]) {
    summary.claimed++;
    // Re-check immediately before sending: the session may have ended since the claim.
    const { data: due } = await db.rpc("reminder_still_due", { p_membership_id: claim.membership_id });
    if (!due) {
      summary.skipped++;
      await db.rpc("record_reminder_result", {
        p_membership_id: claim.membership_id, p_hour: claim.hour, p_sent: 0, p_retry: false, p_gone_endpoints: [],
      });
      continue;
    }
    const payload = reminderPayload(claim);
    const gone: string[] = [];
    let sent = 0;
    let transient = 0;
    for (const sub of claim.subscriptions) {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          payload,
          { TTL: 1800, urgency: "normal", topic: `h${claim.hour}` },
        );
        sent++;
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode ?? 0;
        if (status === 404 || status === 410) gone.push(sub.endpoint);
        else transient++;
      }
    }
    summary.sent += sent;
    summary.gone += gone.length;
    // Retry only when nothing was delivered and a failure looked transient.
    const retry = sent === 0 && transient > 0;
    if (retry) summary.retry++;
    await db.rpc("record_reminder_result", {
      p_membership_id: claim.membership_id, p_hour: claim.hour, p_sent: sent, p_retry: retry, p_gone_endpoints: gone,
    });
  }
  return new Response(JSON.stringify(summary), { headers: { "Content-Type": "application/json" } });
});
