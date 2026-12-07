// Attribution: Written with Claude Code (Anthropic, Claude Opus) under Jianyao Luo's direction,
// review and testing; changes with Claude Code (Anthropic) under teammate Wenqing Zhao's
// (csmasteruu) direction (uu-dev branch, PR #1). See ATTRIBUTIONS.md.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Lamp, PixelIcon } from "./PixelArt";
import { FLOORS, MODES, SCHOOLS } from "./data";
import { api } from "./lib/api";
import type { Lamplight } from "./lib/useLamplight";
import { enablePush, hasPushSubscription, isStandalone, pushSupported } from "./lib/push";
import { contactError, formatDuration, lampColorFor, messageFor, passwordError, PARTNER_LABELS, REMINDER_MAX_MINUTES, REMINDER_MIN_MINUTES, reminderIntervalError, reminderMinutes, type Companion, type CompanionCard, type PreferenceVersion, type StudyRecord } from "./lib/rules";
import { NicknameScreen } from "./AuthScreens";
import { PixelAvatar } from "./PixelAvatar";
import { AvatarEditor } from "./AvatarEditor";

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
  const [card, setCard] = useState<{ who: Companion; from: HTMLElement } | null>(null);
  // Escape closes the companion card first, then the log.
  const ref = useDialog(() => (card ? closeCard() : onClose()));
  const [items, setItems] = useState<StudyRecord[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api.studyRecords().then((r) => (r.data ? setItems(r.data) : setError(messageFor(online ? "network" : "offline"))));
  }, [online]);
  function closeCard() {
    card?.from.focus({ preventScroll: true });
    setCard(null);
  }
  return (
    <>
      {createPortal(
        <div className="modal-backdrop" onClick={onClose}>
          <div ref={ref} className="parchment lp-sheet" role="dialog" aria-modal="true" aria-labelledby="log-title" onClick={(e) => e.stopPropagation()}>
            <button className="panel-close" aria-label="Close study log" onClick={onClose}><PixelIcon name="close" /></button>
            <div className="eyebrow">ONLY YOU CAN SEE THIS</div>
            <h2 id="log-title">Your study log</h2>
            {items?.some((r) => r.companions?.length) && <p className="lp-muted">Tap a name to see who you studied with.</p>}
            {error && <p className="auth-error" role="alert">{error}</p>}
            {!items && !error && <p className="lp-muted">Opening the register…</p>}
            {items?.length === 0 && <p className="lp-muted">Finished sessions will appear here.</p>}
            <ol className="lp-list">
              {items?.map((r) => (
                <li key={r.id} className="lp-record">
                  <time dateTime={r.started_at}>{dateFormat.format(new Date(r.started_at))}</time>
                  <strong>{formatDuration(r.duration_seconds)}</strong>
                  <small>{r.library_name} · {floorName(r.floor)} · {r.area}</small>
                  {r.companions?.length ? (
                    <div className="lp-companions">
                      <span>With</span>
                      {r.companions.map((c) => (
                        <button key={c.member_id} type="button" className="lp-companion" aria-label={`${c.nickname}: see their card`}
                          onClick={(e) => setCard({ who: c, from: e.currentTarget })}>
                          <PixelAvatar nickname={c.nickname} color={c.lamp_color} path={c.avatar_path} />{c.nickname}
                        </button>
                      ))}
                    </div>
                  ) : <small>On your own</small>}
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
      )}
      {card && <CompanionDialog who={card.who} online={online} onClose={closeCard} />}
    </>
  );
}

/** A study-log companion: avatar always; contact details only if they chose “Connect later: Yes” that session. */
function CompanionDialog({ who, online, onClose }: { who: Companion; online: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [card, setCard] = useState<CompanionCard | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>(".panel-close")?.focus();
    let live = true;
    api.companionCard(who.member_id).then((r) => {
      if (!live) return;
      if (r.ok) setCard(r.card);
      else setError(messageFor(r.code === "not_found" ? undefined : online ? r.code : "offline"));
    });
    return () => { live = false; };
  }, [who.member_id, online]);
  const name = card?.nickname ?? who.nickname;
  const school = card ? SCHOOLS.find((s) => s.id === card.school_group_id)?.name : undefined;
  const hasContact = !!(card?.phone || card?.email);
  return createPortal(
    <div className="modal-backdrop companion-backdrop" onClick={onClose}>
      <div ref={ref} className="parchment lp-sheet companion-card" role="dialog" aria-modal="true" aria-labelledby="companion-title" onClick={(e) => e.stopPropagation()}>
        <button className="panel-close" aria-label="Close" onClick={onClose}><PixelIcon name="close" /></button>
        <div className="eyebrow">STUDIED WITH YOU</div>
        <div className="companion-head">
          <PixelAvatar nickname={name} color={card?.lamp_color ?? who.lamp_color} path={card ? card.avatar_path : who.avatar_path} />
          <div>
            <h2 id="companion-title">{name}</h2>
            {card && (card.major || school) && <small>{[card.major, school].filter(Boolean).join(" · ")}</small>}
          </div>
        </div>
        {error && <p className="auth-error" role="alert">{error}</p>}
        {!card && !error && <p className="lp-muted">Finding their card…</p>}
        {card && !card.open_to_connect && (
          <div className="companion-status closed">
            <strong>Not open to connecting</strong>
            <p>{name} chose not to share contact details from this session.</p>
          </div>
        )}
        {card?.open_to_connect && !hasContact && (
          <div className="companion-status">
            <strong>Open to connecting</strong>
            <p>{name} hasn’t added contact details yet.</p>
          </div>
        )}
        {card?.open_to_connect && hasContact && (
          <div className="companion-status open">
            <strong>Open to connecting</strong>
            <dl className="companion-contact">
              {card.phone && <><dt>Phone</dt><dd><a href={`tel:${card.phone.replace(/[^0-9+]/g, "")}`}>{card.phone}</a></dd></>}
              {card.email && <><dt>Email</dt><dd><a href={`mailto:${card.email}`}>{card.email}</a></dd></>}
            </dl>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}

/** Contact details in account settings. Shown only to people you studied with while open to connecting. */
function ContactSettings({ lp, onClose }: { lp: Lamplight; onClose: () => void }) {
  const ref = useDialog(onClose);
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => {
    api.myContact().then((r) => {
      if (r.ok) { setPhone(r.phone); setEmail(r.email); setLoaded(true); }
      else setStatus({ ok: false, text: messageFor(r.code) });
    });
  }, []);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const problem = contactError(phone, email);
    if (problem) { setStatus({ ok: false, text: problem }); return; }
    setBusy(true);
    const r = await api.setMyContact(phone.trim(), email.trim());
    setBusy(false);
    if (!r.ok) { setStatus({ ok: false, text: messageFor(r.code) }); return; }
    setPhone(r.phone); setEmail(r.email);
    setStatus({ ok: true, text: r.phone || r.email ? "Saved." : "Removed. Nobody sees any contact details from you." });
  }
  return createPortal(
    <div className="modal-backdrop" onClick={onClose}>
      <div ref={ref} className="parchment lp-sheet" role="dialog" aria-modal="true" aria-labelledby="contact-title" onClick={(e) => e.stopPropagation()}>
        <button className="panel-close" aria-label="Close" onClick={onClose}><PixelIcon name="close" /></button>
        <h2 id="contact-title">Contact details</h2>
        <p className="lp-muted">Only people you’ve studied with can see these, and only for sessions where you chose “Connect later: Yes”. Leave both blank to share nothing.</p>
        <form onSubmit={submit} className="lp-password-form">
          <label className="auth-label" htmlFor="contact-phone">Phone <span className="lp-optional">(optional)</span></label>
          <input id="contact-phone" className="auth-input" type="tel" autoComplete="tel" inputMode="tel" maxLength={30}
            value={phone} onChange={(e) => setPhone(e.target.value)} disabled={busy || !loaded} placeholder="+1 215 555 0123" />
          <label className="auth-label" htmlFor="contact-email">Email <span className="lp-optional">(optional)</span></label>
          <input id="contact-email" className="auth-input" type="email" autoComplete="email" inputMode="email" maxLength={254}
            value={email} onChange={(e) => setEmail(e.target.value)} disabled={busy || !loaded} placeholder="you@upenn.edu" />
          {status && <p className={status.ok ? "lp-muted" : "auth-error"} role="status">{status.text}</p>}
          <button className="wood-button" type="submit" disabled={busy || !loaded || !lp.online}>{busy ? "Saving…" : "Save contact details"}</button>
        </form>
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
  const [editingContact, setEditingContact] = useState(false);
  const [editingPhoto, setEditingPhoto] = useState(false);
  const pref = lp.me?.latest_preference;
  const myColor = pref ? lampColorFor(pref.school_group_id, pref.major) : undefined;
  const nickname = lp.me?.profile?.nickname ?? "Reader";
  const photo = lp.me?.profile?.avatar_path ?? null;
  if (editingPhoto) {
    return <AvatarEditor nickname={nickname} color={myColor} path={photo} online={lp.online}
      onClose={() => setEditingPhoto(false)} onSaved={() => { void lp.actions.refresh(); setEditingPhoto(false); }} />;
  }
  if (editingContact) return <ContactSettings lp={lp} onClose={() => setEditingContact(false)} />;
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
        <div className="account-identity">
          <button type="button" className="account-photo" disabled={!lp.online} aria-label={photo ? "Change profile photo" : "Add a profile photo"} onClick={() => setEditingPhoto(true)}>
            <PixelAvatar nickname={nickname} color={myColor} path={photo} />
            <span className="account-photo-badge" aria-hidden="true">{photo ? "Edit" : "+ Photo"}</span>
          </button>
          <h2 id="account-title">{nickname}</h2>
        </div>
        <p className="lp-muted">Signed in as <strong>{lp.username ?? "your account"}</strong>. Only you see your username.</p>
        <div className="lp-actions">
          <button className="text-button" disabled={!lp.online} onClick={() => setRenaming(true)}>Change nickname <PixelIcon name="arrow" /></button>
          <button className="text-button" disabled={!lp.online} onClick={() => setChangingPassword(true)}>Change password <PixelIcon name="arrow" /></button>
          <button className="text-button" disabled={!lp.online} onClick={() => setEditingContact(true)}>Contact details <PixelIcon name="arrow" /></button>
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
