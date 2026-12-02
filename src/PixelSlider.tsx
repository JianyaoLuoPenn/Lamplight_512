import { useEffect, useRef, useState } from "react";
import { Lamp } from "./PixelArt";

/** Existing lamp slider artwork; continuous drag with a discrete committed value. */
export function PixelSlider({ id, label, value, labels, descriptions, onChange, onCommit, showValue = true }: {
  id: string; label: string; value: number; labels: readonly string[];
  descriptions?: readonly string[]; onChange: (value: number) => void; onCommit?: (value: number) => void;
  /** Show the large "current choice · n / count" heading above the slider. */
  showValue?: boolean;
}) {
  const [draft, setDraft] = useState(value);
  const dragging = useRef(false);
  const count = labels.length;
  const snap = (n: number) => Math.max(1, Math.min(count, Math.round(n)));
  useEffect(() => { if (!dragging.current) setDraft(value); }, [value]);
  function finish() {
    if (!dragging.current) return;
    dragging.current = false; setDraft(snap(draft)); onChange(snap(draft)); onCommit?.(snap(draft));
  }
  return <div className="pixel-choice-slider">
    {showValue && <div className="mode-value"><Lamp /><strong>{labels[value - 1]}</strong><span>{value} / {count}</span></div>}
    <div className="mode-slider">
      <div className="slider-track" aria-hidden="true">{labels.map((name, i) => <span key={name} className="slider-tick" style={{ left: `${i / (count - 1) * 100}%` }} />)}</div>
      <input id={id} type="range" min={1} max={count} step={0.01} value={draft}
        aria-label={label} aria-valuetext={`${snap(draft)} — ${labels[snap(draft) - 1]}`}
        onPointerDown={() => { dragging.current = true; }}
        onChange={(e) => { const n = Number(e.target.value); setDraft(n); onChange(snap(n)); }}
        onPointerUp={finish} onPointerCancel={() => { dragging.current = false; setDraft(value); }} onBlur={() => { dragging.current = false; }}
        onKeyUp={(e) => { if (["ArrowRight", "ArrowLeft", "ArrowUp", "ArrowDown", "Home", "End"].includes(e.key)) onCommit?.(snap(draft)); }}
        onKeyDown={(e) => {
          const next = e.key === "Home" ? 1 : e.key === "End" ? count : ["ArrowRight", "ArrowUp"].includes(e.key) ? snap(draft) + 1 : ["ArrowLeft", "ArrowDown"].includes(e.key) ? snap(draft) - 1 : null;
          if (next !== null) { e.preventDefault(); setDraft(snap(next)); onChange(snap(next)); }
        }} />
      <div className="slider-lamp" style={{ left: `${5 + ((draft - 1) / (count - 1)) * 90}%` }}><Lamp /></div>
    </div>
    <div className="slider-options" style={{ gridTemplateColumns: `repeat(${count}, minmax(0,1fr))` }}>
      {labels.map((name, i) => <button type="button" key={name} aria-pressed={value === i + 1} onClick={() => { setDraft(i + 1); onChange(i + 1); onCommit?.(i + 1); }}>{name}</button>)}
    </div>
    {descriptions && <p className="mode-description" id={`${id}-description`}>{descriptions[value - 1]}</p>}
  </div>;
}
