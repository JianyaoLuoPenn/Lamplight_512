import { useCallback, useEffect, useId, useMemo, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { createPortal } from "react-dom";
import { Coffee, Lamp, PixelIcon, PixelScene, StudyTable } from "./PixelArt";
import {
  MODES, SCHOOLS, FLOORS, LIBRARIES, schoolForMajor, academicLampColor,
  lampBrightness, tableLampAppearance, matchReason, type Place, type Preferences,
} from "./data";
import { defaultPreferences, type Scene } from "./session";
import { CompletedScreen, MatchedScreen, SessionConfirmation, StudyClock, StudyRoom } from "./StudyScreens";
import { PixelSlider } from "./PixelSlider";
import { MajorAutocomplete } from "./MajorAutocomplete";
import { FisherMap, type MapView } from "./FisherMap";
import { NicknameScreen, SignInScreen } from "./AuthScreens";
import { AccountPanel, PreferenceHistory, StudyLog } from "./AccountPanel";
import { UpdatePrompt } from "./UpdatePrompt";
import { PushNudge } from "./PushNudge";
import { PixelAvatar } from "./PixelAvatar";
import { FrontDeskBubble, FrontDeskHitArea } from "./FrontDesk";
import { useLamplight, type Lamplight } from "./lib/useLamplight";
import { readLocal, writeLocal } from "./lib/storage";
import { useFitToHeight } from "./lib/useFitToHeight";
import {
  AVAILABILITY_NOTICE, CROWDING_NOTICE, DISCLOSURE_NOTICE, SOLO_NOTICE, PARTNER_LABELS,
  completedIntervals, crowdingWarning, floorFreeSeats, formatCountdown, hasSoloMember, inAppReminderHour, lampColorFor, reminderMessage, reminderMinutes,
  messageFor, pendingEndAppliesTo, reservationRemainingMs, tableOccupancy, tableToPlace, versionToPreferences,
  partnerPreferenceFromSize, tableAccess, type CompanyNotice, type Membership, type PartnerPreference, type PreferenceVersion, type ServerTable,
} from "./lib/rules";
import "./v2.css";

const CHAPTERS: Partial<Record<Scene, string>> = {
  entrance: "I. THE THRESHOLD",
  signin: "II. THE REGISTER",
  nickname: "II. THE REGISTER",
  matched: "VII. A BRIGHTER CHAPTER",
};
const LIBRARY_NAME = LIBRARIES[0];

function Button({ children, onClick, className = "", disabled = false }: {
  children: React.ReactNode; onClick: () => void; className?: string; disabled?: boolean;
}) {
  return <button className={`wood-button ${className}`} onClick={onClick} disabled={disabled}>{children}</button>;
}

function floorLabel(floor: number) { return FLOORS.find((f) => f.id === floor)?.label ?? `${floor}F`; }

function ConfigMissing() {
  return <main className="app scene-entrance"><section className="auth-scene"><div className="parchment auth-card">
    <div className="eyebrow">THE LIBRARY IS CLOSED</div>
    <h2>Lamplight isn’t connected yet.</h2>
    <p>Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY, then rebuild. See README.md.</p>
  </div></section></main>;
}

function App() {
  const lp = useLamplight();
  if (!lp.configured) return <ConfigMissing />;
  return <LamplightApp lp={lp} />;
}

function LamplightApp({ lp }: { lp: Lamplight }) {
  const [scene, setScene] = useState<Scene>("entrance");
  const [preferences, setPreferencesState] = useState<Preferences>(defaultPreferences);
  const [floor, setFloorState] = useState(1);
  const [now, setNow] = useState(Date.now());
  const [toast, setToast] = useState<string | null>(null);
  const [panel, setPanel] = useState<"account" | "history" | "log" | null>(null);
  const [busy, setBusy] = useState(false);
  const [ending, setEnding] = useState(false);
  const [mapMemory, setMapMemory] = useState<Record<number, { view: MapView; selectedId: string | null }>>({});
  const [transition, setTransition] = useState(false);
  const [entering, setEntering] = useState(false);
  const [doors, setDoors] = useState(0);
  const [guide, setGuide] = useState(false);
  const [lampPulse, setLampPulse] = useState(false);
  const [lit, setLit] = useState(false);
  const [editingFrom, setEditingFrom] = useState<"lamp" | "map" | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const guideButton = useRef<HTMLButtonElement>(null);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const selfEnding = useRef(false);
  const endingTarget = useRef<Membership | null>(null);
  const later = (action: () => void, ms: number) => { const t = setTimeout(action, ms); timers.current.push(t); return t; };
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  // One clock for display only; every duration is derived from server timestamps.
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  useEffect(() => { document.title = "Lamplight — Find your people. Follow the light."; }, []);
  useEffect(() => { window.scrollTo({ top: 0, behavior: "instant" }); if (scene !== "lamp") setLampPulse(false); }, [scene]);

  // A session ended offline is treated as ended locally until the server confirms.
  const rawMembership = lp.membership;
  const locallyEnded = pendingEndAppliesTo(lp.pendingEnd, rawMembership);
  const reservationLeft = rawMembership?.status === "reserved" ? reservationRemainingMs(rawMembership.reserve_expires_at, now, lp.offset) : null;
  const membership: Membership | null = rawMembership && !locallyEnded && (rawMembership.status === "arrived" || (reservationLeft ?? 0) > 0) ? rawMembership : null;
  const profile = lp.me && lp.me.user_id === lp.userId ? lp.me.profile : undefined; // undefined = not loaded yet
  const canAct = lp.online;

  // Ask the server as soon as a hold runs out, rather than waiting for the poll.
  useEffect(() => { if (reservationLeft === 0) void lp.actions.refresh(); }, [reservationLeft === 0]); // eslint-disable-line react-hooks/exhaustive-deps

  // Restore the latest saved preferences whenever they change and the form is not open.
  const latestId = lp.me?.latest_preference?.id;
  useEffect(() => {
    if (scene === "reception" || !lp.me?.latest_preference) return;
    setPreferencesState(versionToPreferences(lp.me.latest_preference, LIBRARY_NAME));
  }, [latestId]); // eslint-disable-line react-hooks/exhaustive-deps

  const flash = useCallback((text: string) => { setToast(text); later(() => setToast((t) => (t === text ? null : t)), 6500); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function go(next: Scene) {
    setTransition(true);
    later(() => { setScene(next); setTransition(false); window.scrollTo({ top: 0, behavior: "instant" }); }, 360);
  }

  function sceneForAccount(): Scene {
    if (!lp.userId) return "signin";
    if (profile === null) return "nickname";
    if (membership?.status === "reserved") return "navigation";
    if (membership?.status === "arrived") return "study";
    return "reception";
  }

  // Route away from sign-in / nickname once the account is ready.
  useEffect(() => {
    if (scene === "signin" && lp.userId && profile !== undefined) setScene(profile ? sceneForAccount() : "nickname");
    if (scene === "nickname" && profile) setScene(sceneForAccount());
    if (!lp.userId && lp.authReady && !["entrance", "signin"].includes(scene)) setScene("entrance");
  }); // eslint-disable-line react-hooks/exhaustive-deps

  // Reopening the app (or tapping a reminder) restores the current session once.
  const restored = useRef(false);
  useEffect(() => {
    if (restored.current || !membership || scene !== "entrance") return;
    restored.current = true;
    setFloorState(membership.table?.floor ?? 1);
    setScene(membership.status === "arrived" ? "study" : "navigation");
  }, [membership, scene]);

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const onMessage = (event: MessageEvent) => {
      if (event.data?.type === "lamplight-resume" && membership) setScene(membership.status === "arrived" ? "study" : "navigation");
    };
    navigator.serviceWorker.addEventListener("message", onMessage);
    return () => navigator.serviceWorker.removeEventListener("message", onMessage);
  }, [membership]);

  // React to server-side changes: expiry, arrival or ending from another device.
  const previous = useRef<Membership | null>(null);
  useEffect(() => {
    const before = previous.current;
    previous.current = membership;
    if (selfEnding.current) return;
    if (before && !membership && ["navigation", "study", "matched"].includes(scene) && !locallyEnded) {
      flash(before.status === "reserved" ? messageFor("reservation_expired") : "Your study session ended on another device.");
      setScene("map");
    } else if (membership?.status === "arrived" && scene === "navigation") {
      setScene("study");
    }
  }, [membership?.id, membership?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  // 2026-12-02 (uu-dev): there is no "No active seat right now" page any more. Without an active seat,
  // the navigation and study screens go straight to the map (where that page's only button led).
  // While a session's ending animation plays, the study screen stays up until "completed".
  const studyMembership = membership?.status === "arrived" ? membership : ending ? endingTarget.current : null;
  const seatless = (scene === "navigation" && !membership) || (scene === "study" && !studyMembership);
  useEffect(() => {
    if (seatless && !selfEnding.current) setScene("map");
  }, [seatless]);

  // In-app study reminder every N mins (foreground). Lock-screen reminders come from Web Push.
  useEffect(() => {
    if (!membership || membership.status !== "arrived" || !lp.me?.profile?.reminders_enabled) return;
    const minutes = reminderMinutes(lp.me?.profile);
    const done = completedIntervals(membership.arrived_at, now, lp.offset, minutes);
    const key = `announced:${membership.id}:${minutes}`;
    const index = inAppReminderHour(done, readLocal<number>(lp.userId, key) ?? 0);
    if (index) {
      writeLocal(lp.userId, key, index);
      flash(reminderMessage(index, minutes));
    }
  }, [now, membership, lp.me?.profile, lp.offset, lp.userId, flash]);

  useEffect(() => {
    if (!guide) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setGuide(false); };
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = previousOverflow; guideButton.current?.focus(); };
  }, [guide]);

  function enter() {
    if (entering) return;
    setEntering(true);
    const start = performance.now();
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    function open(t: number) {
      const progress = Math.min(1, (t - start) / (reduce ? 100 : 1300));
      setDoors(progress);
      if (progress < 1) requestAnimationFrame(open);
    }
    requestAnimationFrame(open);
    later(() => { setEntering(false); setDoors(0); const next = sceneForAccount(); if (membership) setFloorState(membership.table?.floor ?? 1); go(next); }, reduce ? 200 : 1550);
  }

  async function finishPreferences() {
    if (transition || busy) return;
    setSaveError(null);
    if (!canAct) { setSaveError("You’re offline. Reconnect to confirm your preferences."); return; }
    setBusy(true);
    const result = await lp.actions.savePreferences(preferences);
    setBusy(false);
    if (!result.ok) { setSaveError(messageFor(result.code)); return; }
    go(editingFrom ?? "lamp");
  }
  // 2026-12-02 (uu-dev): a past entry only fills in the front-desk form; the arrows still move between
  // steps and the last one saves. Picked from the account menu elsewhere, it opens the front desk first.
  function pickPastPreference(v: PreferenceVersion) {
    setPreferencesState(versionToPreferences(v, LIBRARY_NAME));
    setPanel(null);
    if (scene !== "reception") editPreferences(scene === "map" || membership ? "map" : "lamp");
  }
  function editPreferences(from: "lamp" | "map") {
    if (searchTimer.current !== null) { clearTimeout(searchTimer.current); searchTimer.current = null; }
    setLampPulse(false);
    setEditingFrom(from);
    setSaveError(null);
    go("reception");
  }
  function pull() {
    if (lampPulse) return;
    setLit(true);
    setLampPulse(true);
    searchTimer.current = later(() => { searchTimer.current = null; go("map"); }, 1250);
  }

  async function claim(table: ServerTable, allowSwap: boolean) {
    if (!canAct) { flash(messageFor("offline")); return; }
    setBusy(true);
    const result = await lp.actions.claimSeat(table.id, allowSwap);
    setBusy(false);
    if (!result.ok) { flash(messageFor(result.code)); return; }
    if (result.swapped_record_id) flash("Your previous session was saved to your study log.");
    setFloorState(table.floor);
    setScene("navigation");
  }

  async function arrive() {
    if (!membership || !canAct) { flash(messageFor("offline")); return; }
    setBusy(true);
    const result = await lp.actions.confirmArrival(membership.id);
    setBusy(false);
    if (!result.ok) { flash(messageFor(result.code)); if (result.code === "reservation_expired") setScene("map"); return; }
    const others = (membership.members ?? []).filter((m) => !m.is_me).length;
    if (others > 0) { setScene("matched"); later(() => setScene((s) => (s === "matched" ? "study" : s)), 2700); }
    else setScene("study");
  }

  async function endOrLeave(from: "study" | "map" | "navigation") {
    if (!membership) return;
    const target = membership;
    selfEnding.current = true;
    endingTarget.current = target;
    if (target.status === "arrived") setEnding(true);
    const outcome = await lp.actions.endStudy(target);
    if (outcome.status === "error") {
      selfEnding.current = false;
      setEnding(false);
      flash(messageFor(outcome.code));
      return;
    }
    later(() => {
      setEnding(false);
      selfEnding.current = false;
      if (target.status === "arrived") { setLit(false); setScene("completed"); }
      else { flash(outcome.status === "pending" ? "You’re offline. We’ll release your held seat when you reconnect." : "Your held seat was released."); setScene(from === "map" ? "map" : "map"); }
    }, target.status === "arrived" ? 800 : 0);
  }

  const library = lp.library;
  const tables = library?.tables ?? [];
  const memory = mapMemory[floor] ?? { view: { zoom: 1, x: 50, y: 50 }, selectedId: null };
  const updateMemory = (patch: Partial<typeof memory>) => setMapMemory((old) => ({ ...old, [floor]: { ...memory, ...patch } }));
  const lampColor = academicLampColor(preferences.schoolGroupId, preferences.major);
  const signedIn = !!lp.userId;

  return (
    <main className={`app scene-${scene} ${transition ? "scene-transition" : ""}`}>
      <header className="site-header">
        <div className="wordmark" role="img" aria-label="Lamplight"><Lamp /><span>Lamplight</span></div>
        <div className="header-actions">
          {signedIn && profile && !["entrance", "signin", "nickname"].includes(scene) && (
            <button className="text-button account-button" aria-label="Your library card" onClick={() => setPanel("account")}>
              <PixelAvatar nickname={profile.nickname} path={profile.avatar_path} color={lp.me?.latest_preference ? lampColorFor(lp.me.latest_preference.school_group_id, lp.me.latest_preference.major) : undefined} />
              <span className="account-name">{profile.nickname}</span>
            </button>
          )}
          <button ref={guideButton} className="guide-button" aria-label="Field guide" title="Field guide" onClick={() => setGuide(true)}>
            <span className="status-pixel" />{" "}<span className="header-status">A LITTLE COMPANY. A LITTLE LIGHT.</span>
            <span className="guide-label"><PixelIcon name="book" /> Field guide</span>
          </button>
        </div>
      </header>

      {signedIn && (!lp.online || (!lp.fresh && lp.me)) && !["entrance", "signin", "nickname"].includes(scene) && (
        <p className="lp-connection" role="status">
          {lp.online ? "Reconnecting… showing saved information." : "Offline — showing the last saved map and session. It may be out of date."}
          {lp.lastSyncedAt && <> Last updated {new Date(lp.lastSyncedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}.</>}
        </p>
      )}
      {toast && <p className="lp-toast" role="alert" onClick={() => setToast(null)}>{toast}</p>}

      <div key={scene} className={`scene-content ${entering && scene === "entrance" ? "entering" : ""}`}>
        {scene === "entrance" && (
          <section className="entrance" onClick={enter} aria-label="Library entrance">
            <div className="entrance-title"><h1>Lamplight</h1><p>Find your people. Follow the light.</p></div>
            <div className="entrance-world"><PixelScene scene="entrance" value={doors} /></div>
            <div className="entrance-action">
              <button className="enter-button" onClick={(e) => { e.stopPropagation(); enter(); }} disabled={entering || !lp.authReady}>
                <span className="small-spark">✦</span>{" "}{entering ? "A warmer world awaits…" : membership ? "Return to your table" : "Tap to enter the library"}{" "}<PixelIcon name="arrow" />
              </button>
              <p>All good things begin with a little light.</p>
            </div>
            <div className="entrance-side-note">A QUIETER KIND<br />OF CONNECTION</div>
            <div className="entrance-side-note right">COME AS YOU ARE.<br />STAY FOR A CHAPTER.</div>
          </section>
        )}

        {scene === "signin" && <SignInScreen lp={lp} />}
        {scene === "nickname" && <NicknameScreen lp={lp} />}

        {scene === "reception" && (
          <section className="reception" aria-label="Front desk study preferences">
            <div className="reception-world">
              <div className="reception-art">
                <PixelScene scene="reception" value={lampBrightness(preferences.studyModeLevel)} lightColor={lampColor} />
                <Lamp className="reception-live-lamp" quietness={preferences.studyModeLevel} color={lampColor} />
              </div>
              <span className="reception-caption">THE STUDENT LIBRARIAN</span>
            </div>
            <div className="parchment reception-dialogue" aria-live="polite">
              <PreferenceForm preferences={preferences} setPreferences={setPreferencesState} onContinue={() => void finishPreferences()}
                busy={busy} error={saveError} onHistory={() => setPanel("history")} hasHistory={!!lp.me?.latest_preference} />
            </div>
          </section>
        )}

        {scene === "lamp" && (
          <section className={`lamp-screen ${lit ? "is-lit" : ""} ${lampPulse ? "search-pulse" : ""}`}>
            <div className="lamp-art-stage"><div className="desk-world">
              <PixelScene scene="lamp-desk" value={lit ? lampBrightness(preferences.studyModeLevel) : 0} lightColor={lampColor} />
              <Coffee className="desk-coffee" />
              <div className="main-lamp" style={{ "--school-color": lampColor } as CSSProperties}>
                <Lamp on={lit} quietness={preferences.studyModeLevel} color={lampColor} />
                <PullChain onPull={pull} disabled={lampPulse} />
              </div>
              {!lampPulse && <FrontDeskHitArea onVisit={() => editPreferences("lamp")} />}
              {lampPulse && <div className="pixel-glow-particles" aria-hidden="true">{Array.from({ length: 6 }, (_, i) => <i key={i} style={{ "--particle": i } as CSSProperties} />)}</div>}
            </div>
            {!lampPulse && <FrontDeskBubble onVisit={() => editPreferences("lamp")} />}
            </div>
            <div className="lamp-instruction" aria-live="polite">
              <div className="lit-caption">{lit ? <><PixelIcon name="spark" /> Your lamp is glowing!</> : <span className="chain-arrow">↓</span>}</div>
              <h2>{lampPulse ? "Let your light find its people…" : "Pull the chain to find your study partners."}</h2>
              <p>{lit ? "Your light is a quiet hello to someone like you." : "One pull lights your lamp and opens the library map."}</p>
            </div>
          </section>
        )}

        {scene === "map" && (
          <Discovery tables={tables} loaded={!!library} preferences={preferences} floor={floor}
            myPreference={lp.me?.latest_preference?.partner_preference ?? partnerPreferenceFromSize(preferences.maxGroupSize)}
            setFloor={(f) => { setFloorState(f); }} membership={membership} canAct={canAct} busy={busy}
            now={now} offset={lp.offset} memory={memory} onMemoryChange={updateMemory}
            onClaim={(t, swap) => void claim(t, swap)}
            onReturn={() => { if (membership) { setFloorState(membership.table?.floor ?? floor); setScene(membership.status === "arrived" ? "study" : "navigation"); } }}
            onLeave={() => void endOrLeave("map")}
            onEdit={() => editPreferences("map")} />
        )}

        {scene === "navigation" && membership && (
          <Navigation membership={membership} tables={tables} remainingMs={reservationLeft ?? 0} canAct={canAct} busy={busy}
            onBack={() => { setFloorState(membership.table?.floor ?? floor); setScene("map"); }}
            onArrive={() => void arrive()} onCancel={() => void endOrLeave("navigation")} />
        )}
        {scene === "matched" && membership && <MatchedScreen membership={membership} />}
        {scene === "study" && studyMembership && (
          <StudyRoom membership={studyMembership} offset={lp.offset} now={now} online={lp.online} ending={ending}
            onBrowse={() => { setFloorState(studyMembership.table?.floor ?? floor); setScene("map"); }}
            onEnd={() => void endOrLeave("study")} notice={<PushNudge lp={lp} />} />
        )}
        {scene === "completed" && (
          <CompletedScreen record={lp.pendingEnd ? null : lp.lastRecord} pending={lp.pendingEnd}
            onBack={() => { setLit(false); setScene("lamp"); }} onEdit={() => editPreferences("lamp")} onLog={() => setPanel("log")} />
        )}
      </div>

      {(scene === "entrance" || scene === "signin" || scene === "nickname" || scene === "matched") && <footer className="site-footer">
        <span>NOT ALONE. JUST QUIETLY TOGETHER.</span>
        <div className="chapter"><span className="chapter-line" />{CHAPTERS[scene]}<span className="chapter-line" /></div>
        <span className="footer-note">{scene === "entrance" ? "AN INTERACTIVE LIBRARY EXPERIENCE" : "CHECK-INS, NOT SEAT SENSORS."}</span>
      </footer>}

      {panel === "account" && <AccountPanel lp={lp} onClose={() => setPanel(null)} onHistory={() => setPanel("history")} onLog={() => setPanel("log")} />}
      {panel === "history" && <PreferenceHistory lp={lp} onClose={() => setPanel(null)} onPick={pickPastPreference} />}
      {panel === "log" && <StudyLog online={lp.online} onClose={() => setPanel(null)} />}
      <UpdatePrompt holdUpdate={busy || ending} />

      {guide && (
        <div className="modal-backdrop" onClick={() => setGuide(false)}>
          <section className="parchment field-guide" role="dialog" aria-modal="true" aria-labelledby="guide-title" onClick={(e) => e.stopPropagation()}>
            <button className="panel-close" aria-label="Close field guide" onClick={() => setGuide(false)} autoFocus><PixelIcon name="close" /></button>
            <div className="eyebrow">A NOTE BETWEEN THE PAGES</div>
            <h2 id="guide-title">Welcome to your field guide.</h2>
            <p>Lamplight helps you find compatible study company at Fisher Fine Arts Library. Follow the light, at your own pace.</p>
            <div className="guide-row"><Lamp /><div><strong>Lit tables fit your study company.</strong>
              <p>Dark tables are full, or someone there wants a different group size. You can still join a dark table with a free seat: Lamplight reminds you first. Joining needs no approval. Tap a table to see each person’s lamp, nickname and preferences for this session before you join.</p></div></div>
            <div className="guide-row"><StudyTable /><div><strong>An empty table has no lamp.</strong>
              <p>Start a group there. Others may still take the free seats, even if you prefer to study alone. Your table stays lit only for people whose study company fits yours, and anyone else is reminded of your choice before joining. Sharing a table never means you’ve agreed to chat.</p></div></div>
            <div className="guide-row"><PixelIcon name="spark" /><div><strong>Three minutes to sit down.</strong>
              <p>Joining holds a seat for 3 minutes. Tap “I’ve arrived” at the table to start your timer, or the seat is released.</p></div></div>
            <div className="guide-row"><PixelIcon name="leaf" /><div><strong>Quiet comes first.</strong>
              <p>Dimmer lamps mean quieter study; brighter lamps mean more discussion. A group’s lamp — its colour and brightness — follows the person who started the table; if they leave, it passes to whoever joined next. Match labels are only suggestions.</p></div></div>
            <p className="prototype-note">{AVAILABILITY_NOTICE} Lamplight does not detect seats or people. Floor artwork is illustrative. A Lamplight account is not Penn identity verification.</p>
            <Button onClick={() => setGuide(false)}>Back to the library <PixelIcon name="arrow" /></Button>
          </section>
        </div>
      )}
    </main>
  );
}

function PreferenceForm({ preferences: p, setPreferences, onContinue, busy, error, onHistory, hasHistory }: {
  preferences: Preferences; setPreferences: React.Dispatch<React.SetStateAction<Preferences>>; onContinue: () => void;
  busy: boolean; error: string | null; onHistory: () => void; hasHistory: boolean;
}) {
  // Two steps (2026-12-02, uu-dev): 0 = study style (discussion, company, connecting later), 1 = school & major.
  // Only the arrows move between steps; each step fits on one screen (preferences-fit.css).
  const [step, setStep] = useState(0);
  const last = step === 1;
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, [step]);
  // Each step always fits one screen: if a phone is too short, the form scales down slightly instead of scrolling.
  const form = useRef<HTMLDivElement>(null);
  useFitToHeight(form);
  function update(value: Partial<Preferences>) { setPreferences((old) => ({ ...old, ...value })); }
  const suggested = schoolForMajor(p.major);
  const suggestion = SCHOOLS.find((school) => school.id === suggested);
  return <div ref={form} className={`preferences-form preference-step-${step}`}>
    <div className="form-intro preference-intro">
      <div>
        <h2 ref={heading} tabIndex={-1}>{["Your study style", "Your school & major"][step]}</h2>
        <span className="intro-meta">
          <span className="preference-progress">Step {step + 1} of 2</span>
          {hasHistory && step === 0 && <button type="button" className="text-button lp-history-link" onClick={onHistory}>Past preferences <PixelIcon name="book" /></button>}
        </span>
      </div>
    </div>
    <div className={`preference-page preference-page-${step} ${step === 0 ? "study-style-page" : ""}`} key={step}>
      {step === 0 && <>
        <div className="study-style-sliders">
          <div className="study-mode-field">
            <span className="field-label section-label" id="study-mode-label">Discussion level</span>
            <p className="section-hint">Quieter study, dimmer lamp. More discussion, brighter lamp.</p>
            <PixelSlider id="study-mode" label="Discussion level" value={p.studyModeLevel} labels={MODES} showValue={false}
              onChange={(level) => update({ studyModeLevel: level, mode: level - 1 })} />
          </div>
          <div className="group-size-field">
            <span className="field-label section-label" id="group-size-label">Study company</span>
            <PixelSlider id="group-size" label="Study company" value={p.maxGroupSize <= 2 ? p.maxGroupSize : 3} showValue={false}
              labels={["Just me", "One study partner", "Multiple study partners"]}
              onChange={(value) => { const maxGroupSize = value === 3 ? 4 : value; update({ maxGroupSize, group: maxGroupSize > 1 }); }} />
          </div>
        </div>
        <div className="social-preference" role="group" aria-labelledby="social-label">
          <div className="toggle-row">
            <span className="field-label" id="social-label">Open to connecting later?</span>
            <button type="button" role="switch" aria-label="Open to connecting later" aria-checked={p.social}
              className={`pixel-toggle social-toggle ${p.social ? "on" : ""}`} onClick={() => update({ social: !p.social })}>
              <span className="toggle-knob" /><span>{p.social ? "Yes" : "No"}</span>
            </button>
          </div>
          <p className="field-hint">This is about connecting later, not permission to interrupt your study time.</p>
        </div>
      </>}
      {step === 1 && <>
        <div className="subject-heading">
          <span className="field-label section-label" id="school-label">Choose your school</span>
          <p className="section-hint">Every major has its own colour; majors in the same school share one colour family.</p>
        </div>
        <div className="subjects school-options" role="group" aria-labelledby="school-label">{SCHOOLS.map((school) =>
          <button type="button" key={school.id} className={`subject ${p.schoolGroupId === school.id ? "selected" : ""}`}
            aria-pressed={p.schoolGroupId === school.id} title={school.schools.join(", ")} onClick={() => update({ schoolGroupId: school.id })}>
            <span className="school-swatch" style={{ background: school.color }} /><span>{school.name}</span>
            {p.schoolGroupId === school.id && <PixelIcon name="check" />}
          </button>)}</div>
        <div className="academic-details">
          <label htmlFor="major">Major <span>Optional</span></label>
          <MajorAutocomplete value={p.major} schoolId={p.schoolGroupId}
            onChange={(major) => update({ major })} onSelect={(major) => update({ major: major.name, schoolGroupId: major.schoolGroupId })} />
          {suggestion && suggested !== p.schoolGroupId && <p className="field-hint"><button type="button" className="text-button major-suggestion" onClick={() => update({ schoolGroupId: suggestion.id })}>Use {suggestion.name}</button></p>}
          <div className="course-field"><label htmlFor="current-course">Course <span>Optional</span></label>
            <input id="current-course" value={p.currentCourse} maxLength={30} placeholder="e.g. MATH 2400" onChange={(e) => update({ currentCourse: e.target.value })} />
          </div>
        </div>
      </>}
    </div>
    {error && <p className="auth-error" role="alert">{error}</p>}
    <nav className="form-bottom preference-navigation" aria-label="Preference pages">
      <button type="button" className="preference-arrow" aria-label="Previous preference page" disabled={step === 0 || busy} onClick={() => setStep(step - 1)}><PixelIcon name="arrow" className="arrow-back" /></button>
      <span>{busy ? "Saving your preferences…" : ""}</span>
      <button type="button" className="preference-arrow" disabled={busy} aria-label={last ? "Confirm preferences" : "Next preference page"} onClick={() => (last ? onContinue() : setStep(step + 1))}><PixelIcon name="arrow" /></button>
    </nav>
  </div>;
}

function PullChain({ onPull, disabled }: { onPull: () => void; disabled: boolean }) {
  const [drag, setDrag] = useState(0);
  const start = useRef<number | null>(null);
  const pulled = useRef(false);
  function down(e: PointerEvent<HTMLButtonElement>) {
    if (disabled) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    start.current = e.clientY;
    pulled.current = false;
  }
  function move(e: PointerEvent<HTMLButtonElement>) {
    if (start.current === null) return;
    const distance = Math.max(0, Math.min(65, e.clientY - start.current));
    setDrag(distance);
    if (distance > 32 && !pulled.current) { pulled.current = true; onPull(); }
  }
  function up() {
    if (start.current === null) return;
    if (!pulled.current && drag < 8) onPull();
    start.current = null;
    setDrag(0);
  }
  return (
    <button className={`pull-chain ${drag ? "pulling" : ""}`} aria-label="Pull the lamp chain" disabled={disabled}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { start.current = null; setDrag(0); }}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onPull(); } }}>
      <span className="chain-wire" style={{ height: `${65 + drag}px` }} />
      <span className="chain-end" style={{ top: `${64 + drag}px` }} />
      <span className="chain-hint" style={{ top: `${90 + drag}px` }}>↓</span>
    </button>
  );
}

