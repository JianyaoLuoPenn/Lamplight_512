import { useEffect, useId, useRef, useState } from "react";
import { academicLampColor, SCHOOLS, suggestPennMajors } from "./data";
import { PENN_MAJOR_SOURCES, type PennMajor } from "./penn-majors";

export function MajorAutocomplete({value,schoolId,onChange,onSelect}:{
  value:string;schoolId:string;onChange:(value:string)=>void;onSelect:(major:PennMajor)=>void;
}) {
  const id=useId();
  const [open,setOpen]=useState(false);
  const [active,setActive]=useState(-1);
  const input = useRef<HTMLInputElement>(null);
  const reference = useRef<HTMLDialogElement>(null);
  const [above,setAbove]=useState(false);
  const options=suggestPennMajors(value,schoolId);
  const expanded=open && options.length>0;
  useEffect(()=>{
    if(expanded && active>=0)document.getElementById(`${id}-${active}`)?.scrollIntoView({block:"nearest"});
  },[active,expanded,id]);
  function select(option:PennMajor) {onSelect(option);setOpen(false);setActive(-1);}
  return <div className="major-autocomplete" onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false);
  }}>
    <input ref={input} id="major" role="combobox" autoComplete="off" aria-autocomplete="list" aria-expanded={expanded}
      aria-controls={`${id}-list`} aria-activedescendant={expanded && active>=0 ? `${id}-${active}` : undefined}
      aria-describedby={`${id}-hint`} value={value} maxLength={80} placeholder="Start typing any Penn major…"
      onFocus={()=>{const bounds=input.current?.getBoundingClientRect(); setAbove(!!bounds && window.innerHeight-bounds.bottom<230 && bounds.top>230); setOpen(true);}} onChange={event=>{onChange(event.target.value);setActive(-1);setOpen(true);}}
      onKeyDown={event=>{
        if(event.nativeEvent.isComposing)return;
        if(event.key==="Escape"){event.preventDefault();setOpen(false);setActive(-1);}
        else if(options.length && ["ArrowDown","ArrowUp"].includes(event.key)){
          event.preventDefault();setOpen(true);
          setActive(old=>event.key==="ArrowDown" ? (old+1)%options.length : (old<=0 ? options.length-1 : old-1));
        } else if(event.key==="Enter" && expanded && active>=0){event.preventDefault();select(options[active]);}
      }} />
    {expanded && <div id={`${id}-list`} className="major-suggestions" style={above ? {top:"auto",bottom:"calc(100% + 4px)"} : undefined} role="listbox" aria-label="Penn major suggestions">
      {options.map((option,index)=><button type="button" role="option" tabIndex={-1}
        id={`${id}-${index}`} key={`${option.schoolGroupId}:${option.name}`} aria-selected={index===active}
        onMouseDown={event=>event.preventDefault()} onMouseEnter={()=>setActive(index)} onClick={()=>select(option)}>
        <span className="school-swatch" style={{background:academicLampColor(option.schoolGroupId,option.name)}} />
        <span><strong>{option.name}</strong><small>{SCHOOLS.find(s=>s.id===option.schoolGroupId)?.name} · {option.kind}</small></span>
      </button>)}
    </div>}
    <p className="field-hint" id={`${id}-hint`}>Type any Penn major or your own program.</p>
    {open && value.trim() && !options.length && <p className="field-hint" role="status">No exact reference match yet. You can keep your own program name.</p>}
    <button type="button" className="major-reference" onClick={()=>reference.current?.showModal()}>Penn reference lists</button>
    <dialog ref={reference} className="parchment major-reference-dialog">
      <h2>Penn reference lists</h2>
      <p>Suggestions use local undergraduate majors and Wharton concentrations, not a verified comprehensive graduate list.</p>
      <ul>{PENN_MAJOR_SOURCES.map(source => <li key={source.url}><a href={source.url} target="_blank" rel="noreferrer">{source.label}</a></li>)}</ul>
      <form method="dialog"><button className="wood-button" autoFocus>Back to preferences</button></form>
    </dialog>
  </div>;
}
