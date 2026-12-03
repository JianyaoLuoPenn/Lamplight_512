import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Coffee, Lamp, PixelIcon, PixelScene } from "./PixelArt";
import { academicLampColor, lampBrightness, MODE_DESCRIPTIONS, SCHOOLS } from "./data";
import { formatStudyDuration } from "./session";
import { elapsedStudyMs, formatDuration, lampColorFor, type Membership, type PendingEnd, type StudyRecord } from "./lib/rules";

/** Elapsed time is always derived from the persisted server arrival time, never accumulated. */
export function StudyClock({ arrivedAt, offset, now, together = false, frozenAt }: {
  arrivedAt: string | null; offset: number; now: number; together?: boolean; frozenAt?: number;
}) {
  const elapsed = elapsedStudyMs(arrivedAt, frozenAt ?? now, offset);
  return (
    <div className="study-clock">
      <svg viewBox="0 0 32 36" className="pocket-watch" shapeRendering="crispEdges" aria-hidden="true">
        <path d="M12 0h8v3h-8zm-3 3h14v5h4v4h3v17h-4v4H6v-4H2V12h3V8h4z" fill="#8f743e" />
        <path d="M10 9h12v3h4v16h-4v3H10v-3H6V12h4z" fill="#d8c38b" />
        <path d="M15 13h2v10h7v2h-9zM8 19h2v2H8zm14-5h2v2h-2z" fill="#5a5334" />
        <path className="watch-tick" d="M16 20h2v7h-2z" fill="#b08346" />
      </svg>
      <div>
        <span>{together ? "Studying together" : "Study time"}</span>
        <time data-started-at={arrivedAt ?? ""} data-elapsed-seconds={Math.floor(elapsed / 1000)}>{formatStudyDuration(elapsed)}</time>
      </div>
    </div>
  );
}

export function SessionConfirmation({ onKeep, onEnd, title = "Ready to end your study session?", description,
  confirmText = "Finish Studying", keepText = "Keep Studying", busy = false, className = "", icon = "book", children }: {
  onKeep: () => void; onEnd: () => void; title?: string; description?: string; confirmText?: string; keepText?: string; busy?: boolean;
  className?: string; icon?: Parameters<typeof PixelIcon>[0]["name"]; children?: ReactNode;
}) {
  const titleId = useId();
  const ref = useRef<HTMLDivElement>(null);
  const keep = useRef(onKeep);
  keep.current = onKeep;
  useEffect(() => {
    const before = document.activeElement as HTMLElement;
    ref.current?.querySelector<HTMLButtonElement>("button")?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") keep.current();
      if (e.key === "Tab") {
        const buttons = Array.from(ref.current?.querySelectorAll<HTMLButtonElement>("button") ?? []);
        if (e.shiftKey && document.activeElement === buttons[0]) { e.preventDefault(); buttons[buttons.length - 1]?.focus(); }
        else if (!e.shiftKey && document.activeElement === buttons[buttons.length - 1]) { e.preventDefault(); buttons[0]?.focus(); }
      }
    };
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("keydown", key); before?.focus(); };
  }, []);
  return createPortal(
    <div className="modal-backdrop">
      <div ref={ref} className={`parchment exit-confirmation ${className}`} role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <PixelIcon name={icon} />
        <h2 id={titleId}>{title}</h2>
        {description && <p>{description}</p>}
        {children}
        <button className="wood-button" onClick={onKeep} disabled={busy}>{keepText}</button>
        <button className="text-button" onClick={onEnd} disabled={busy}>{busy ? "One moment…" : confirmText}</button>
      </div>
    </div>, document.body,
  );
}

function GroupSchool({ id }: { id: string }) {
  const school = SCHOOLS.find((s) => s.id === id);
  if (!school) return null;
  return <span className="school-label"><span className="school-swatch" style={{ background: school.color }} />{school.name}</span>;
}

export function MatchedScreen({ membership }: { membership: Membership }) {
  const s = membership.snapshot;
  const color = lampColorFor(s.school_group_id, s.major);
  return <section className="connected matched-screen">
    <div className="scene-heading"><div className="eyebrow">MATCH FOUND!</div><h1>A shared table. A new chapter.</h1><p>{membership.table?.area}</p></div>
    <div className="desk-world connection-world v2-single-lamp-world"><PixelScene scene="desk" value={lampBrightness(s.study_mode_level)} lightColor={color} /><Lamp quietness={s.study_mode_level} color={color} className="v2-single-connected" /><Coffee className="desk-coffee" /></div>
    <div className="parchment connected-dialogue"><h2>You’ve found your study group.</h2><GroupSchool id={s.school_group_id} /><p>Settling into your study room…</p></div>
  </section>;
}