function TableLamps({ place, on = true }: { place: Place; on?: boolean }) {
  const appearance = tableLampAppearance(place);
  return <span className="table-lamps" aria-hidden="true">
    {appearance && <Lamp on={on} color={appearance.colors[0]} colors={appearance.colors} quietness={appearance.level} />}
  </span>;
}

/**
 * Map marker: overview only (lamp, occupancy). Personal details live in the table dialog.
 * Lit = free seats and the study company fits; dark = full, or a different group size (still joinable).
 * Lamp brightness = discussion level of the person who started the table.
 */
function TableMarker({ place, selected = false, zoom = 1, onSelect }: {
  place: Place; selected?: boolean; zoom?: number; onSelect?: (place: Place) => void;
}) {
  const tooltipId = useId();
  const [preview, setPreview] = useState<{ left: number; top: number } | null>(null);
  const previewTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  function keepPreview() { if (previewTimer.current) clearTimeout(previewTimer.current); }
  function closePreview() { keepPreview(); previewTimer.current = setTimeout(() => setPreview(null), 180); }
  useEffect(() => () => { if (previewTimer.current) clearTimeout(previewTimer.current); }, []);
  useEffect(() => { setPreview(null); }, [zoom, place.id]);
  const occupied = (place.members ?? 0) > 0;
  const school = SCHOOLS.find((s) => s.id === place.schoolGroupId);
  const lampColor = academicLampColor(place.schoolGroupId, place.major);
  const full = occupied && place.availableSeats === 0 && !place.isOwn;
  const open = !!place.isOwn || place.openToMe !== false;
  const level = tableLampAppearance(place)?.level;
  function showPreview(element: HTMLButtonElement) {
    keepPreview();
    const rect = element.getBoundingClientRect();
    setPreview({ left: Math.max(8, Math.min(window.innerWidth - 248, rect.left + rect.width / 2 - 120)), top: Math.max(8, Math.min(window.innerHeight - 160, rect.bottom + 12)) });
  }
  const status = place.isOwn ? "your table" : open ? "lit, fits your study company" : full ? "full" : `dark, you can still join: ${place.closedReason}`;
  return <><button className={`map-place v2-table ${occupied ? "partner" : "seat"} ${open ? "table-open" : "table-closed"} ${place.isOwn ? "own-table" : ""} ${selected ? "selected" : ""}`}
    data-table-id={place.id} data-full={full} data-open={open} data-level={level}
    aria-describedby={preview ? tooltipId : undefined}
    onPointerEnter={(event) => { if (event.pointerType !== "touch") showPreview(event.currentTarget); }} onPointerLeave={closePreview}
    onFocus={(event) => showPreview(event.currentTarget)} onBlur={() => setPreview(null)}
    onKeyDown={(event) => { if (event.key === "Escape") setPreview(null); }}
    onClick={() => { setPreview(null); onSelect?.(place); }}
    style={{ left: `${place.x}%`, top: `${place.y}%`, "--school-color": lampColor ?? school?.color, "--map-lamp-size": `${Math.min(56, 30 + zoom * 2)}px` } as CSSProperties}
    aria-label={`${occupied ? "Study group" : "Empty table"}, ${place.area}, ${place.members ?? 0} of ${place.capacity ?? 4} seats taken, ${status}`}>
    <span className="table-pool" aria-hidden="true" />
    <TableLamps place={place} on={open} />
    {zoom >= 4 && <span className="table-occupancy">{place.members ?? 0}/{place.capacity ?? 4}{full ? " · FULL" : ""}</span>}
    {(selected || place.isOwn) && <span className="selection-arrow">▼</span>}
  </button>{preview && createPortal(<div className="lamp-table-preview" role="tooltip" id={tooltipId} onPointerEnter={keepPreview} onPointerLeave={closePreview} style={{ ...preview, maxHeight: `calc(100dvh - ${preview.top + 8}px)` }}>
    <div className="preview-heading"><strong>{place.area}</strong><span>{place.isOwn ? "Your table" : full ? "Full" : !open ? "Different group size" : occupied ? "Fits you" : "Empty table"}</span></div>
    <p>{place.members ?? 0}/{place.capacity ?? 4} seats taken · {place.availableSeats ?? 0} free</p>
    {!open && !full && place.closedReason && <p>{place.closedReason} You can still join.</p>}
    <small className="preview-key">Tap for details · Lit = fits your study company · Dark = full or a different group size · Brighter lamp = more discussion</small>
  </div>, document.body)}</>;
}

