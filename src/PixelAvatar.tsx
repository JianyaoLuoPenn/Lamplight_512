// Attribution: Written with Claude Code (Anthropic, Claude Opus) under Jianyao Luo's direction,
// review and testing. See ATTRIBUTIONS.md.
import { useState } from "react";
import { avatarUrl } from "./lib/avatar";
import { DEFAULT_LAMP_COLOR } from "./lib/rules";

function isLight(hex: string) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return false;
  const n = parseInt(m[1], 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  return 0.299 * r + 0.587 * g + 0.114 * b > 150;
}

/**
 * The reader's photo in a pixel frame, or by default a tile in their lamp color
 * with their nickname initial (also the fallback if the photo can't load).
 */
export function PixelAvatar({ nickname, color, path, className }: { nickname: string; color?: string; path?: string | null; className?: string }) {
  const fill = color ?? DEFAULT_LAMP_COLOR;
  const initial = (Array.from(nickname.trim())[0] ?? "?").toUpperCase();
  const src = avatarUrl(path);
  const [failed, setFailed] = useState<string | null>(null);
  const photo = src && failed !== src;
  return (
    <span className={`pixel-avatar${photo ? " has-photo" : ""}${className ? ` ${className}` : ""}`} aria-hidden="true"
      style={{ background: fill, color: isLight(fill) ? "#24251a" : "#f6ead0" }}>
      {photo ? <img src={src} alt="" loading="lazy" decoding="async" draggable={false} onError={() => setFailed(src)} /> : initial}
    </span>
  );
}
