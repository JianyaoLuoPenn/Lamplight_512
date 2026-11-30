import {
  useEffect,
  useId,
  useReducer,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
} from "react";
import { createPortal } from "react-dom";
import {
  Coffee,
  Lamp,
  PixelIcon,
  PixelScene,
  StudyTable,
} from "./PixelArt";
import {
  isCompatible,
  MODE_DESCRIPTIONS,
  MODES,
  SCHOOLS,
  FLOORS,
  schoolForMajor,
  academicLampColor,
  normalizeMajor,
  tableMatchesMajor,
  floorSummary,
  lampBrightness,
  tableLampAppearance,
  matchReason,
  type Place,
  type Preferences,
} from "./data";
import { createWorld, floorPlaces, joinEligibility, worldReducer, type Scene, type World } from "./session";
import { CompletedScreen, DemoControls, MatchedScreen, SessionConfirmation, StudyClock, StudyRoom, WaitingRoom } from "./StudyScreens";
import { PixelSlider } from "./PixelSlider";
import { MajorAutocomplete } from "./MajorAutocomplete";
import { FisherMap, type MapView } from "./FisherMap";
import "./v2.css";

const CHAPTERS: Record<Scene, string> = {
  entrance: "I. THE THRESHOLD",
  reception: "II. A WARM WELCOME",
  lamp: "III. A LITTLE LIGHT",
  map: "IV. FIND YOUR PEOPLE",
  navigation: "VI. FOLLOW THE GLOW",
  waiting: "V. A QUIET HELLO",
  matched: "VII. A BRIGHTER CHAPTER",
  study: "VIII. YOUR STUDY CHAPTER",
  completed: "IX. A CHAPTER COMPLETE",
};

function Button({
  children,
  onClick,
  className = "",
  disabled = false,
}: {
  children: React.ReactNode;
  onClick: () => void;
  className?: string;
  disabled?: boolean;
}) {
  return (
    <button className={`wood-button ${className}`} onClick={onClick} disabled={disabled}>
      {children}
    </button>
  );
}

