import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Lamp, PixelIcon } from "./PixelArt";
import { FLOORS, MODES, SCHOOLS } from "./data";
import { api } from "./lib/api";
import type { Lamplight } from "./lib/useLamplight";
import { enablePush, hasPushSubscription, isStandalone, pushSupported } from "./lib/push";
import { formatDuration, lampColorFor, messageFor, passwordError, PARTNER_LABELS, REMINDER_MAX_MINUTES, REMINDER_MIN_MINUTES, reminderIntervalError, reminderMinutes, type PreferenceVersion, type StudyRecord } from "./lib/rules";
import { NicknameScreen } from "./AuthScreens";

function useDialog(onClose: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>("button, [href], input")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close.current();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      before?.focus?.({ preventScroll: true });
    };
  }, []);
  return ref;
}

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
const schoolName = (id: string) => SCHOOLS.find((s) => s.id === id)?.name ?? "School not set";
const floorName = (floor: number) => FLOORS.find((f) => f.id === floor)?.label ?? `${floor}F`;

export function PreferenceSummary({ v }: { v: Pick<PreferenceVersion, "study_mode_level" | "school_group_id" | "major" | "course" | "partner_preference" | "open_to_connect"> }) {
  return (
    <div className="pref-summary">
      <Lamp quietness={v.study_mode_level} color={lampColorFor(v.school_group_id, v.major)} />
      <span>
        <strong>{v.major || schoolName(v.school_group_id)}</strong>
        <small>{schoolName(v.school_group_id)}{v.course ? ` · ${v.course}` : ""}</small>
        <small>Q{v.study_mode_level} · {MODES[v.study_mode_level - 1]}</small>
        <small>{PARTNER_LABELS[v.partner_preference]} · Connect later: {v.open_to_connect ? "Yes" : "No"}</small>
      </span>
    </div>
  );
}

/**
 * Private preference history (2026-12-02, uu-dev). Tapping an entry only fills in the front-desk form;
 * nothing is saved until the person confirms with the form's last arrow, which saves a new current
 * version (save_preferences skips a duplicate). Past entries are never changed.
 */
export function PreferenceHistory({ lp, onClose, onPick }: { lp: Lamplight; onClose: () => void; onPick: (v: PreferenceVersion) => void }) {
  const ref = useDialog(onClose);
  const [items, setItems] = useState<PreferenceVersion[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api.preferenceHistory().then((r) => (r.data ? setItems(r.data) : setError(messageFor(r.code === "network" ? "network" : undefined))));
  }, []);
  const latest = lp.me?.latest_preference?.id;
  return createPortal(
    <div className="modal-backdrop" onClick={onClose}>
      <div ref={ref} className="parchment lp-sheet" role="dialog" aria-modal="true" aria-labelledby="history-title" onClick={(e) => e.stopPropagation()}>
        <button className="panel-close" aria-label="Close preference history" onClick={onClose}><PixelIcon name="close" /></button>
        <div className="eyebrow">ONLY YOU CAN SEE THIS</div>
        <h2 id="history-title">Past preferences</h2>
        <p className="lp-muted">Tap one to fill in your answers. Nothing is saved until you confirm.</p>
        {error && <p className="auth-error" role="alert">{error}</p>}
        {!items && !error && <p className="lp-muted">Opening the register…</p>}
        {items?.length === 0 && <p className="lp-muted">No saved preferences yet.</p>}
        <ol className="lp-list history-pick-list">
          {items?.map((v) => {
            const when = dateFormat.format(new Date(v.created_at));
            return (
              <li key={v.id}>
                <button type="button" className="history-pick" aria-label={`Fill in my preferences from ${when}`} onClick={() => onPick(v)}>
                  <span className="history-pick-top">
                    <time dateTime={v.created_at}>{when}</time>
                    {v.id === latest && <span className="history-tag">Current</span>}
                    {v.adopted_from && <span className="history-tag">Reused</span>}
                  </span>
                  <PreferenceSummary v={v} />
                  <PixelIcon name="arrow" className="history-pick-arrow" />
                </button>
              </li>
            );
          })}
        </ol>
      </div>
    </div>,
    document.body,
  );
}

