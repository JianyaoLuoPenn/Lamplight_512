// Attribution: Written with Claude Code (Anthropic, Claude Opus) under Jianyao Luo's direction,
// review and testing. See ATTRIBUTIONS.md.
import { useState, type ReactNode } from "react";
import { ICON_NAMES, Coffee, Lamp, PixelIcon, PixelScene, PocketWatch, Student, StudyTable } from "./pixel";

type Swatch = { name: string; hex: string; role: string; light?: boolean };

const PALETTE: { group: string; swatches: Swatch[] }[] = [
  {
    group: "Forest greens — backgrounds",
    swatches: [
      { name: "Night ink", hex: "#111a18", role: "Deepest shadow, outlines" },
      { name: "Library night", hex: "#17221d", role: "Page background" },
      { name: "Dark forest", hex: "#243b31", role: "Panels, header" },
      { name: "Leaf", hex: "#3b5240", role: "Raised surfaces, foliage" },
      { name: "Moss", hex: "#4a4b30", role: "Wood button face" },
    ],
  },
  {
    group: "Parchment & antique gold — highlights",
    swatches: [
      { name: "Parchment", hex: "#e8d8b5", role: "Body text on dark", light: true },
      { name: "Parchment card", hex: "#e3d1a7", role: "Card background", light: true },
      { name: "Lamp amber", hex: "#f0c674", role: "Hover, focus, glow", light: true },
      { name: "Antique gold", hex: "#c49a52", role: "Borders, selection", light: true },
      { name: "Brass rule", hex: "#aa945c", role: "Card outline, dividers", light: true },
    ],
  },
  {
    group: "Dark wooden browns — structure",
    swatches: [
      { name: "Mahogany", hex: "#38251d", role: "Shelves, deep wood" },
      { name: "Walnut", hex: "#4c4230", role: "Card frame" },
      { name: "Oak", hex: "#573a29", role: "Furniture" },
      { name: "Copper", hex: "#966a45", role: "Accents, book spine" },
      { name: "Card ink", hex: "#3d3b2b", role: "Text on parchment" },
    ],
  },
];

const LAMP_COLORS: Swatch[] = [
  { name: "Arts & Sciences", hex: "#B49AE7", role: "" },
  { name: "Engineering", hex: "#5A9FF0", role: "" },
  { name: "Health & Medicine", hex: "#6FC5A5", role: "" },
  { name: "Business", hex: "#E5BD63", role: "" },
  { name: "Education & Policy", hex: "#E59479", role: "" },
  { name: "Law", hex: "#DD86BA", role: "" },
  { name: "Design & Architecture", hex: "#7ACCE0", role: "" },
  { name: "Communication & Media", hex: "#C2CD79", role: "" },
];

function Section({ id, eyebrow, title, children }: { id: string; eyebrow: string; title: string; children: ReactNode }) {
  return (
    <section className="sg-section" id={id} aria-labelledby={`${id}-title`}>
      <p className="eyebrow">{eyebrow}</p>
      <h2 id={`${id}-title`}>{title}</h2>
      {children}
    </section>
  );
}

function Specimen({ label, children }: { label: string; children: ReactNode }) {
  return (
    <figure className="sg-specimen">
      <div className="sg-specimen-art">{children}</div>
      <figcaption>{label}</figcaption>
    </figure>
  );
}