function App() {
  const [world, dispatch] = useReducer(worldReducer, undefined, () => createWorld());
  const student = world.students[world.activeId];
  const { scene, preferences, floor, destination } = student;
  const joinedGroup = student.sessionId ? world.groups[student.sessionId] : undefined;
  const navigationFloor = joinedGroup?.floor ?? floor;
  const navigationPreferences = joinedGroup ? { ...preferences, library: joinedGroup.library } : preferences;
  const [mapMemory, setMapMemory] = useState<Record<string, { view: MapView; selectedId: string | null }>>({});
  const memoryKey = `${student.id}:${floor}`;
  const mapMemoryValue = mapMemory[memoryKey] ?? { view: { zoom: 1, x: 50, y: 50 }, selectedId: null };
  function updateMapMemory(patch: Partial<typeof mapMemoryValue>) { setMapMemory((old) => ({ ...old, [memoryKey]: { ...(old[memoryKey] ?? mapMemoryValue), ...patch } })); }
  const [transition, setTransition] = useState(false);
  const [entering, setEntering] = useState(false);
  const [doors, setDoors] = useState(0);
  const [guide, setGuide] = useState(false);
  const guideButton = useRef<HTMLButtonElement>(null);
  const lit = student.lampLitAt !== null;
  const [lampPulse, setLampPulse] = useState(false);
  const [editingFrom, setEditingFrom] = useState<"lamp" | "map" | null>(null);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const later = (action: () => void, ms: number) => {
    const timer = setTimeout(action, ms);
    timers.current.push(timer);
    return timer;
  };
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  useEffect(() => {
    const clock = setInterval(() => dispatch({ type: "TICK", now: Date.now() }), 250);
    return () => clearInterval(clock);
  }, []);
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
    if (scene !== "lamp") setLampPulse(false);
  }, [scene, student.id]);
  useEffect(() => {
    document.title = "Lamplight — Find your people. Follow the light.";
  }, []);
  useEffect(() => {
    if (!guide) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setGuide(false);
      if (event.key === "Tab") {
        const controls = Array.from(
          document.querySelectorAll<HTMLButtonElement>(".field-guide button"),
        );
        const first = controls[0];
        const last = controls[controls.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
      guideButton.current?.focus();
    };
  }, [guide]);
  function go(next: Scene) {
    const actorId = student.id;
    setTransition(true);
    later(() => {
      dispatch({ type: "GO", scene: next, actorId });
      setTransition(false);
      window.scrollTo({ top: 0, behavior: "instant" });
    }, 360);
  }
  function setPreferences(value: React.SetStateAction<Preferences>) {
    dispatch({
      type: "PREFERENCES",
      actorId: student.id,
      preferences: typeof value === "function" ? value(preferences) : value,
    });
  }
  function setFloor(value: number) {
    setMapMemory(old => ({...old,[`${student.id}:${value}`]:{view:{zoom:1,x:50,y:50},selectedId:null}}));
    dispatch({ type: "FLOOR", floor: value, actorId: student.id });
  }
  function enter() {
    if (entering) return;
    setEntering(true);
    const start = performance.now();
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    function open(now: number) {
      const progress = Math.min(1, (now - start) / (reduce ? 100 : 1300));
      setDoors(progress);
      if (progress < 1) requestAnimationFrame(open);
    }
    requestAnimationFrame(open);
    later(() => go("reception"), reduce ? 200 : 1550);
  }
  function finishPreferences() {
    if (transition) return;
    go(editingFrom ?? "lamp");
  }
  function editPreferences(from: "lamp" | "map") {
    if (searchTimer.current !== null) {
      clearTimeout(searchTimer.current);
      searchTimer.current = null;
    }
    setLampPulse(false);
    setEditingFrom(from);
    go("reception");
  }
  function pull() {
    if (lampPulse) return;
    if (!lit) dispatch({ type: "LIGHT", actorId: student.id, now: Date.now() });
    setLampPulse(true);
    searchTimer.current = later(() => {
      searchTimer.current = null;
      go("map");
    }, 1250);
  }
  function navigate(place: Place) {
    dispatch({ type: "NAVIGATE_SEAT", place });
  }
  function arrive() {
    dispatch({ type: "ARRIVE" });
  }

  return (
    <main className={`app scene-${scene} ${transition ? "scene-transition" : ""}`}>
      <header className="site-header">
        <div className="wordmark" role="img" aria-label="Lamplight">
          <Lamp />
          <span>Lamplight</span>
        </div>
        <div className="header-actions">
          {scene === "lamp" && <button className="text-button lamp-front-desk" onClick={()=>editPreferences("lamp")}>Front desk</button>}
          {["map", "waiting", "navigation", "matched", "study"].includes(scene) && (
            <DemoControls world={world} student={student} dispatch={dispatch} />
          )}
          <button ref={guideButton} className="guide-button" aria-label="Field guide" title="Field guide" onClick={() => setGuide(true)}>
            <span className="status-pixel" />{" "}
            <span className="header-status">A LITTLE COMPANY. A LITTLE LIGHT.</span>
            <span className="guide-label">
              <PixelIcon name="book" /> Field guide
            </span>
          </button>
        </div>
      </header>

      <div
        key={`${student.id}:${scene}`}
        className={`scene-content ${entering && scene === "entrance" ? "entering" : ""}`}
      >
        {scene === "entrance" && (
          <section className="entrance" onClick={enter} aria-label="Library entrance">
            <div className="entrance-title">
              <h1>Lamplight</h1>
              <p>Find your people. Follow the light.</p>
            </div>
            <div className="entrance-world">
              <PixelScene scene="entrance" value={doors} />
            </div>
            <div className="entrance-action">
              <button
                className="enter-button"
                onClick={(e) => {
                  e.stopPropagation();
                  enter();
                }}
                disabled={entering}
              >
                <span className="small-spark">✦</span>{" "}
                {entering ? "A warmer world awaits…" : "Tap to enter the library"}{" "}
                <PixelIcon name="arrow" />
              </button>
              <p>All good things begin with a little light.</p>
            </div>
            <div className="entrance-side-note">
              A QUIETER KIND
              <br />
              OF CONNECTION
            </div>
            <div className="entrance-side-note right">
              COME AS YOU ARE.
              <br />
              STAY FOR A CHAPTER.
            </div>
          </section>
        )}

        {scene === "reception" && (
          <section className="reception" aria-label="Front desk study preferences">
            <div className="reception-world">
              <div className="reception-art">
              <PixelScene scene="reception" value={lampBrightness(preferences.studyModeLevel)} lightColor={academicLampColor(preferences.schoolGroupId,preferences.major)} />
              <Lamp className="reception-live-lamp" quietness={preferences.studyModeLevel}
                color={academicLampColor(preferences.schoolGroupId,preferences.major)} />
              </div>
              <span className="reception-caption">THE STUDENT LIBRARIAN</span>
            </div>
            <div className="parchment reception-dialogue" aria-live="polite">
                <PreferenceForm
                  preferences={preferences}
                  setPreferences={setPreferences}
                  onContinue={finishPreferences}
                />
            </div>
          </section>
        )}

        {scene === "lamp" && (
          <section
            className={`lamp-screen ${lit ? "is-lit" : ""} ${lampPulse ? "search-pulse" : ""}`}
          >
            <div className="lamp-art-stage"><div className="desk-world">
              <PixelScene scene="lamp-desk" value={lit ? lampBrightness(preferences.studyModeLevel) : 0}
                lightColor={academicLampColor(preferences.schoolGroupId, preferences.major)} />
              <Coffee className="desk-coffee" />
              <div className="main-lamp" style={{ "--school-color": academicLampColor(preferences.schoolGroupId, preferences.major) } as CSSProperties}>
                <Lamp on={lit} quietness={preferences.studyModeLevel} color={academicLampColor(preferences.schoolGroupId, preferences.major)} />
                <PullChain onPull={pull} disabled={lampPulse} />
              </div>
              {lampPulse && (
                <>
                  <div className="pixel-glow-particles" aria-hidden="true">{Array.from({ length: 6 }, (_, i) => <i key={i} style={{ "--particle": i } as CSSProperties} />)}</div>
                </>
              )}
            </div></div>
            <div className="lamp-instruction" aria-live="polite">
              <div className="lit-caption">
                {lit ? <><PixelIcon name="spark" /> Your lamp is glowing!</> : <span className="chain-arrow">↓</span>}
              </div>
              <h2>{lampPulse ? "Let your light find its people…" : "Pull the chain to find your study partners."}</h2>
              <p>{lit ? "Your light is a quiet hello to someone like you." : "One pull lights your lamp and opens the library map."}</p>
            </div>
          </section>
        )}

        {scene === "map" && (
          <Discovery
            world={world}
            preferences={preferences}
            floor={floor}
            setFloor={setFloor}
            onNavigate={navigate}
            onRequest={(groupId) => dispatch(student.sessionId === groupId ? { type: "GO", actorId: student.id, scene: "navigation" } : { type: "JOIN_GROUP", groupId })}
            onLeave={() => dispatch({ type: "EXIT", now: Date.now() })}
            onReturn={() => dispatch({type:"RETURN_TO_STUDY"})}
            onSwap={(placeId, floor) => dispatch({type:"SWAP_TABLE",placeId,floor,now:Date.now()})}
            memory={mapMemoryValue}
            onMemoryChange={updateMapMemory}
            onEdit={() => editPreferences("map")}
          />
        )}

        {scene === "navigation" && destination && (
          <Navigation
            destination={destination}
            preferences={navigationPreferences}
            floor={navigationFloor}
            places={floorPlaces(world, navigationPreferences.library, navigationFloor)}
            onClose={() => dispatch({ type: "CANCEL_NAVIGATION" })}
            onArrive={arrive}
          />
        )}
        {scene === "waiting" && <WaitingRoom world={world} student={student} dispatch={dispatch} />}
        {scene === "matched" && <MatchedScreen world={world} student={student} />}
        {scene === "study" && <StudyRoom world={world} student={student} dispatch={dispatch} />}
        {scene === "completed" && <CompletedScreen student={student} dispatch={dispatch} onEdit={() => editPreferences("lamp")} />}
      </div>

      {!["reception", "lamp", "map", "navigation", "study", "completed"].includes(scene) && <footer className="site-footer">
        <span>NOT ALONE. JUST QUIETLY TOGETHER.</span>
        <div className="chapter">
          <span className="chapter-line" />
          {CHAPTERS[scene]}
          <span className="chapter-line" />
        </div>
        <span className="footer-note">
          {scene === "entrance"
            ? "AN INTERACTIVE LIBRARY EXPERIENCE"
            : "A LITTLE WORLD. ILLUSTRATIVE DATA."}
        </span>
      </footer>}

      {guide && (
        <div className="modal-backdrop" onClick={() => setGuide(false)}>
          <section
            className="parchment field-guide"
            role="dialog"
            aria-modal="true"
            aria-labelledby="guide-title"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              className="panel-close"
              aria-label="Close field guide"
              onClick={() => setGuide(false)}
              autoFocus
            >
              <PixelIcon name="close" />
            </button>
            <div className="eyebrow">A NOTE BETWEEN THE PAGES</div>
            <h2 id="guide-title">Welcome to your field guide.</h2>
            <p>
              Lamplight is a little world for finding compatible study company. Follow the light, at
              your own pace.
            </p>
            <div className="guide-row">
              <Lamp />
              <div>
                <strong>A lit lamp marks an existing study group.</strong>
                <p>
                  Join any open table with a physical seat. A larger lamp combines the members’ major
                  shades; matching shades appear as one color. Hover or focus for each member’s details.
                </p>
              </div>
            </div>
            <div className="guide-row">
              <StudyTable />
              <div>
                <strong>An empty table has no lamp or student.</strong>
                <p>
                  Choose it for a study space of your own. Empty tables and occupied lamp tables are
                  separate places.
                </p>
              </div>
            </div>
            <div className="guide-row">
              <PixelIcon name="spark" />
              <div>
                <strong>Quiet comes first.</strong>
                <p>
                  Dimmer lamps mean quieter study; brighter lamps mean more discussion.
                  Gold highlights your major and empty tables. Occupancy and courses appear at 400% zoom.
                </p>
              </div>
            </div>
            <p className="prototype-note">
              This is an interactive prototype. Students, seats, building layouts, invitations, and
              walking routes are simulated. No live availability or indoor positioning is used. Your
              choices stay in this visit only.
            </p>
            <Button onClick={() => setGuide(false)}>
              Back to the library <PixelIcon name="arrow" />
            </Button>
          </section>
        </div>
      )}
    </main>
  );
}

