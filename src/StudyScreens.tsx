import { useEffect, useId, useRef, useState, type Dispatch } from "react";
import { createPortal } from "react-dom";
import { Coffee, Lamp, PixelIcon, PixelScene } from "./PixelArt";
import { academicLampColor, lampBrightness, MODE_DESCRIPTIONS, SCHOOLS } from "./data";
import { contextGroup, formatStudyDuration, type Action, type DemoStudent, type World } from "./session";
export function StudyClock({ student, now, together=false }: { student: DemoStudent; now: number; together?:boolean }) {
  const end = student.exitingAt ?? now;
  const elapsed = student.startedAt === null ? 0 : Math.max(0, end - student.startedAt);
  return (
    <div className="study-clock">
      <svg
        viewBox="0 0 32 36"
        className="pocket-watch"
        shapeRendering="crispEdges"
        aria-hidden="true"
      >
        <path d="M12 0h8v3h-8zm-3 3h14v5h4v4h3v17h-4v4H6v-4H2V12h3V8h4z" fill="#8f743e" />
        <path d="M10 9h12v3h4v16h-4v3H10v-3H6V12h4z" fill="#d8c38b" />
        <path d="M15 13h2v10h7v2h-9zM8 19h2v2H8zm14-5h2v2h-2z" fill="#5a5334" />
        <path className="watch-tick" d="M16 20h2v7h-2z" fill="#b08346" />
      </svg>
      <div>
        <span>{together ? "Studying together" : "Study time"}</span>
        <time
          data-started-at={student.startedAt ?? ""}
          data-elapsed-seconds={Math.floor(elapsed / 1000)}
        >
          {formatStudyDuration(elapsed)}
        </time>
      </div>
    </div>
  );
}

export function SessionConfirmation({ onKeep, onEnd, title="Ready to end your study session?",
  description,
  confirmText="Finish Studying", keepText="Keep Studying" }: {
  onKeep:()=>void;onEnd:()=>void;title?:string;description?:string;confirmText?:string;keepText?:string;
}) {
  const titleId=useId();
  const ref = useRef<HTMLDivElement>(null);
  const keep = useRef(onKeep);
  keep.current = onKeep;
  useEffect(() => {
    const before = document.activeElement as HTMLElement;
    ref.current?.querySelector<HTMLButtonElement>("button")?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") keep.current();
      if (e.key === "Tab") {
        const buttons = Array.from(
          ref.current?.querySelectorAll<HTMLButtonElement>("button") ?? [],
        );
        if (e.shiftKey && document.activeElement === buttons[0]) {
          e.preventDefault();
          buttons[buttons.length - 1]?.focus();
        } else if (!e.shiftKey && document.activeElement === buttons[buttons.length - 1]) {
          e.preventDefault();
          buttons[0]?.focus();
        }
      }
    };
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("keydown", key);
      before?.focus();
    };
  }, []);
  return createPortal(
    <div className="modal-backdrop">
      <div
        ref={ref}
        className="parchment exit-confirmation"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <PixelIcon name="book" />
        <h2 id={titleId}>{title}</h2>
        {description && <p>{description}</p>}
        <button className="wood-button" onClick={onKeep}>
          {keepText}
        </button>
        <button className="text-button" onClick={onEnd}>
          {confirmText}
        </button>
      </div>
    </div>, document.body
  );
}


