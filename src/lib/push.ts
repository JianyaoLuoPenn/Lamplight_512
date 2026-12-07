// Attribution: Written with Claude Code (Anthropic, Claude Opus) under Jianyao Luo's direction,
// review and testing. See ATTRIBUTIONS.md.
import { api } from "./api";
import { VAPID_PUBLIC_KEY } from "./supabase";

export function pushSupported() {
  return typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

/** iOS only allows Web Push for Home Screen web apps. */
export function isStandalone() {
  return (
    typeof window !== "undefined" &&
    (window.matchMedia?.("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true)
  );
}

export function pushPermission(): NotificationPermission | "unsupported" {
  return pushSupported() ? Notification.permission : "unsupported";
}

function urlBase64ToUint8Array(base64: string) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

async function registration() {
  if (!pushSupported()) return null;
  return (await navigator.serviceWorker.getRegistration()) ?? null;
}

function keysOf(sub: PushSubscription) {
  const json = sub.toJSON();
  return { endpoint: sub.endpoint, p256dh: json.keys?.p256dh ?? "", auth: json.keys?.auth ?? "" };
}

/** Must be called from a user tap. Returns a status for the UI. */
export async function enablePush(): Promise<"enabled" | "denied" | "unsupported" | "not-installed" | "no-key" | "error"> {
  if (!pushSupported()) return "unsupported";
  if (!VAPID_PUBLIC_KEY) return "no-key";
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return "denied";
  const reg = await registration();
  if (!reg) return isStandalone() ? "error" : "not-installed";
  try {
    const sub =
      (await reg.pushManager.getSubscription()) ??
      (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY) }));
    const result = await api.upsertPush(keysOf(sub));
    return result.ok ? "enabled" : "error";
  } catch {
    return "error";
  }
}

/** True when this device currently holds a push subscription. */
export async function hasPushSubscription() {
  if (pushPermission() !== "granted") return false;
  const reg = await registration();
  return !!(await reg?.pushManager.getSubscription());
}

/** Re-associates an existing device subscription with the signed-in account (no prompt). */
export async function refreshPushRegistration() {
  if (pushPermission() !== "granted") return;
  const reg = await registration();
  const sub = await reg?.pushManager.getSubscription();
  if (sub) await api.upsertPush(keysOf(sub));
}

/** Detach this device from the account and drop the browser subscription. */
export async function disablePushOnThisDevice() {
  const reg = await registration();
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return;
  await api.removePush(sub.endpoint).catch(() => undefined);
  await sub.unsubscribe().catch(() => undefined);
}