export function StudyLog({ onClose, online }: { onClose: () => void; online: boolean }) {
  const ref = useDialog(onClose);
  const [items, setItems] = useState<StudyRecord[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api.studyRecords().then((r) => (r.data ? setItems(r.data) : setError(messageFor(online ? "network" : "offline"))));
  }, [online]);
  return createPortal(
    <div className="modal-backdrop" onClick={onClose}>
      <div ref={ref} className="parchment lp-sheet" role="dialog" aria-modal="true" aria-labelledby="log-title" onClick={(e) => e.stopPropagation()}>
        <button className="panel-close" aria-label="Close study log" onClick={onClose}><PixelIcon name="close" /></button>
        <div className="eyebrow">ONLY YOU CAN SEE THIS</div>
        <h2 id="log-title">Your study log</h2>
        {error && <p className="auth-error" role="alert">{error}</p>}
        {!items && !error && <p className="lp-muted">Opening the register…</p>}
        {items?.length === 0 && <p className="lp-muted">Finished sessions will appear here.</p>}
        <ol className="lp-list">
          {items?.map((r) => (
            <li key={r.id} className="lp-record">
              <time dateTime={r.started_at}>{dateFormat.format(new Date(r.started_at))}</time>
              <strong>{formatDuration(r.duration_seconds)}</strong>
              <small>{r.library_name} · {floorName(r.floor)} · {r.area}</small>
              {r.end_reason === "swapped" && <small>Ended by changing tables</small>}
              {r.end_requested_at && Math.abs(Date.parse(r.synced_at) - Date.parse(r.end_requested_at)) > 60_000 && (
                <small>Ended {dateFormat.format(new Date(r.ended_at))} · synced {dateFormat.format(new Date(r.synced_at))}</small>
              )}
            </li>
          ))}
        </ol>
      </div>
    </div>,
    document.body,
  );
}

export const PUSH_MESSAGES = {
  enabled: "Lock-screen reminders are on for this device.",
  denied: "Notifications are blocked. You can allow them in Settings → Notifications → Lamplight. In-app reminders still work.",
  unsupported: "This browser can’t receive push reminders. In-app reminders still work while Lamplight is open.",
  "not-installed": "On iPhone, add Lamplight to your Home Screen first (Share → Add to Home Screen), then open it from there.",
  "no-key": "Push reminders aren’t configured for this deployment yet. In-app reminders still work.",
  error: "We couldn’t register this device. Please try again.",
} as const;

function ReminderSettings({ lp }: { lp: Lamplight }) {
  const enabled = !!lp.me?.profile?.reminders_enabled;
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [subscribed, setSubscribed] = useState<boolean | null>(null);
  const canPush = pushSupported();
  const minutes = reminderMinutes(lp.me?.profile);
  const [draft, setDraft] = useState(String(minutes));
  useEffect(() => setDraft(String(minutes)), [minutes]);

  async function saveInterval() {
    const value = Number(draft);
    if (value === minutes) return;
    const problem = reminderIntervalError(value);
    if (problem) { setStatus(problem); setDraft(String(minutes)); return; }
    setBusy(true);
    setStatus(null);
    const result = await lp.actions.setReminderInterval(value);
    setBusy(false);
    setStatus(result.ok ? `Reminders every ${value} mins.` : messageFor(result.code));
    if (!result.ok) setDraft(String(minutes));
  }

  useEffect(() => {
    let live = true;
    void hasPushSubscription().then((value) => { if (live) setSubscribed(value); }).catch(() => undefined);
    return () => { live = false; };
  }, [enabled]);

  /** Must run straight from the tap: iOS only shows the permission prompt during a user gesture. */
  async function registerDevice() {
    if (!canPush) return isStandalone() ? "unsupported" : "not-installed";
    const outcome = await enablePush();
    setSubscribed(outcome === "enabled");
    return outcome;
  }

  async function toggle() {
    setBusy(true);
    setStatus(null);
    if (enabled) {
      const result = await lp.actions.setReminders(false);
      setBusy(false);
      if (!result.ok) setStatus(messageFor(result.code));
      return;
    }
    const outcome = subscribed ? "enabled" : await registerDevice();
    const result = await lp.actions.setReminders(true);
    setBusy(false);
    setStatus(!result.ok ? messageFor(result.code) : PUSH_MESSAGES[outcome]);
  }

  async function retryDevice() {
    setBusy(true);
    setStatus(null);
    const outcome = await registerDevice();
    setBusy(false);
    setStatus(PUSH_MESSAGES[outcome]);
  }

  return (
    <div className="lp-reminders">
      <div className="toggle-row">
        <span className="field-label" id="reminder-label">Study reminders</span>
        <button type="button" role="switch" aria-labelledby="reminder-label" aria-checked={enabled} disabled={busy || !lp.online}
          className={`pixel-toggle social-toggle ${enabled ? "on" : ""}`} onClick={() => void toggle()}>
          <span className="toggle-knob" /><span>{enabled ? "On" : "Off"}</span>
        </button>
      </div>
      <p className="lp-muted">A gentle note every {minutes} mins you’ve been checked in. It never ends your session or frees your seat.</p>
      {enabled && <form className="lp-interval" onSubmit={(e) => { e.preventDefault(); void saveInterval(); }}>
        <label htmlFor="reminder-interval">Every</label>
        <input id="reminder-interval" className="auth-input" type="number" inputMode="numeric" min={REMINDER_MIN_MINUTES} max={REMINDER_MAX_MINUTES} step={1}
          value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={() => void saveInterval()} disabled={busy || !lp.online} aria-describedby="reminder-interval-unit" />
        <span id="reminder-interval-unit">mins</span>
        {Number(draft) !== minutes && <button className="text-button" type="submit" disabled={busy || !lp.online}>Save</button>}
      </form>}
      {enabled && subscribed === false && (
        <button className="text-button" disabled={busy || !lp.online} onClick={() => void retryDevice()}>
          {canPush || isStandalone() ? "Turn on lock-screen notifications for this device" : "Lock-screen notifications (Home Screen app only)"} <PixelIcon name="arrow" />
        </button>
      )}
      {enabled && subscribed && !status && <p className="lp-muted">Lock-screen notifications are on for this device.</p>}
      {enabled && <p className="lp-fineprint">Push delivery depends on your network, iOS settings and Focus modes, and may arrive a minute or so late.</p>}
      {status && <p className="lp-muted" role="status">{status}</p>}
    </div>
  );
}