// 2026-12-02 (uu-dev): the "You chose …: Empty tables …" line under the legend was removed at the user's request.
function MapAccessKey() {
  return <div className="map-access-key" role="note">
    <span className="key-item"><i className="key-swatch key-lit" aria-hidden="true" />Lit: fits your study company</span>
    <span className="key-item"><i className="key-swatch key-dark" aria-hidden="true" />Dark: full, or a different group size</span>
  </div>;
}

type MapMemory = { view: MapView; selectedId: string | null };

function Discovery({ tables, loaded, preferences, myPreference, floor, setFloor, membership, canAct, busy, now, offset, memory, onMemoryChange, onClaim, onReturn, onLeave, onEdit }: {
  tables: ServerTable[]; loaded: boolean; preferences: Preferences; floor: number; setFloor: (floor: number) => void;
  /** The saved study company (what the server stores on your seat), not unsaved form edits. */
  myPreference: PartnerPreference;
  membership: Membership | null; canAct: boolean; busy: boolean; now: number; offset: number;
  memory: MapMemory; onMemoryChange: (patch: Partial<MapMemory>) => void;
  onClaim: (table: ServerTable, swap: boolean) => void; onReturn: () => void; onLeave: () => void; onEdit: () => void;
}) {
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [swapTarget, setSwapTarget] = useState<ServerTable | null>(null);
  const [companyCheck, setCompanyCheck] = useState<{ table: ServerTable; swap: boolean; notice: CompanyNotice } | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const floorTables = useMemo(() => tables.filter((t) => t.floor === floor), [tables, floor]);
  const places = useMemo(() => floorTables.map((t) => tableToPlace(t, { canAct, ownTableId: membership?.table_id ?? null, myPreference })), [floorTables, canAct, membership?.table_id, myPreference]);
  const selected = floorTables.find((t) => t.id === memory.selectedId);
  useEffect(() => {
    if (!detailsOpen) return;
    const before = document.activeElement as HTMLElement;
    const dialog = panel.current;
    dialog?.querySelector<HTMLButtonElement>("button")?.focus();
    const key = (event: KeyboardEvent) => { if (event.key === "Escape") setDetailsOpen(false); };
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("keydown", key); before?.focus({ preventScroll: true }); };
  }, [detailsOpen]);
  const reserved = membership?.status === "reserved";
  const left = reserved ? reservationRemainingMs(membership!.reserve_expires_at, now, offset) : 0;
  return <section className="discovery">
    {membership?.status === "arrived" && <div className="current-study-banner">
      <button type="button" className="text-button return-current-study" onClick={onReturn}>← Return to current study session</button>
      <StudyClock arrivedAt={membership.arrived_at} offset={offset} now={now} together={(membership.members?.length ?? 0) > 1} />
    </div>}
    {reserved && <div className="current-study-banner">
      <Button onClick={onReturn}>Return to your table · {formatCountdown(left)}</Button>
      <button className="text-button" disabled={!canAct || busy} onClick={() => setLeaveOpen(true)}>Release my seat</button>
    </div>}
    <div className="discovery-top"><div><h1>{LIBRARY_NAME}</h1></div>
      <button className="text-button edit-preferences" aria-label="Your preferences" title="Your preferences" onClick={onEdit}><PixelIcon name="frontDesk" /> Your preferences ↗</button></div>
    <p className="lp-availability">{AVAILABILITY_NOTICE}</p>
    <div className="discovery-layout"><div className="map-column">
      <div className="floor-tabs v2-floor-tabs" aria-label="Library floors">{FLOORS.map((f) => {
        const free = floorFreeSeats(tables, f.id);
        return <button key={f.id} className={floor === f.id ? "active" : ""} aria-pressed={floor === f.id} onClick={() => { setDetailsOpen(false); setFloor(f.id); }}>
          <span className="floor-name"><PixelIcon name="stairs" />{f.label}</span>
          <span className="floor-spots" aria-label={`${free} free seats`} title={`${free} free seats`}><strong>{loaded ? free : "–"}</strong><Lamp /></span>
        </button>;
      })}</div>
      <div className="your-map-lamp">
        <Lamp quietness={preferences.studyModeLevel} color={academicLampColor(preferences.schoolGroupId, preferences.major)} />
        <div><strong>Your lamp</strong><span>Shade: {preferences.major || SCHOOLS.find((s) => s.id === preferences.schoolGroupId)?.name || "Your school & major"}</span><span>Brightness: {MODES[preferences.studyModeLevel - 1]} · {preferences.studyModeLevel}/5</span></div>
        <p>Shade shows major. Brighter means more discussion.</p>
      </div>
      <MapAccessKey />
      <FisherMap floor={floor} view={memory.view} onViewChange={(view) => onMemoryChange({ view })}>
        {places.map((place) => <TableMarker key={place.id} place={place} zoom={memory.view.zoom}
          selected={place.id === memory.selectedId} onSelect={(p) => { onMemoryChange({ selectedId: p.id }); setDetailsOpen(true); }} />)}
      </FisherMap>
      {!loaded && <p className="lp-muted-dark" role="status">Opening the map…</p>}
    </div>
      {selected && detailsOpen && <div className="modal-backdrop" onClick={() => setDetailsOpen(false)}>
        <aside className="discovery-aside" onClick={(event) => event.stopPropagation()}>
          <div ref={panel} className="parchment partner-panel v2-details lp-details" role="dialog" aria-modal="true" aria-label="Table details">
            <TableDetails table={selected} preferences={preferences} myPreference={myPreference} membership={membership} canAct={canAct} busy={busy}
              onClose={() => setDetailsOpen(false)} onReturn={onReturn}
              onClaim={(t, notice) => { setDetailsOpen(false); if (notice) setCompanyCheck({ table: t, swap: false, notice }); else onClaim(t, false); }}
              onSwap={(t, notice) => { setDetailsOpen(false); if (notice) setCompanyCheck({ table: t, swap: true, notice }); else setSwapTarget(t); }} />
          </div></aside></div>}
    </div>
    {leaveOpen && <SessionConfirmation title="Release your held seat?" description="Your seat goes back to the library so someone else can use it."
      keepText="Keep my seat" confirmText="Release seat" onKeep={() => setLeaveOpen(false)} onEnd={() => { setLeaveOpen(false); onLeave(); }} />}
    {swapTarget && <SessionConfirmation title="Move to another table?"
      description={membership?.status === "arrived"
        ? `This ends your current session (saved to your study log), frees your seat, and holds a seat at ${swapTarget.area} · ${floorLabel(swapTarget.floor)} for 3 minutes. Your new timer starts when you arrive. If that table fills first, nothing changes.`
        : `Your held seat moves to ${swapTarget.area} · ${floorLabel(swapTarget.floor)} with a fresh 3-minute hold. If that table fills first, nothing changes.`}
      keepText="Stay where I am" confirmText={membership?.status === "arrived" ? "End session and move" : "Move my seat"}
      onKeep={() => setSwapTarget(null)} onEnd={() => { const t = swapTarget; setSwapTarget(null); onClaim(t, true); }} />}
    {companyCheck && <SessionConfirmation className="company-notice" icon="seat" title={companyCheck.notice.title}
      keepText="Find another table" confirmText={companyCheck.swap ? "Move here anyway" : "Join anyway"}
      onKeep={() => { setCompanyCheck(null); setDetailsOpen(true); }}
      onEnd={() => { const { table, swap } = companyCheck; setCompanyCheck(null); if (swap) setSwapTarget(table); else onClaim(table, false); }}>
      <ul className="company-notice-lines">{companyCheck.notice.lines.map((line) => <li key={line}>{line}</li>)}</ul>
      <p>{companyCheck.notice.kind === "others_want_fewer"
        ? "You can still join: the seat is free and no one needs to approve. Please respect their space. Sharing a table isn’t an invitation to chat."
        : "You can still join, or find a table that fits better."}</p>
    </SessionConfirmation>}
  </section>;
}