function PreferenceForm({ preferences: p, setPreferences, onContinue }: {
  preferences: Preferences;
  setPreferences: React.Dispatch<React.SetStateAction<Preferences>>;
  onContinue: () => void;
}) {
  const [step, setStep] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, [step]);
  function update(value: Partial<Preferences>) { setPreferences((old) => ({ ...old, ...value })); }
  const suggested = schoolForMajor(p.major);
  const suggestion = SCHOOLS.find((school) => school.id === suggested);
  return <div className={`preferences-form preference-step-${step}`}>
    <div className="form-intro preference-intro">
      <div><span className="preference-progress">Step {step + 1} of 3</span><h2 ref={heading} tabIndex={-1}>{["Your discussion level", "Your school & major", "Your study company"][step]}</h2></div>
      <p>{["Lamp brightness follows your discussion level.", "Your lamp updates as you choose.", "Your discussion level still comes first."][step]}</p>
    </div>
    <div className={`preference-page preference-page-${step}`} key={step}>
      {step === 0 && <><div className="study-mode-field">
        <label className="field-label" htmlFor="study-mode">How much discussion?</label>
        <PixelSlider id="study-mode" label="Discussion preference" value={p.studyModeLevel} labels={MODES} descriptions={MODE_DESCRIPTIONS}
          onChange={level=>update({studyModeLevel:level,mode:level-1})} onCommit={()=>setStep(1)} />
      </div><section className="discussion-guide" aria-label="Choosing your discussion level">
        <h3>Find your study rhythm</h3>
        <p>Choose levels 1–2 for silent focus and brief whispers, or 4–5 for shared ideas and discussion. Quiet Study allows occasional conversation.</p>
      </section></>}
      {step === 1 && <>
      <div className="subject-heading"><span className="field-label" id="school-label">Choose your school</span></div>
      <div className="subjects school-options" role="group" aria-labelledby="school-label">{SCHOOLS.map(school =>
        <button type="button" key={school.id} className={`subject ${p.schoolGroupId === school.id ? "selected" : ""}`}
          aria-pressed={p.schoolGroupId === school.id} title={school.schools.join(", ")} onClick={() => update({schoolGroupId:school.id})}>
          <span className="school-swatch" style={{background:school.color}} /><span>{school.name}</span>
          {p.schoolGroupId === school.id && <PixelIcon name="check" />}
        </button>)}</div>
      <div className="academic-details">
        <label htmlFor="major">Major <span>Optional</span></label>
        <MajorAutocomplete value={p.major} schoolId={p.schoolGroupId}
          onChange={major=>update({major})} onSelect={major=>{update({major:major.name,schoolGroupId:major.schoolGroupId}); setStep(2);}} />
        {suggestion && suggested !== p.schoolGroupId && <p className="field-hint"><button type="button" className="text-button major-suggestion" onClick={() => update({ schoolGroupId: suggestion.id })}>Use {suggestion.name}</button></p>}
        <div className="course-field"><label htmlFor="current-course">Course <span>Optional</span></label>
        <input id="current-course" value={p.currentCourse} maxLength={30} placeholder="e.g. MATH 2400" onChange={(e) => update({ currentCourse: e.target.value })} />
        </div>
      </div>
      </>}
      {step === 2 && <><div className="group-size-field">
        <label className="field-label" htmlFor="group-size">Who would you like to study with?</label>
        <PixelSlider id="group-size" label="Study partner preference" value={p.maxGroupSize <= 2 ? p.maxGroupSize : 3}
          labels={["Just me", "One study partner", "Multiple study partners"]}
          descriptions={["A table and a chapter of your own.", "A little focused company, with one study partner.", "A shared table with room for more study company."]}
          onChange={(value) => { const maxGroupSize = value === 3 ? 4 : value; update({ maxGroupSize, group: maxGroupSize > 1 }); }} />
      </div>
      <div className="social-preference" role="group" aria-labelledby="social-label">
        <div className="toggle-row">
          <span className="field-label" id="social-label">Open to connecting later?</span>
          <button type="button" role="switch" aria-label="Open to connecting later" aria-checked={p.social}
            className={`pixel-toggle social-toggle ${p.social ? "on" : ""}`} onClick={() => update({social:!p.social})}>
            <span className="toggle-knob" /><span>{p.social ? "Yes" : "No"}</span>
          </button>
        </div>
        <p className="field-hint">This is about connecting later, not permission to interrupt your study time.</p>
      </div></>}
    </div>
    <nav className="form-bottom preference-navigation" aria-label="Preference pages">
      <button type="button" className="preference-arrow" aria-label="Previous preference page" disabled={step === 0} onClick={() => setStep(step - 1)}><PixelIcon name="arrow" className="arrow-back" /></button>
      <span>{step === 2 ? "Continue to your lamp" : "Choose, or use the arrows"}</span>
      <button type="button" className="preference-arrow" aria-label={step === 2 ? "Finish preferences" : "Next preference page"} onClick={() => step === 2 ? onContinue() : setStep(step + 1)}><PixelIcon name="arrow" /></button>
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
    if (distance > 32 && !pulled.current) {
      pulled.current = true;
      onPull();
    }
  }
  function up() {
    if (start.current === null) return;
    if (!pulled.current && drag < 8) onPull();
    start.current = null;
    setDrag(0);
  }
  return (
    <button
      className={`pull-chain ${drag ? "pulling" : ""}`}
      aria-label="Pull the lamp chain"
      disabled={disabled}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={() => {
        start.current = null;
        setDrag(0);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onPull();
        }
      }}
    >
      <span className="chain-wire" style={{ height: `${65 + drag}px` }} />
      <span className="chain-end" style={{ top: `${64 + drag}px` }} />
      <span className="chain-hint" style={{ top: `${90 + drag}px` }}>
        ↓
      </span>
    </button>
  );
}