export default function StyleGuide() {
  const [lit, setLit] = useState(true);
  const [name, setName] = useState("Ada");
  const [quiet, setQuiet] = useState(3);

  return (
    <div className="sg">
      <header className="sg-header">
        <a className="text-button" href="#/">
          <PixelIcon name="arrow" /> Hello World
        </a>
        <div className="sg-title">
          <Lamp color="#f0c674" />
          <div>
            <p className="eyebrow">Lamplight design system</p>
            <h1>Hello Styles</h1>
          </div>
        </div>
        <nav className="sg-nav" aria-label="Sections">
          {[
            ["colors", "Colors"],
            ["type", "Type"],
            ["icons", "Icons"],
            ["art", "Illustrations"],
            ["components", "Components"],
          ].map(([id, label]) => (
            <a key={id} href={`#/styles/${id}`} onClick={e => { e.preventDefault(); document.getElementById(id)?.scrollIntoView({ behavior: "smooth" }); }}>
              {label}
            </a>
          ))}
        </nav>
      </header>

      <main className="sg-main">
        <Section id="colors" eyebrow="01" title="Color palette">
          {PALETTE.map(({ group, swatches }) => (
            <div key={group} className="sg-group">
              <h3>{group}</h3>
              <ul className="sg-swatches">
                {swatches.map(s => (
                  <li key={s.hex} className="sg-swatch">
                    <span className="sg-chip" style={{ background: s.hex }} />
                    <strong>{s.name}</strong>
                    <code>{s.hex}</code>
                    <small>{s.role}</small>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <div className="sg-group">
            <h3>Lamp colors — one per Penn school</h3>
            <ul className="sg-lamp-colors">
              {LAMP_COLORS.map(s => (
                <li key={s.hex}>
                  <Lamp color={s.hex} />
                  <strong>{s.name}</strong>
                  <code>{s.hex}</code>
                </li>
              ))}
            </ul>
          </div>
        </Section>

        <Section id="type" eyebrow="02" title="Typography">
          <div className="sg-type">
            <div className="sg-type-row">
              <small>Display · Pixelify Sans · 40px</small>
              <p className="t-display">A little light.</p>
            </div>
            <div className="sg-type-row">
              <small>Heading · Pixelify Sans · 28px</small>
              <p className="t-heading">Welcome to your field guide.</p>
            </div>
            <div className="sg-type-row">
              <small>Subheading · Pixelify Sans · 20px</small>
              <p className="t-sub">Fisher Fine Arts Library</p>
            </div>
            <div className="sg-type-row">
              <small>Body · VT323 · 22px</small>
              <p className="t-body">Pull the lamp chain to find a quiet table and study alongside classmates.</p>
            </div>
            <div className="sg-type-row">
              <small>Caption · VT323 · 17px</small>
              <p className="t-caption">Your seat is held for 3 minutes while you walk over.</p>
            </div>
            <div className="sg-type-row">
              <small>Eyebrow · Pixelify Sans · 12px caps</small>
              <p className="eyebrow">Chapter one · The front desk</p>
            </div>
            <div className="sg-type-row">
              <small>Digits · Lamplight Digits (custom 5×7 grid)</small>
              <p className="t-digits">0123456789 · 01:25:30</p>
            </div>
            <div className="sg-type-row">
              <small>Alphabet · Pixelify Sans / VT323</small>
              <p className="t-sub">ABCDEFGHIJKLMNOPQRSTUVWXYZ abcdefghijklmnopqrstuvwxyz</p>
              <p className="t-body">ABCDEFGHIJKLMNOPQRSTUVWXYZ abcdefghijklmnopqrstuvwxyz</p>
            </div>
          </div>
        </Section>

        <Section id="icons" eyebrow="03" title="Pixel-art icons">
          <h3 className="sg-sub">Signature art</h3>
          <div className="sg-specimens big">
            <Specimen label="Desk lamp · lit"><Lamp color="#f0c674" /></Specimen>
            <Specimen label="Desk lamp · off"><Lamp on={false} color="#3f6d50" /></Specimen>
            <Specimen label="Shared lamp · 3 schools"><Lamp color="#5A9FF0" colors={["#5A9FF0", "#E5BD63", "#DD86BA"]} /></Specimen>
            <Specimen label="Field-guide book"><span className="sg-book"><PixelIcon name="book" /></span></Specimen>
            <Specimen label="Pocket-watch clock"><span className="sg-watch"><PocketWatch /></span></Specimen>
            <Specimen label="Study table · empty"><StudyTable /></Specimen>
            <Specimen label="Study table · seated"><StudyTable occupied /></Specimen>
            <Specimen label="Coffee"><Coffee /></Specimen>
            <Specimen label="Student"><Student /></Specimen>
          </div>
          <h3 className="sg-sub">Interface icons · 16×16 grid</h3>
          <div className="sg-specimens small">
            {ICON_NAMES.map(n => (
              <Specimen key={n} label={n}>
                <span className="sg-icon"><PixelIcon name={n} /></span>
              </Specimen>
            ))}
          </div>
        </Section>

        <Section id="art" eyebrow="04" title="Library illustrations">
          <div className="sg-art">
            <figure>
              <div className="sg-frame"><PixelScene scene="entrance" value={1} /></div>
              <figcaption>Entrance · Fisher Fine Arts Library</figcaption>
            </figure>
            <figure>
              <div className="sg-frame"><PixelScene scene="reception" value={1} /></div>
              <figcaption>Reception · front desk</figcaption>
            </figure>
            <figure>
              <div className="sg-frame"><PixelScene scene="study-room" value={1} lightColor="#f0c674" /></div>
              <figcaption>Study room · lamp lit</figcaption>
            </figure>
            <figure>
              <div className="sg-frame"><img src={`${import.meta.env.BASE_URL}art/fisher-floor-1.png`} alt="Pixel-art floor plan of Fisher Library, floor 1" /></div>
              <figcaption>Floor map · Fisher floor 1</figcaption>
            </figure>
          </div>
        </Section>

        <Section id="components" eyebrow="05" title="Components">
          <div className="sg-components">
            <div className="sg-component">
              <h3>Wood buttons</h3>
              <div className="sg-row">
                <button className="wood-button" onClick={() => setLit(l => !l)}>
                  <PixelIcon name="spark" /> {lit ? "Turn lamp off" : "Pull the lamp chain"}
                </button>
                <button className="wood-button" disabled>Disabled</button>
              </div>
              <div className="sg-row">
                <button className="text-button">Field guide <PixelIcon name="book" /></button>
              </div>
              <div className="sg-lamp-demo">
                <Lamp on={lit} color="#f0c674" />
              </div>
            </div>

            <div className="parchment sg-card">
              <p className="eyebrow">Parchment card</p>
              <h2>Start a table here?</h2>
              <p>Your seat will be held for 3 minutes while you walk over.</p>
              <p className="lp-notice">Two classmates from Engineering are nearby.</p>
              <label className="sg-field">
                <span>Nickname</span>
                <input value={name} onChange={e => setName(e.target.value)} maxLength={20} />
              </label>
              <div className="sg-row">
                <button className="wood-button"><PixelIcon name="seat" /> Start here</button>
                <button className="wood-button secondary">Not now</button>
              </div>
            </div>

            <div className="sg-component">
              <h3>Study clock</h3>
              <div className="study-clock">
                <PocketWatch />
                <div>
                  <span>Studying together</span>
                  <time>01:25:30</time>
                  <small>Arrived <time>2:05 PM</time></small>
                </div>
              </div>

              <h3>Pixel avatar &amp; tags</h3>
              <div className="sg-row">
                <span className="pixel-avatar" style={{ background: "#5A9FF0", color: "#111a18" }}>{(name.trim()[0] || "?").toUpperCase()}</span>
                <span className="pixel-avatar" style={{ background: "#B49AE7", color: "#111a18" }}>M</span>
                <span className="pixel-avatar" style={{ background: "#38251d", color: "#e8d8b5" }}>J</span>
                <span className="sg-tag"><PixelIcon name="check" /> Arrived</span>
                <span className="sg-tag hold"><PixelIcon name="pause" /> On hold</span>
              </div>

              <h3>Quietness slider</h3>
              <label className="sg-slider">
                <input type="range" min={1} max={5} value={quiet} onChange={e => setQuiet(Number(e.target.value))} aria-label="Quietness" />
                <span>{["Chatty", "Relaxed", "Focused", "Quiet", "Silent"][quiet - 1]}</span>
              </label>
            </div>
          </div>
        </Section>
      </main>
    </div>
  );
}
