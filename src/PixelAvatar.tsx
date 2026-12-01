import { DEFAULT_LAMP_COLOR } from "./lib/rules";

function isLight(hex: string) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return false;
  const n = parseInt(m[1], 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  return 0.299 * r + 0.587 * g + 0.114 * b > 150;
}

/** A pixel tile in the reader's own lamp color with their nickname initial. */
export function PixelAvatar({ nickname, color }: { nickname: string; color?: string }) {
  const fill = color ?? DEFAULT_LAMP_COLOR;
  const initial = (Array.from(nickname.trim())[0] ?? "?").toUpperCase();
  return (
    <span className="pixel-avatar" aria-hidden="true" style={{ background: fill, color: isLight(fill) ? "#24251a" : "#f6ead0" }}>
      {initial}
    </span>
  );
}