function TableLamps({ place }: {place: Place}) {
  const appearance = tableLampAppearance(place);
  return <span className="table-lamps" aria-hidden="true">
    {appearance && <Lamp color={appearance.colors[0]} colors={appearance.colors} quietness={appearance.level} />}
  </span>;
}

function TableMarker({ place, compatible = false, selected = false, zoom = 1, onSelect }: {
  place: Place; compatible?: boolean; selected?: boolean; zoom?: number; onSelect?: (place: Place) => void;
}) {
  const tooltipId = useId();
  const [preview, setPreview] = useState<{left:number;top:number} | null>(null);
  const previewTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  function keepPreview() { if (previewTimer.current) clearTimeout(previewTimer.current); }
  function closePreview() { keepPreview(); previewTimer.current = setTimeout(() => setPreview(null), 180); }
  useEffect(() => () => { if (previewTimer.current) clearTimeout(previewTimer.current); }, []);
  useEffect(() => {setPreview(null);}, [zoom, place.id]);
  const occupied = place.kind !== "seat";
  const school = SCHOOLS.find((s) => s.id === place.schoolGroupId) ?? SCHOOLS[0];
  const lampColor = academicLampColor(school.id, place.major);
  const unavailable = !place.joinable && !place.isOwn;
  const full = occupied && place.availableSeats === 0;
  function showPreview(element: HTMLButtonElement) {
    keepPreview();
    const rect = element.getBoundingClientRect();
    setPreview({left: Math.max(8, Math.min(window.innerWidth - 288, rect.left + rect.width / 2 - 140)),
      top: Math.max(8, Math.min(window.innerHeight - 340, rect.bottom + 12))});
  }
  return <><button className={`map-place v2-table ${place.kind} ${compatible && !unavailable ? "major-match" : ""} ${!occupied && !unavailable ? "empty-highlight" : ""} ${unavailable ? "table-unavailable" : ""} ${selected ? "selected" : ""}`}
    data-table-id={place.id} data-group-id={place.groupId} data-school={school.id} data-full={full}
    aria-disabled={unavailable} aria-describedby={preview ? tooltipId : undefined}
    onPointerEnter={event => {if(event.pointerType !== "touch") showPreview(event.currentTarget);}} onPointerLeave={closePreview}
    onFocus={event => showPreview(event.currentTarget)} onBlur={() => setPreview(null)}
    onKeyDown={event => {if(event.key === "Escape") setPreview(null);}}
    onClick={() => {if (!unavailable) {setPreview(null);onSelect?.(place);}}}
    style={{ left: `${place.x}%`, top: `${place.y}%`, "--school-color": lampColor, "--map-lamp-size":`${Math.min(56, 30 + zoom * 2)}px` } as CSSProperties}
    aria-label={`${occupied ? `${school.name} study group, ${place.major || "Major unspecified"}` : "Empty table"}, ${place.area}, ${place.members ?? 0} of ${place.capacity ?? 4} people${unavailable ? ", Not available" : ""}${full ? ", FULL" : ""}${compatible && !unavailable ? ", same major" : ""}`}>
    <TableLamps place={place} />
    {zoom >= 4 && <><span className="table-occupancy">{place.members ?? 0}/{place.capacity ?? 4}{unavailable ? full ? " · FULL" : " · Not available" : ""}</span>
      {occupied && place.currentCourse && <span className="course-bubble">{place.currentCourse}</span>}
      {occupied && <span className="table-study-mode" title={MODES[place.studyModeLevel - 1]}>Q{place.studyModeLevel}</span>}</>}
    {selected && <span className="selection-arrow">▼</span>}
  </button>{preview && createPortal(<div className="lamp-table-preview" role="tooltip" id={tooltipId} onPointerEnter={keepPreview} onPointerLeave={closePreview} style={{...preview,maxHeight:`calc(100dvh - ${preview.top + 8}px)`}}>
    <div className="preview-heading"><strong>{place.area}</strong><span>{unavailable ? "Not available" : occupied ? "Open table" : "Empty table"}</span></div>
    <p>{place.members ?? 0}/{place.capacity ?? 4} people{place.social ? " · Open to connecting" : ""}</p>
    {unavailable && <p>{place.fullReason || "You already have a table."}</p>}
    <div className="preview-people">{place.occupants?.map(person => <div key={person.id} className="preview-person">
      <Lamp color={academicLampColor(person.schoolGroupId, person.major)} quietness={person.studyModeLevel} />
      <span><strong>{person.major || SCHOOLS.find(s => s.id === person.schoolGroupId)?.name || "Major unspecified"}</strong>
        <small>{SCHOOLS.find(s => s.id === person.schoolGroupId)?.name}</small>
        <small>Q{person.studyModeLevel} · {MODES[person.studyModeLevel - 1]}</small>
        <small>{person.currentCourse || "No course listed"} · Social: {person.social ? "Yes" : "No"}</small></span>
    </div>)}</div>
    {!occupied && <p>A fresh place for your lamp.</p>}
    <small className="preview-key">Shade = major · Dimmer = quieter · Split shade = different majors</small>
  </div>, document.body)}</>;
}

