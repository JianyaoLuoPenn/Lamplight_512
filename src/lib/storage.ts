// Attribution: Written with Claude Code (Anthropic, Claude Opus) under Jianyao Luo's direction,
// review and testing. See ATTRIBUTIONS.md.
// Per-account local cache. Keys are namespaced by user id and wiped on sign-out.
const PREFIX = "lamplight:v1:";

function key(userId: string, name: string) {
  return `${PREFIX}${userId}:${name}`;
}

export function readLocal<T>(userId: string | null, name: string): T | null {
  if (!userId) return null;
  try {
    const raw = localStorage.getItem(key(userId, name));
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export function writeLocal(userId: string | null, name: string, value: unknown) {
  if (!userId) return;
  try {
    if (value === null || value === undefined) localStorage.removeItem(key(userId, name));
    else localStorage.setItem(key(userId, name), JSON.stringify(value));
  } catch {
    /* storage full or unavailable: cache is best-effort */
  }
}

/** Removes every Lamplight cache entry for every account (used on sign-out). */
export function clearAllLocal() {
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith(PREFIX)) localStorage.removeItem(k);
    for (const k of Object.keys(sessionStorage)) if (k.startsWith(PREFIX)) sessionStorage.removeItem(k);
  } catch {
    /* ignore */
  }
}
