// Attribution: Written with Claude Code (Anthropic, Claude Opus) under Jianyao Luo's direction,
// review and testing. See ATTRIBUTIONS.md.
import { useEffect, useState } from "react";
import { PixelIcon } from "./PixelArt";
import type { Lamplight } from "./lib/useLamplight";
import { enablePush, hasPushSubscription, pushSupported } from "./lib/push";
import { readLocal, writeLocal } from "./lib/storage";
import { PUSH_MESSAGES } from "./AccountPanel";

/**
 * Reminders are on by default, but iOS only allows lock-screen push after the user
 * taps to allow it. This card offers that tap while studying, once per device/account.
 */
export function PushNudge({ lp }: { lp: Lamplight }) {
  const remindersOn = !!lp.me?.profile?.reminders_enabled;
  const [needed, setNeeded] = useState(false);
  const [dismissed, setDismissed] = useState(() => !!readLocal<boolean>(lp.userId, "pushNudgeDismissed"));
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    if (!remindersOn || !pushSupported() || Notification.permission === "denied") { setNeeded(false); return; }
    void hasPushSubscription().then((has) => { if (live) setNeeded(!has); }).catch(() => undefined);
    return () => { live = false; };
  }, [remindersOn]);

  if (!needed || (dismissed && !status)) return null;

  async function allow() {
    setBusy(true);
    const outcome = await enablePush();
    setBusy(false);
    setStatus(PUSH_MESSAGES[outcome]);
    if (outcome === "enabled" || outcome === "denied") setTimeout(() => setNeeded(false), 2500);
  }
  function later() {
    writeLocal(lp.userId, "pushNudgeDismissed", true);
    setDismissed(true);
  }

  return (
    <div className="parchment lp-push-nudge" role="region" aria-label="Lock-screen reminders">
      {status ? <p role="status">{status}</p> : <>
        <p>Get your study reminders on the lock screen, too.</p>
        <div className="lp-push-nudge-actions">
          <button className="wood-button" disabled={busy || !lp.online} onClick={() => void allow()}>
            {busy ? "One moment…" : "Allow notifications"} <PixelIcon name="arrow" />
          </button>
          <button className="text-button" disabled={busy} onClick={later}>Not now</button>
        </div>
      </>}
    </div>
  );
}
