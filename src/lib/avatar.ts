// Attribution: Written with Claude Code (Anthropic, Claude Opus) under Jianyao Luo's direction,
// review and testing. See ATTRIBUTIONS.md.
import { supabase } from "./supabase";
import { rpc } from "./api";

/** Profile photos (2026-12-03): public-read bucket, random file names, square JPEG made on the device. */
export const AVATAR_BUCKET = "avatars";
export const AVATAR_SIZE = 320;
const MAX_BYTES = 250_000;
const BASE = import.meta.env.VITE_SUPABASE_URL;

export function avatarUrl(path: string | null | undefined) {
  return path && BASE ? `${BASE}/storage/v1/object/public/${AVATAR_BUCKET}/${path}` : null;
}

/** Crop rectangle in the source image's own pixels. */
export type CropRect = { sx: number; sy: number; size: number };

export async function cropToJpeg(img: HTMLImageElement, crop: CropRect): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = AVATAR_SIZE;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas");
  ctx.imageSmoothingQuality = "high";
  ctx.fillStyle = "#f6ead0"; // transparent PNGs get a parchment background
  ctx.fillRect(0, 0, AVATAR_SIZE, AVATAR_SIZE);
  ctx.drawImage(img, crop.sx, crop.sy, crop.size, crop.size, 0, 0, AVATAR_SIZE, AVATAR_SIZE);
  for (const quality of [0.86, 0.75, 0.6, 0.45]) {
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    if (blob && blob.size <= MAX_BYTES) return blob;
  }
  throw new Error("too_large");
}

type Result = { ok: true } | { ok: false; code: string };

function uploadCode(message: string) {
  return /Failed to fetch|NetworkError|Load failed|network/i.test(message) ? "network" : "avatar_upload";
}

/** Upload, point the profile at it, then delete the previous file. */
export async function saveAvatar(blob: Blob): Promise<Result> {
  if (!supabase) return { ok: false, code: "not_configured" };
  if (navigator.onLine === false) return { ok: false, code: "offline" };
  const bucket = supabase.storage.from(AVATAR_BUCKET);
  const name = `${crypto.randomUUID().replace(/-/g, "")}.jpg`;
  const up = await bucket.upload(name, blob, { contentType: "image/jpeg", cacheControl: "31536000", upsert: false });
  if (up.error) return { ok: false, code: uploadCode(up.error.message) };
  const r = await rpc<{ avatar_path: string | null; previous: string | null }>("set_avatar", { p_path: name });
  if (!r.ok) {
    await bucket.remove([name]).catch(() => undefined);
    return { ok: false, code: r.code };
  }
  if (r.previous) await bucket.remove([r.previous]).catch(() => undefined);
  return { ok: true };
}

/** Back to the nickname initial. */
export async function removeAvatar(): Promise<Result> {
  if (!supabase) return { ok: false, code: "not_configured" };
  const r = await rpc<{ avatar_path: null; previous: string | null }>("set_avatar", { p_path: null });
  if (!r.ok) return { ok: false, code: r.code };
  if (r.previous) await supabase.storage.from(AVATAR_BUCKET).remove([r.previous]).catch(() => undefined);
  return { ok: true };
}