function TableDetails({ table, preferences, myPreference, membership, canAct, busy, onClose, onReturn, onClaim, onSwap }: {
  table: ServerTable; preferences: Preferences; myPreference: PartnerPreference; membership: Membership | null; canAct: boolean; busy: boolean;
  onClose: () => void; onReturn: () => void;
  /** notice set = the table is not lit for you; the caller shows a reminder before joining. */
  onClaim: (t: ServerTable, notice: CompanyNotice | null) => void; onSwap: (t: ServerTable, notice: CompanyNotice | null) => void;
}) {
  const { occupied, capacity, free } = tableOccupancy(table);
  const own = membership?.table_id === table.id;
  const onTheWay = table.members.filter((m) => m.status === "reserved").length;
  const others = table.members.filter((m) => !m.is_me);
  const crowded = crowdingWarning(table.members, own ? occupied : occupied + 1);
  const solo = hasSoloMember(table.members);
  const avgLevel = others.length ? Math.round(others.reduce((s, m) => s + m.study_mode_level, 0) / others.length) : null;
  const full = free === 0 && !own;
  const access = own ? null : tableAccess(table, myPreference);
  const notice = access?.notice ?? null;
  // Fits one screen when it can (scales down slightly instead of scrolling); very full tables still scroll.
  const fit = useRef<HTMLDivElement>(null);
  useFitToHeight(fit);
  return <div ref={fit} className="lp-details-fit">
    <button className="text-button back-to-map" onClick={onClose}>← BACK TO MAP</button>
    <div className="eyebrow">{occupied ? "ONE TABLE. A SHARED CHAPTER." : "A CORNER TO CALL YOUR OWN"}</div>
    <h2>{own ? "Your table" : occupied ? "Study Group" : "This table is empty"}</h2>
    <p className="panel-area">{table.area} · {floorLabel(table.floor)}</p>
    <dl className="partner-details lp-seats">
      <div><dt>Seats taken</dt><dd>{occupied} of {capacity}{onTheWay ? ` (${onTheWay} on the way)` : ""}</dd></div>
      <div><dt>Seats free</dt><dd>{free}</dd></div>
    </dl>
    {!occupied && <StudyTable className="panel-seat" />}
    {occupied > 0 && <ul className="lp-members" aria-label="People at this table">
      {table.members.map((m) => <li key={m.member_id} className="lp-member">
        <Lamp quietness={m.study_mode_level} color={academicLampColor(m.school_group_id, m.major)} />
        <div>
          <strong className="lp-member-name"><PixelAvatar nickname={m.nickname} color={m.lamp_color} path={m.avatar_path} />{m.nickname}{m.is_me ? " (you)" : ""}</strong>
          <span className={`lp-status ${m.status}`}>{m.status === "arrived" ? "Arrived" : "On the way"}</span>
          <small>{SCHOOLS.find((s) => s.id === m.school_group_id)?.name ?? "School not shared"}{m.major ? ` · ${m.major}` : ""}</small>
          <small>{m.course || "No course listed"}</small>
          <small>Q{m.study_mode_level} · {MODES[m.study_mode_level - 1]}</small>
          <small>{PARTNER_LABELS[m.partner_preference]} · Connect later: {m.open_to_connect ? "Yes" : "No"}</small>
        </div>
      </li>)}
    </ul>}
    {avgLevel !== null && !own && <div className={`compatibility-label ${Math.abs(avgLevel - preferences.studyModeLevel) <= 1 ? "match" : "different"}`}>{matchReason(preferences.studyModeLevel, avgLevel)}</div>}
    {avgLevel !== null && !own && <p className="match-explanation">Match labels are a suggestion only. Any table with a free seat can be joined.</p>}
    {notice && <div className="lp-notice lp-company-notice" role="status"><strong>{notice.title}</strong>{notice.lines.map((line) => <span key={line}>{line}</span>)}</div>}
    {crowded && !notice && <p className="lp-notice">{CROWDING_NOTICE}</p>}
    {solo && !own && <p className="lp-notice">{SOLO_NOTICE}</p>}
    <p className="lp-fineprint">{AVAILABILITY_NOTICE}</p>
    {own ? <Button onClick={onReturn}>{membership?.status === "arrived" ? "Return to your study session" : "Return to your table"} <PixelIcon name="arrow" /></Button>
      : <>
        {!full && <p className="lp-fineprint lp-disclosure">{DISCLOSURE_NOTICE}</p>}
        {!canAct && <p className="lp-notice">{messageFor("offline")}</p>}
        {membership ? <Button disabled={full || !canAct || busy} onClick={() => onSwap(table, notice)}>{full ? "No seats free" : "Move to this table"} <PixelIcon name="arrow" /></Button>
          : <Button disabled={full || !canAct || busy} onClick={() => onClaim(table, notice)}>{full ? "No seats free" : occupied ? "Join this table" : "Start a table here"} <PixelIcon name="arrow" /></Button>}
      </>}
  </div>;
}

