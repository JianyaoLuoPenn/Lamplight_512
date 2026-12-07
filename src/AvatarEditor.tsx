// Attribution: Written with Claude Code (Anthropic, Claude Opus) under Jianyao Luo's direction,
// review and testing. See ATTRIBUTIONS.md.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { PixelIcon } from "./PixelArt";
import { PixelAvatar } from "./PixelAvatar";
import { cropToJpeg, removeAvatar, saveAvatar } from "./lib/avatar";
import { messageFor } from "./lib/rules";

const MAX_ZOOM = 4;

/** Image placement inside the square frame, in CSS px: scale and top-left offset. */
type View = { scale: number; x: number; y: number };

function coverScale(img: HTMLImageElement, frame: number) {
  return frame / Math.min(img.naturalWidth, img.naturalHeight);
}

/** Keep the photo covering the whole frame. */
function clamp(v: View, img: HTMLImageElement, frame: number): View {
  const w = img.naturalWidth * v.scale, h = img.naturalHeight * v.scale;
  return { scale: v.scale, x: Math.min(0, Math.max(frame - w, v.x)), y: Math.min(0, Math.max(frame - h, v.y)) };
}

/** Zoom about a point in the frame (the centre, or between two fingers). */
function zoomTo(v: View, scale: number, px: number, py: number, img: HTMLImageElement, frame: number): View {
  const min = coverScale(img, frame);
  const next = Math.min(min * MAX_ZOOM, Math.max(min, scale));
  const k = next / v.scale;
  return clamp({ scale: next, x: px - (px - v.x) * k, y: py - (py - v.y) * k }, img, frame);
}

/**
 * Profile photo: the nickname initial is the default. Choosing a photo opens a
 * framing step (drag to move, pinch / slider to zoom) before anything uploads.
 */
