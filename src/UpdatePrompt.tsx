// Attribution: Written with Claude Code (Anthropic, Claude Opus) under Jianyao Luo's direction,
// review and testing. See ATTRIBUTIONS.md.
import { useRef, useState } from "react";
import { useRegisterSW } from "virtual:pwa-register/react";
import { PixelIcon } from "./PixelArt";

/** Shows a refresh prompt when a new service worker is waiting. Never reloads on its own. */
export function UpdatePrompt({ holdUpdate }: { holdUpdate: boolean }) {
  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);
  const [applying, setApplying] = useState(false);
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, registration) {
      // Check for updates hourly and whenever the app returns to the foreground.
      if (!registration) return;
      registrationRef.current = registration;
      setInterval(() => void registration.update(), 60 * 60_000);
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") void registration.update();
      });
    },
  });

  /** Activates the waiting worker directly and reloads once it controls the page (with a fallback). */
  async function apply() {
    setApplying(true);
    let reloaded = false;
    const reload = () => {
      if (reloaded) return;
      reloaded = true;
      window.location.reload();
    };
    navigator.serviceWorker?.addEventListener("controllerchange", reload, { once: true });
    const registration = registrationRef.current ?? (await navigator.serviceWorker?.getRegistration()) ?? null;
    if (registration?.waiting) registration.waiting.postMessage({ type: "SKIP_WAITING" });
    else void updateServiceWorker(true);
    setTimeout(reload, 3000);
  }

  if (!needRefresh) return null;
  return (
    <div className="parchment lp-update" role="status">
      <p>A new version of Lamplight is ready.</p>
      <button className="wood-button" disabled={holdUpdate || applying} onClick={() => void apply()}>
        {holdUpdate ? "Finishing your request…" : applying ? "Updating…" : "Refresh"} <PixelIcon name="arrow" />
      </button>
      <button className="text-button" onClick={() => setNeedRefresh(false)}>Later</button>
    </div>
  );
}