function GroupSchool({ id }: { id: string }) {
  const school = SCHOOLS.find((s) => s.id === id) ?? SCHOOLS[0];
  return <span className="school-label"><span className="school-swatch" style={{ background: school.color }} />{school.name}</span>;
}
export function MatchedScreen({ student, world }: { student: DemoStudent; world: World }) {
  const group=contextGroup(world,student);
  return <section className="connected matched-screen">
    <div className="scene-heading"><div className="eyebrow">MATCH FOUND!</div><h1>A shared table. A new chapter.</h1><p>{student.destination?.area}</p></div>
    <div className="desk-world connection-world v2-single-lamp-world"><PixelScene scene="desk" value={lampBrightness(student.preferences.studyModeLevel)} lightColor={academicLampColor(student.preferences.schoolGroupId, student.preferences.major)} /><Lamp quietness={student.preferences.studyModeLevel} color={academicLampColor(student.preferences.schoolGroupId, student.preferences.major)} className="v2-single-connected" /><Coffee className="desk-coffee" /></div>
    <div className="parchment connected-dialogue"><h2>You’ve found your study group.</h2>{group && <GroupSchool id={group.creatorSchoolGroupId} />}<p>Settling into your study room…</p></div>
  </section>;
}
export function WaitingRoom({ dispatch }: { world: World; student: DemoStudent; dispatch: Dispatch<Action> }) {
  return <section className="parchment"><h1>Return to the map</h1><p>This version joins eligible groups directly.</p><button className="wood-button" onClick={() => dispatch({type:"GO",actorId:"you",scene:"map"})}>Back to map</button></section>;
}
export function StudyRoom({ world, student, dispatch }: { world: World; student: DemoStudent; dispatch: Dispatch<Action> }) {
  const [exitOpen,setExitOpen]=useState(false);
  const group=contextGroup(world,student);
  if (!group) return null;
  const ending=student.exitingAt!==null;
  return <section className={`study-room ${ending ? "room-ending" : ""}`}>
    <div className="study-room-top"><StudyClock student={student} now={world.now} together={group.memberIds.length>1} /><div className="table-session-actions"><button className="text-button study-browse-map" disabled={ending} onClick={()=>dispatch({type:"GO",actorId:student.id,scene:"map"})}>Browse Map <PixelIcon name="arrow" /></button></div></div>
    <div className="study-room-heading"><h1>{group.memberIds.length===1 ? "Studying Solo" : "Studying Together"}</h1><p>{MODE_DESCRIPTIONS[group.studyModeLevel-1]}</p></div>
    <div className="study-art-stage"><div className="desk-world study-room-world"><PixelScene scene="study-room" value={ending?0:lampBrightness(student.preferences.studyModeLevel)} lightColor={academicLampColor(student.preferences.schoolGroupId, student.preferences.major)} />
      <div className="room-member-lamps" aria-label={`${group.memberIds.length} lamps, one per student`}>
        {group.memberIds.map(id => {const p=world.students[id].preferences;return <Lamp key={id} on={!ending} quietness={p.studyModeLevel} color={academicLampColor(p.schoolGroupId,p.major)} />;})}
      </div><Coffee className="desk-coffee" /></div></div>
    <div className="study-end-actions"><button className="wood-button" disabled={ending} onClick={()=>setExitOpen(true)}>End Study <PixelIcon name="check" /></button></div>
    {exitOpen && <SessionConfirmation onKeep={()=>setExitOpen(false)} onEnd={()=>{setExitOpen(false);dispatch({type:"END_STUDY",now:Date.now()});}} />}
  </section>;
}
export function DemoControls({ world, student, dispatch }: { world: World; student: DemoStudent; dispatch: Dispatch<Action> }) {
  const [open,setOpen]=useState(false);
  function act(action: Action) {dispatch(action);setOpen(false);}
  return <div className="demo-controls"><button className="demo-toggle" aria-label="Demo perspectives" title="Demo perspectives" aria-expanded={open} onClick={()=>setOpen(!open)}><PixelIcon name="book" />Demo</button>
    {open && <div className="parchment demo-menu" role="dialog" aria-label="Prototype perspective controls"><h2>One library. Two perspectives.</h2><p>Simulated students share table membership. No approval notifications.</p><span className="demo-current">Viewing: {student.name}</span>
      <button onClick={()=>act({type:"SWITCH",actorId:"you"})}>Your student</button><button onClick={()=>act({type:"EXPLORE_AS_VISITOR"})}>Explore as another student</button>
      {Object.values(world.students).filter((person)=>person.sessionId && person.id!==student.id).slice(0,3).map((person)=><button key={person.id} onClick={()=>act({type:"SWITCH",actorId:person.id})}>View {person.name}</button>)}
      <button className="text-button" onClick={()=>setOpen(false)}>Close</button></div>}
  </div>;
}


export function CompletedScreen({ student, dispatch, onEdit }: { student: DemoStudent; dispatch: Dispatch<Action>; onEdit: () => void }) {
  const session=student.lastSession;
  const lampColor = academicLampColor(session?.schoolGroupId ?? "", session?.major);
  const seconds=Math.floor((session?.durationMs ?? 0)/1000);
  const duration=seconds >=3600 ? `${Math.floor(seconds/3600)}h ${Math.floor(seconds%3600/60)}m` : seconds>=60 ? `${Math.floor(seconds/60)}m ${seconds%60}s` : `${seconds}s`;
  return <section className="study-completed" aria-labelledby="completion-title">
    <div className="scene-heading"><h1 id="completion-title">A chapter well studied.</h1></div>
    <div className="study-art-stage completed-art-stage"><div className="desk-world study-room-world completed-desk"><PixelScene scene="study-room" value={0} /><div className="room-lamps lamp-count-1"><Lamp on={false} color={lampColor} className="room-lamp" style={{left:"50%",width:"29%"}} /></div><Coffee className="desk-coffee" /></div></div>
    <div className="parchment completion-note"><PixelIcon name="book" /><h2>A little light. Real progress.</h2><p>You studied for</p><time className="completed-duration" data-duration-ms={session?.durationMs ?? 0}>{duration}</time>
      <button className="wood-button" onClick={()=>dispatch({type:"GO",actorId:student.id,scene:"lamp"})}>Back to the Library <PixelIcon name="arrow" /></button>
      <button className="text-button completion-front-desk" onClick={onEdit}>Front Desk · change preferences <PixelIcon name="book" /></button>
    </div>
  </section>;
}