function SchoolLabel({ id }: { id?: string }) {
  const school = SCHOOLS.find((s) => s.id === id) ?? SCHOOLS[0];
  return <span className="school-label"><span className="school-swatch" style={{ background: school.color }} />{school.name}</span>;
}
function floorLabel(floor: number) { return FLOORS.find((f) => f.id === floor)?.label ?? `${floor}F`; }

type MapMemory = { view: MapView; selectedId: string | null };
function Discovery({ world, preferences, floor, setFloor, onNavigate, onRequest, onEdit, memory, onMemoryChange, onLeave, onReturn, onSwap }: {
  world: World; preferences: Preferences; floor: number; setFloor: (floor: number) => void;
  onNavigate: (place: Place) => void; onRequest: (id: string) => void; onEdit: () => void;
  memory: MapMemory; onMemoryChange: (patch: Partial<MapMemory>) => void; onLeave: () => void;
  onReturn:()=>void;onSwap:(placeId:string,floor:number)=>void;
}) {
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [swapTarget,setSwapTarget]=useState<{id:string;floor:number;area:string}|null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const places = floorPlaces(world, preferences.library, floor);
  const selected = places.find((p) => p.id === memory.selectedId);
  const student = world.students[world.activeId];
  const browsing=!!student.sessionId && student.startedAt!==null;
  const currentGroup=student.sessionId ? world.groups[student.sessionId] : undefined;
  const group = selected?.groupId ? world.groups[selected.groupId] : undefined;
  const eligibility = group ? joinEligibility(world, group, student.id,browsing) : null;
  useEffect(() => {
    if (!detailsOpen) return;
    const before = document.activeElement as HTMLElement;
    const dialog = panel.current;
    dialog?.querySelector<HTMLButtonElement>("button")?.focus();
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") setDetailsOpen(false);
      if (event.key === "Tab") {
        const buttons = Array.from(dialog?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? []);
        const first = buttons[0], last = buttons[buttons.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }
    };
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("keydown", key); before?.focus({preventScroll:true}); };
  }, [detailsOpen]);
  function browse() { setDetailsOpen(false); }
  return <section className="discovery">
    {browsing && <div className="current-study-banner">
      <button type="button" className="text-button return-current-study" onClick={onReturn}>← Return to current study session</button>
      <StudyClock student={student} now={world.now} together={(currentGroup?.memberIds.length ?? 0)>1} />
    </div>}
    {student.sessionId && !browsing && <div className="current-study-banner"><Button onClick={() => onRequest(student.sessionId!)}>Return to your table</Button><button className="text-button" onClick={() => setLeaveOpen(true)}>Leave group</button></div>}
    {student.toast && student.toast.until>world.now && <p className="map-session-notice" role="alert">{student.toast.text}</p>}
    <div className="discovery-top"><div><h1>{preferences.library}</h1></div>
      <button className="text-button edit-preferences" aria-label="Your preferences" title="Your preferences" onClick={onEdit}><PixelIcon name="book" /> Your preferences ↗</button></div>
    <div className="discovery-layout"><div className="map-column">
      <div className="floor-tabs v2-floor-tabs" aria-label="Library floors">{FLOORS.map((f) => {
        const counts = floorSummary(f.id === floor ? places : floorPlaces(world, preferences.library, f.id));
        return <button key={f.id} className={floor === f.id ? "active" : ""}
          aria-pressed={floor === f.id} onClick={() => { setDetailsOpen(false); setFloor(f.id); }}>
          <span className="floor-name"><PixelIcon name="stairs" />{f.label}</span>
          <span className="floor-spots" aria-label={`${counts.emptySeats} available spots`} title={`${counts.emptySeats} available spots`}>
            <strong>{counts.emptySeats}</strong><Lamp />
          </span>
        </button>;
      })}</div>
      <div className="your-map-lamp">
        <Lamp quietness={preferences.studyModeLevel} color={academicLampColor(preferences.schoolGroupId, preferences.major)} />
        <div><strong>Your lamp</strong><span>Shade: {preferences.major || SCHOOLS.find(s => s.id === preferences.schoolGroupId)?.name || "Your school & major"}</span><span>Brightness: {MODES[preferences.studyModeLevel - 1]} · {preferences.studyModeLevel}/5</span></div>
        <p>Shade shows major. Brighter means more discussion.</p>
      </div>
      <FisherMap floor={floor} view={memory.view} onViewChange={(view) => onMemoryChange({ view })}>
        {places.map((place) => <TableMarker key={place.id} place={place} zoom={memory.view.zoom} compatible={tableMatchesMajor(place, preferences)}
          selected={place.id === memory.selectedId} onSelect={(p) => { onMemoryChange({ selectedId: p.id }); setDetailsOpen(true); }} />)}
      </FisherMap>
    </div>
    {selected && detailsOpen && <div className="modal-backdrop" onClick={browse}>
      <aside className="discovery-aside" onClick={event => event.stopPropagation()}>
      <div ref={panel} className="parchment partner-panel v2-details" role="dialog" aria-modal="true" aria-label="Table details">
        <button className="text-button back-to-map" onClick={browse}>← BACK TO MAP</button>
        <div className="eyebrow">{selected.kind === "seat" ? "A CORNER TO CALL YOUR OWN" : "ONE TABLE. A SHARED CHAPTER."}</div>
        {selected.kind === "seat" ? <StudyTable className="panel-seat" /> : <div className="panel-member-lamps" style={{"--lamp-columns":Math.min(3, selected.members ?? 1)} as CSSProperties}><TableLamps place={selected} /></div>}
        <h2>{selected.kind === "seat" ? "This seat is available!" : "Study Group"}</h2>
        <p className="panel-area">{selected.area} · {floorLabel(floor)}</p>
        {selected.kind !== "seat" && <><SchoolLabel id={selected.schoolGroupId} />
          <div className={`compatibility-label ${isCompatible(selected, preferences) ? "match" : "different"}`}>{matchReason(preferences.studyModeLevel, selected.studyModeLevel)}</div>
          <p className="match-explanation">Your discussion levels differ by {Math.abs(preferences.studyModeLevel - selected.studyModeLevel)}. {selected.major && normalizeMajor(preferences.major) === normalizeMajor(selected.major) ? "You share a major." : "Compare majors and courses below."}</p></>}
        <dl className="partner-details">
          <div><dt>Study Mode</dt><dd>{selected.kind === "seat" ? MODES[preferences.studyModeLevel - 1] : MODES[selected.studyModeLevel - 1]} · Level {selected.kind === "seat" ? preferences.studyModeLevel : selected.studyModeLevel}/5</dd></div>
          {selected.kind !== "seat" && <><div><dt>Specific major</dt><dd>{selected.major || "Not specified"}</dd></div><div><dt>Current course</dt><dd>{selected.currentCourse || "Not specified"}</dd></div></>}
          <div><dt>People at table</dt><dd>{selected.members ?? 0}/{selected.capacity ?? 4}</dd></div>
          <div><dt>Physical seats free</dt><dd>{selected.availableSeats ?? selected.capacity ?? 4}</dd></div>
        </dl>
        {browsing ? selected.isOwn ? <Button onClick={onReturn}>Return to current study session</Button>
          : <><p className="join-reason">{selected.joinable ? "Available for a new study session. Your current seat stays held until you confirm." : selected.fullReason || "Not available."}</p>
            <Button disabled={!selected.joinable} onClick={()=>setSwapTarget({id:selected.id,floor,area:selected.area})}>Swap to another table <PixelIcon name="arrow" /></Button></>
          : selected.kind === "seat" ? <Button disabled={!!student.sessionId} onClick={() => onNavigate(selected)}>Navigate to Seat <PixelIcon name="arrow" /></Button>
          : <><p className="join-reason">{selected.fullReason || eligibility?.reason || "This table is open and has a free seat. You can join."}</p><Button disabled={!eligibility?.allowed || !selected.groupId}
              onClick={() => selected.groupId && onRequest(selected.groupId)}>{selected.isOwn ? "Already joined" : eligibility?.allowed ? "Join Study Group" : "Cannot join this table"}</Button></>}
        <button className="text-button browse-tables" onClick={browse}>BROWSE OTHER TABLES</button>
      </div></aside></div>}</div>
    {leaveOpen && <div className="modal-backdrop"><div className="parchment exit-confirmation" role="dialog" aria-modal="true" aria-label="Leave study group"><h2>Leave your study group?</h2><p>Browsing alone keeps your seat. Leaving ends your membership.</p><button className="wood-button" autoFocus onClick={() => setLeaveOpen(false)}>Keep my place</button><button className="text-button" onClick={() => { setLeaveOpen(false); onLeave(); }}>Leave group</button></div></div>}
    {swapTarget && <SessionConfirmation title="Swap to another table?"
      description={`End your current session, free your old seat, and start a new session at ${swapTarget.area} · ${floorLabel(swapTarget.floor)}. Your timer will restart. We’ll check the new seat again before moving you.`}
      keepText="Keep current session" confirmText="End current session and start new session"
      onKeep={()=>setSwapTarget(null)} onEnd={()=>{onSwap(swapTarget.id,swapTarget.floor);setSwapTarget(null);}} />}
  </section>;
}