function Navigation({ membership, tables, remainingMs, canAct, busy, onBack, onArrive, onCancel }: {
  membership: Membership; tables: ServerTable[]; remainingMs: number; canAct: boolean; busy: boolean;
  onBack: () => void; onArrive: () => void; onCancel: () => void;
}) {
  const table = membership.table;
  const floor = table?.floor ?? 1;
  // 2026-12-03 redesign: the map fills the screen, zoomed in around your table so it is easy to spot;
  // the arrow alone marks your table (no box). Pinch or drag to look around.
  const NAV_ZOOM = 2.2;
  const centre = (v: number) => Math.min(100 - 50 / NAV_ZOOM, Math.max(50 / NAV_ZOOM, v));
  const [view, setView] = useState<MapView>(() => table ? { zoom: NAV_ZOOM, x: centre(Number(table.x)), y: centre(Number(table.y)) } : { zoom: 1, x: 50, y: 50 });
  const [cancelOpen, setCancelOpen] = useState(false);
  const places = tables.filter((t) => t.floor === floor).map((t) => tableToPlace(t, { canAct, ownTableId: membership.table_id, myPreference: membership.snapshot.partner_preference }));
  return <section className="navigation nav-v3">
    <div className="nav-top">
      <button className="text-button nav-back" onClick={onBack}>← Back to map</button>
      <div className="nav-title"><h1>Your table, in view.</h1><p>{table?.area} · {floorLabel(floor)}</p></div>
    </div>
    <div className="nav-map">
      <FisherMap floor={floor} view={view} onViewChange={setView}>{places.map((p) => <TableMarker key={p.id} place={p} zoom={view.zoom} selected={p.id === membership.table_id} />)}</FisherMap>
    </div>
    <div className="parchment nav-card lp-hold">
      <p className="lp-countdown" role="timer" aria-live="off">Seat held for <strong>{formatCountdown(remainingMs)}</strong></p>
      <p className="lp-fineprint">Tap “I’ve arrived” once you’re at the table. Unconfirmed seats are released after 3 minutes.</p>
      <Button disabled={!canAct || busy || remainingMs <= 0} onClick={onArrive}>{busy ? "Checking in…" : "I’ve arrived"} <PixelIcon name="check" /></Button>
      {!canAct && <p className="lp-notice">{messageFor("offline")}</p>}
      <button className="text-button nav-release" disabled={!canAct || busy} onClick={() => setCancelOpen(true)}>Release my seat</button>
    </div>
    {cancelOpen && <SessionConfirmation title="Release your held seat?" description="Your seat goes back to the library so someone else can use it."
      keepText="Keep my seat" confirmText="Release seat" onKeep={() => setCancelOpen(false)} onEnd={() => { setCancelOpen(false); onCancel(); }} />}
  </section>;
}

export default App;