export function AvatarEditor({ nickname, color, path, online, onClose, onSaved }: {
  nickname: string; color?: string; path?: string | null; online: boolean; onClose: () => void; onSaved: () => void;
}) {
  const dialog = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [frame, setFrame] = useState(0);
  const [view, setView] = useState<View | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const objectUrl = useRef<string | null>(null);

  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    dialog.current?.querySelector<HTMLElement>(".panel-close")?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close.current(); };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
    };
  }, []);

  // Measure the square frame once the framing step shows, and on resize.
  useLayoutEffect(() => {
    const el = frameRef.current;
    if (!el || !img) return;
    const measure = () => setFrame(el.clientWidth);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [img]);

  // Start centred at "cover" whenever the photo or frame size changes.
  useEffect(() => {
    if (!img || !frame) return;
    const scale = coverScale(img, frame);
    setView({ scale, x: (frame - img.naturalWidth * scale) / 2, y: (frame - img.naturalHeight * scale) / 2 });
  }, [img, frame]);

  async function pick(file: File | undefined) {
    if (!file) return;
    setError(null);
    if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
    const url = URL.createObjectURL(file);
    objectUrl.current = url;
    const next = new Image();
    next.src = url;
    try {
      await next.decode(); // modern browsers apply the photo's EXIF rotation
      if (!next.naturalWidth || !next.naturalHeight) throw new Error("empty");
      setView(null);
      setImg(next);
    } catch {
      setError(messageFor("avatar_unreadable"));
    }
  }

  function onPointerDown(e: React.PointerEvent) {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
  }
  function onPointerMove(e: React.PointerEvent) {
    const map = pointers.current;
    const prev = map.get(e.pointerId);
    if (!prev || !img || !view) return;
    const rect = frameRef.current!.getBoundingClientRect();
    if (map.size >= 2) {
      const [a, b] = [...map.entries()].map(([id, p]) => (id === e.pointerId ? { x: e.clientX, y: e.clientY } : p));
      const [pa, pb] = [...map.values()];
      const before = Math.hypot(pa.x - pb.x, pa.y - pb.y) || 1;
      const after = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      const cx = (a.x + b.x) / 2 - rect.left, cy = (a.y + b.y) / 2 - rect.top;
      setView((v) => v && zoomTo(v, v.scale * (after / before), cx, cy, img, frame));
    } else {
      setView((v) => v && clamp({ ...v, x: v.x + e.clientX - prev.x, y: v.y + e.clientY - prev.y }, img, frame));
    }
    map.set(e.pointerId, { x: e.clientX, y: e.clientY });
  }
  function onPointerUp(e: React.PointerEvent) {
    pointers.current.delete(e.pointerId);
  }
  function onWheel(e: React.WheelEvent) {
    if (!img || !view) return;
    const rect = frameRef.current!.getBoundingClientRect();
    setView((v) => v && zoomTo(v, v.scale * Math.exp(-e.deltaY / 400), e.clientX - rect.left, e.clientY - rect.top, img, frame));
  }
  function onKeyDown(e: React.KeyboardEvent) {
    if (!img || !view) return;
    const step = e.shiftKey ? 30 : 10;
    const moves: Record<string, [number, number]> = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
    const m = moves[e.key];
    if (m) { e.preventDefault(); setView((v) => v && clamp({ ...v, x: v.x + m[0], y: v.y + m[1] }, img, frame)); }
    if (e.key === "+" || e.key === "=") setView((v) => v && zoomTo(v, v.scale * 1.15, frame / 2, frame / 2, img, frame));
    if (e.key === "-") setView((v) => v && zoomTo(v, v.scale / 1.15, frame / 2, frame / 2, img, frame));
  }

  async function save() {
    if (!img || !view || !frame) return;
    setBusy(true);
    setError(null);
    try {
      const blob = await cropToJpeg(img, { sx: -view.x / view.scale, sy: -view.y / view.scale, size: frame / view.scale });
      const r = await saveAvatar(blob);
      if (!r.ok) { setError(messageFor(r.code)); setBusy(false); return; }
      onSaved();
    } catch {
      setError(messageFor("avatar_unreadable"));
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    setError(null);
    const r = await removeAvatar();
    setBusy(false);
    if (!r.ok) setError(messageFor(r.code));
    else onSaved();
  }

  const min = img && frame ? coverScale(img, frame) : 1;
  const zoom = view ? view.scale / min : 1;

  return createPortal(
    <div className="modal-backdrop" onClick={onClose}>
      <div ref={dialog} className="parchment lp-sheet avatar-editor" role="dialog" aria-modal="true" aria-labelledby="avatar-title" onClick={(e) => e.stopPropagation()}>
        <button className="panel-close" aria-label="Close" onClick={onClose}><PixelIcon name="close" /></button>
        <input ref={fileInput} type="file" accept="image/*" hidden onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} />
        {!img ? (
          <>
            <div className="eyebrow">YOUR LIBRARY CARD</div>
            <h2 id="avatar-title">Profile photo</h2>
            <div className="avatar-current"><PixelAvatar nickname={nickname} color={color} path={path} /></div>
            <p className="lp-muted">People at your table and in the study logs of people you studied with see this next to your nickname. Without a photo, your initial is shown.</p>
            {error && <p className="auth-error" role="alert">{error}</p>}
            <button className="wood-button" disabled={busy || !online} onClick={() => fileInput.current?.click()}>
              {path ? "Choose a new photo" : "Choose a photo"}
            </button>
            {path && <button className="text-button avatar-remove" disabled={busy || !online} onClick={() => void remove()}>
              {busy ? "Removing…" : "Remove photo, use my initial"}
            </button>}
          </>
        ) : (
          <>
            <div className="eyebrow">FRAME YOUR PHOTO</div>
            <h2 id="avatar-title">Choose what shows</h2>
            <p className="lp-muted">Drag to move. Pinch or use the slider to zoom.</p>
            <div ref={frameRef} className="avatar-crop" tabIndex={0} role="application"
              aria-label="Photo framing area. Arrow keys move the photo, plus and minus zoom."
              onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
              onWheel={onWheel} onKeyDown={onKeyDown}>
              {view && <img src={img.src} alt="" draggable={false}
                style={{ width: img.naturalWidth * view.scale, height: img.naturalHeight * view.scale, transform: `translate(${view.x}px, ${view.y}px)` }} />}
              <span className="avatar-crop-grid" aria-hidden="true" />
            </div>
            <label className="avatar-zoom">
              <span>Zoom</span>
              <input type="range" min={1} max={MAX_ZOOM} step={0.01} value={zoom} disabled={busy}
                onChange={(e) => { if (img && view) setView(zoomTo(view, min * Number(e.target.value), frame / 2, frame / 2, img, frame)); }} />
            </label>
            {error && <p className="auth-error" role="alert">{error}</p>}
            <button className="wood-button" disabled={busy || !online || !view} onClick={() => void save()}>
              {busy ? "Saving…" : "Use this photo"}
            </button>
            <button className="text-button" disabled={busy} onClick={() => fileInput.current?.click()}>Choose another photo</button>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
