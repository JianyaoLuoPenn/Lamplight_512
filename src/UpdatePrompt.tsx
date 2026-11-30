import { useRegisterSW } from "virtual:pwa-register/react";
import { PixelIcon } from "./PixelArt";

/** Shows a refresh prompt when a new service worker is waiting. Never reloads on its own. */
export function UpdatePrompt({ holdUpdate }: { holdUpdate: boolean }) {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, registration) {
      // Check for updates hourly and whenever the app returns to the foreground.
      if (!registration) return;
      setInterval(() => void registration.update(), 60 * 60_000);
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") void registration.update();
      });
    },
  });
  if (!needRefresh) return null;
  return (
    <div className="parchment lp-update" role="status">
      <p>A new version of Lamplight is ready.</p>
      <button className="wood-button" disabled={holdUpdate} onClick={() => void updateServiceWorker(true)}>
        {holdUpdate ? "Finishing your request…" : "Refresh"} <PixelIcon name="arrow" />
      </button>
      <button className="text-button" onClick={() => setNeedRefresh(false)}>Later</button>
    </div>
  );
}
