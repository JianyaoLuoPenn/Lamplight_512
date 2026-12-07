// Attribution: Written with Claude Code (Anthropic) under teammate Wenqing Zhao's (csmasteruu)
// direction (uu-dev branch, PR #1). See ATTRIBUTIONS.md.
import { FRONT_DESK_SPOT } from "./art";

/**
 * Lamp page (2026-12-02, uu-dev): the librarian at the drawn front desk asks
 * "Change your preferences?". Tapping the bubble — or the drawn desk itself —
 * opens the front desk (study preferences); confirming returns to the lamp.
 * Positioned in front-desk.css so it tracks the drawn desk and stays on screen.
 */
export function FrontDeskBubble({ onVisit }: { onVisit: () => void }) {
  return (
    <button type="button" className="front-desk-bubble" onClick={onVisit} aria-label="Front desk: change your study preferences">
      <span aria-hidden="true">Change your<br />preferences?</span>
    </button>
  );
}

/** Invisible tap area over the drawn desk; the bubble is the keyboard/screen-reader entry. */
export function FrontDeskHitArea({ onVisit }: { onVisit: () => void }) {
  const { x, y, width, height } = FRONT_DESK_SPOT; // in the 800×500 scene
  return (
    <button type="button" className="front-desk-hit" tabIndex={-1} aria-hidden="true" onClick={onVisit}
      style={{ left: `${x / 8}%`, top: `${y / 5}%`, width: `${width / 8}%`, height: `${height / 5}%` }} />
  );
}