export function AccountPanel({ lp, onClose, onHistory, onLog }: { lp: Lamplight; onClose: () => void; onHistory: () => void; onLog: () => void }) {
  const ref = useDialog(onClose);
  const [renaming, setRenaming] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);
  if (changingPassword) return <ChangePassword lp={lp} onClose={() => setChangingPassword(false)} />;
  if (renaming) {
    return createPortal(
      <div className="modal-backdrop auth-modal" onClick={() => setRenaming(false)}>
        <div onClick={(e) => e.stopPropagation()}>
          <NicknameScreen lp={lp} initial={lp.me?.profile?.nickname ?? ""} onDone={() => setRenaming(false)} />
        </div>
      </div>,
      document.body,
    );
  }
  return createPortal(
    <div className="modal-backdrop" onClick={onClose}>
      <div ref={ref} className="parchment lp-sheet" role="dialog" aria-modal="true" aria-labelledby="account-title" onClick={(e) => e.stopPropagation()}>
        <button className="panel-close" aria-label="Close your library card" onClick={onClose}><PixelIcon name="close" /></button>
        <div className="eyebrow">YOUR LIBRARY CARD</div>
        <h2 id="account-title">{lp.me?.profile?.nickname ?? "Reader"}</h2>
        <p className="lp-muted">Signed in as <strong>{lp.username ?? "your account"}</strong>. Only you see your username.</p>
        <div className="lp-actions">
          <button className="text-button" disabled={!lp.online} onClick={() => setRenaming(true)}>Change nickname <PixelIcon name="arrow" /></button>
          <button className="text-button" disabled={!lp.online} onClick={() => setChangingPassword(true)}>Change password <PixelIcon name="arrow" /></button>
          <button className="text-button" onClick={onHistory}>Past preferences <PixelIcon name="book" /></button>
          <button className="text-button" onClick={onLog}>Study log <PixelIcon name="book" /></button>
        </div>
        <ReminderSettings lp={lp} />
        <button className="wood-button secondary" disabled={signingOut} onClick={async () => { setSigningOut(true); await lp.actions.signOut(); onClose(); }}>
          {signingOut ? "Signing out…" : "Sign out"}
        </button>
        <p className="lp-fineprint">Signing out clears Lamplight data saved on this device and stops reminders here. An active seat stays yours until you end it or it expires.</p>
      </div>
    </div>,
    document.body,
  );
}

function ChangePassword({ lp, onClose }: { lp: Lamplight; onClose: () => void }) {
  const ref = useDialog(onClose);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const problem = passwordError(password) ?? (password !== confirm ? "The two passwords don’t match." : null);
    if (problem) { setStatus({ ok: false, text: problem }); return; }
    setBusy(true);
    const { error } = await lp.actions.changePassword(password);
    setBusy(false);
    setStatus(error ? { ok: false, text: error } : { ok: true, text: "Password changed. Use it next time you sign in." });
    if (!error) { setPassword(""); setConfirm(""); }
  }
  return createPortal(
    <div className="modal-backdrop" onClick={onClose}>
      <div ref={ref} className="parchment lp-sheet" role="dialog" aria-modal="true" aria-labelledby="password-title" onClick={(e) => e.stopPropagation()}>
        <button className="panel-close" aria-label="Close" onClick={onClose}><PixelIcon name="close" /></button>
        <h2 id="password-title">Change password</h2>
        <form onSubmit={submit} className="lp-password-form">
          <input type="text" autoComplete="username" value={lp.username ?? ""} readOnly hidden />
          <label className="auth-label" htmlFor="new-password">New password</label>
          <input id="new-password" className="auth-input" type="password" autoComplete="new-password" maxLength={72}
            value={password} onChange={(e) => setPassword(e.target.value)} disabled={busy} />
          <label className="auth-label" htmlFor="confirm-password">Confirm new password</label>
          <input id="confirm-password" className="auth-input" type="password" autoComplete="new-password" maxLength={72}
            value={confirm} onChange={(e) => setConfirm(e.target.value)} disabled={busy} />
          {status && <p className={status.ok ? "lp-muted" : "auth-error"} role="status">{status.text}</p>}
          <button className="wood-button" type="submit" disabled={busy || !lp.online}>{busy ? "Saving…" : "Save password"}</button>
        </form>
      </div>
    </div>,
    document.body,
  );
}