function Navigation({ destination, preferences, floor, places, onClose, onArrive }: {
  destination: Place; preferences: Preferences; floor: number; places: Place[]; onClose: () => void; onArrive: () => void;
}) {
  const [view, setView] = useState<MapView>({ zoom: 1, x: 50, y: 50 });
  const academic = destination.kind === "seat" ? preferences : destination;
  const lampColor = academicLampColor(academic.schoolGroupId, academic.major);
  return <section className="navigation">
    <div className="scene-heading"><h1>Your table, in view.</h1><p>{destination.area} · {floorLabel(floor)}</p></div>
    <button className="text-button nav-back" onClick={onClose}>← BACK TO MAP</button>
    <div className="navigation-layout"><div>
      <FisherMap floor={floor} view={view} onViewChange={setView}>{places.map((p) => <TableMarker key={p.id} place={p} zoom={view.zoom} selected={p.id === destination.id} />)}
        <div className="destination-marker v2-destination" aria-label="Your selected table" style={{ left: `${destination.x}%`, top: `${destination.y}%`, borderColor: lampColor }} />
      </FisherMap>
    </div><div className="navigation-dialogue">
      <Button onClick={onArrive}>I’ve arrived <PixelIcon name="check" /></Button>
    </div></div>
  </section>;
}

export default App;
