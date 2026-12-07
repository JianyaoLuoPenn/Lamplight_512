// Attribution: Written with Claude Code (Anthropic, Claude Opus) under Jianyao Luo's direction,
// review and testing. See ATTRIBUTIONS.md.
import { useCallback, useEffect, useLayoutEffect, type RefObject } from "react";

/**
 * Keeps an element inside its parent's height without scrolling (user request 2026-12-02:
 * "preference pages should not scroll; design each to fit one screen").
 * If the parent would scroll, the element is scaled down with CSS zoom just enough to fit, but only
 * when `min` is enough; content longer than that keeps full size and scrolls inside its panel. Re-checks after every render, on resize
 * and once web fonts have loaded, so real-device font metrics are covered.
 */
export function useFitToHeight(ref: RefObject<HTMLElement | null>, min = 0.8) {
  const fit = useCallback(() => {
    const el = ref.current;
    const box = el?.parentElement;
    if (!el || !box) return;
    el.style.zoom = "";
    let zoom = 1;
    for (let i = 0; i < 4; i++) {
      const over = box.scrollHeight - box.clientHeight;
      if (over <= 0) return;
      zoom = zoom * (1 - over / box.scrollHeight) - 0.004;
      // Content that can't fit even at `min` is genuinely longer than a screen: keep full size and scroll.
      if (zoom < min) { el.style.zoom = ""; return; }
      el.style.zoom = String(zoom);
    }
  }, [ref, min]);

  useLayoutEffect(fit);

  useEffect(() => {
    const box = ref.current?.parentElement;
    if (!box) return;
    const observer = new ResizeObserver(() => fit());
    observer.observe(box);
    void document.fonts?.ready.then(fit);
    return () => observer.disconnect();
  }, [ref, fit]);
}