export function StudyRoom({ membership, offset, now, online, ending, onBrowse, onEnd, notice }: {
  membership: Membership; offset: number; now: number; online: boolean; ending: boolean; onBrowse: () => void; onEnd: () => void;
  notice?: ReactNode;
}) {
  const [exitOpen, setExitOpen] = useState(false);
  const members = membership.members ?? [];
  const s = membership.snapshot;
  const together = members.length > 1;
  return <section className={`study-room ${ending ? "room-ending" : ""}`}>
    <div className="study-room-top"><StudyClock arrivedAt={membership.arrived_at} offset={offset} now={now} together={together} />
      <div className="table-session-actions"><button className="text-button study-browse-map" disabled={ending} onClick={onBrowse} aria-label="Open the map to browse or change table">Map · Change table <PixelIcon name="arrow" /></button></div></div>
    <div className="study-room-heading"><h1>{together ? "Studying Together" : "Studying Solo"}</h1><p>{MODE_DESCRIPTIONS[s.study_mode_level - 1]}</p>
      {!online && <p className="lp-offline-note" role="status">Offline — your timer keeps running and your seat stays held.</p>}
      {notice}</div>
    <div className="study-art-stage"><div className="desk-world study-room-world"><PixelScene scene="study-room" value={ending ? 0 : lampBrightness(s.study_mode_level)} lightColor={lampColorFor(s.school_group_id, s.major)} />
      <div className="room-member-lamps" aria-label={`${Math.max(1, members.length)} lamps, one per student`}>
        {(members.length ? members : [{ member_id: membership.id, school_group_id: s.school_group_id, major: s.major, study_mode_level: s.study_mode_level, nickname: s.nickname }]).map((m) =>
          <Lamp key={m.member_id} on={!ending} quietness={m.study_mode_level} color={academicLampColor(m.school_group_id, m.major)} />)}
      </div><Coffee className="desk-coffee" /></div></div>
    <div className="study-end-actions"><button className="wood-button" disabled={ending} onClick={() => setExitOpen(true)}>End Study <PixelIcon name="check" /></button></div>
    {exitOpen && <SessionConfirmation
      description={online ? undefined : "You’re offline. We’ll save your end time now and sync it when you reconnect."}
      onKeep={() => setExitOpen(false)} onEnd={() => { setExitOpen(false); onEnd(); }} />}
  </section>;
}

export function CompletedScreen({ record, pending, onBack, onEdit, onLog }: {
  record: StudyRecord | null; pending: PendingEnd | null; onBack: () => void; onEdit: () => void; onLog: () => void;
}) {
  const seconds = record ? record.duration_seconds
    : pending?.arrivedAt ? Math.max(0, (Date.parse(pending.endedAt) - Date.parse(pending.arrivedAt)) / 1000) : 0;
  const lampColor = record ? undefined : academicLampColor(pending?.schoolGroupId ?? "", pending?.major);
  return <section className="study-completed" aria-labelledby="completion-title">
    <div className="scene-heading"><h1 id="completion-title">A chapter well studied.</h1></div>
    <div className="study-art-stage completed-art-stage"><div className="desk-world study-room-world completed-desk"><PixelScene scene="study-room" value={0} /><div className="room-lamps lamp-count-1"><Lamp on={false} color={lampColor} className="room-lamp" style={{ left: "50%", width: "29%" }} /></div><Coffee className="desk-coffee" /></div></div>
    <div className="parchment completion-note"><PixelIcon name="book" /><h2>A little light. Real progress.</h2><p>You studied for</p>
      <time className="completed-duration" data-duration-ms={Math.round(seconds * 1000)}>{formatDuration(seconds)}</time>
      {pending && <p className="lp-pending" role="status"><strong>Waiting to sync.</strong> Until you reconnect, Lamplight may still show your seat as taken and may still send a reminder.</p>}
      <button className="wood-button" onClick={onBack}>Back to the Library <PixelIcon name="arrow" /></button>
      <button className="text-button completion-front-desk" onClick={onEdit}>Front Desk · change preferences <PixelIcon name="book" /></button>
      <button className="text-button" onClick={onLog}>Study log <PixelIcon name="book" /></button>
    </div>
  </section>;
}
