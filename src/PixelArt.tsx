import { useEffect, useId, useRef, type CSSProperties } from "react";
import { drawScene, FRONT_DESK_SPOT, type ArtScene } from "./art";
import { lampBrightness } from "./data";

export function PixelScene({
  scene,
  value = 0,
  className = "",
  lightColor,
}: {
  scene: ArtScene;
  value?: number;
  className?: string;
  lightColor?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const val = useRef(value);
  val.current = value;
  const tint = useRef(lightColor);
  tint.current = lightColor;
  useEffect(() => {
    const canvas = ref.current!;
    const context = canvas.getContext("2d")!;
    let frame = 0;
    let last = -100;
    let illumination = value;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    function paint(time: number) {
      if (time - last > (reduce ? 120 : 65)) {
        illumination +=
          Math.sign(val.current - illumination) *
          Math.min(Math.abs(val.current - illumination), reduce ? 1 : 0.11);
        drawScene(
          context,
          scene,
          reduce ? 0 : time,
          scene === "desk" || scene === "lamp-desk" || scene === "study-room"
            ? illumination
            : val.current,
          tint.current,
        );
        last = time;
      }
      frame = requestAnimationFrame(paint);
    }
    frame = requestAnimationFrame(paint);
    return () => cancelAnimationFrame(frame);
  }, [scene]);
  return (
    <canvas
      ref={ref}
      width={scene === "map" ? 600 : 800}
      height={scene === "map" ? 620 : scene === "entrance" ? 560 : 500}
      className={`pixel-scene ${className}`}
      aria-hidden="true"
    />
  );
}

export function BackgroundFrontDesk({ onVisit }: { onVisit: () => void }) {
  const { x, y, width, height } = FRONT_DESK_SPOT;
  return (
    <button
      className="background-front-desk"
      aria-label="Visit the front desk to edit study preferences"
      aria-describedby="front-desk-hint"
      onClick={onVisit}
      style={{
        left: `${x / 8}%`,
        top: `${y / 5}%`,
        width: `${width / 8}%`,
        height: `${height / 5}%`,
      }}
    >
      <span className="front-desk-plaque">Front desk</span>
      <span className="front-desk-hint" id="front-desk-hint">
        Change study preferences
      </span>
    </button>
  );
}

export function Coffee({ className = "" }: { className?: string }) {
  return (
    <svg
      className={`coffee-cup ${className}`}
      viewBox="0 0 64 66"
      aria-hidden="true"
      shapeRendering="crispEdges"
    >
      <g className="coffee-steam">
        <path
          d="M22 5h3v7h-3zm3-4h3v5h-3zM36 9h3v7h-3zm-3-6h3v7h-3zM45 1h2v7h-2z"
          fill="#d1c9a4"
          opacity=".65"
        />
      </g>
      <path d="M4 53h54v4h4v4H0v-4h4z" fill="#4a3825" />
      <path d="M7 51h47v3h5v4H3v-4h4z" fill="#a5966e" />
      <path d="M13 25h34v25h-4v4H17v-4h-4z" fill="#c6b88e" />
      <path d="M15 26h5v23h-5zM20 49h21v3H20z" fill="#e8d8b5" />
      <path d="M45 29h12v4h4v12h-4v4H45v-5h10V34H45z" fill="#c6b88e" />
      <path d="M16 20h27v3h5v6H11v-6h5z" fill="#e1d1a4" />
      <path d="M17 22h25v2h3v3H14v-3h3z" fill="#413022" />
      <path d="M20 23h19v2H20z" fill="#7c5633" />
    </svg>
  );
}

export function Lamp({
  on = true,
  color = "#3f6d50",
  className = "",
  style,
  angle = 0,
  quietness,
  colors,
}: {
  on?: boolean;
  color?: string;
  className?: string;
  style?: CSSProperties;
  angle?: number;
  quietness?: number;
  colors?: string[];
}) {
  const gradientId = useId();
  const shade = colors && colors.length > 1 ? `url(#${gradientId})` : color;
  return (
    <svg
      viewBox="0 0 120 132"
      className={`pixel-lamp ${on ? "lit" : ""} ${className}`}
      style={style}
      aria-hidden="true"
      shapeRendering="crispEdges"
    >
      {colors && colors.length > 1 && <defs><linearGradient id={gradientId} x1="0" x2="1" y1="0" y2="0">
        {colors.flatMap((part, i) => [
          <stop key={`${i}-start`} offset={`${i / colors.length * 100}%`} stopColor={part} />,
          <stop key={`${i}-end`} offset={`${(i + 1) / colors.length * 100}%`} stopColor={part} />,
        ])}
      </linearGradient></defs>}
      {on && (
        <g className="lamp-halo" style={quietness === undefined ? undefined : { opacity: lampBrightness(quietness), animation: "none" }}>
          <path d="M29 40H91L113 112H7Z" fill={color} opacity={quietness === undefined ? ".07" : ".22"} />
          <path d="M34 41H86L103 106H17Z" fill={color} opacity={quietness === undefined ? ".07" : ".22"} />
          <path d="M40 43H80L94 99H26Z" fill={color} opacity={quietness === undefined ? ".07" : ".22"} />
        </g>
      )}
      <path d="M28 118H92V124H100V128H20V124H28Z" fill="#30291e" />
      <path d="M31 113H89V117H96V123H24V117H31Z" fill="#846535" />
      <path d="M36 111H84V115H92V120H28V115H36Z" fill="#b58d48" />
      <path d="M39 113H81V115H87V117H33V115H39Z" fill="#d4ae60" />
      <path d="M55 42H65V109H72V113H48V109H55Z" fill="#735b32" />
      <path d="M57 44H61V108H65V110H54V107H57Z" fill="#d5ae61" />
      <path d="M56 96H65V101H56ZM54 53H67V58H54Z" fill="#a37d3e" />
      <g style={{ transform: `rotate(${angle}deg)`, transformOrigin: "60px 40px" }}>
        <path d="M23 15H91V19H99V25H104V43H98V47H21V43H16V26H20V20H23Z" fill="#152c23" />
        <path d="M26 16H88V20H96V26H100V40H21V27H24V21H26Z" fill={shade} />
        <path d="M29 18H85V21H91V24H28Z" fill="#83a278" opacity=".7" />
        <path d="M25 25H29V36H25ZM29 22H37V25H29Z" fill="#b1bf8c" opacity=".6" />
        <path d="M86 24H96V38H90V32H86Z" fill="#243f30" opacity=".7" />
        {quietness !== undefined && <path d="M26 16H88V20H96V26H100V40H21V27H24V21H26Z" fill="#071b14" opacity={(1 - lampBrightness(quietness)) * 0.4} />}
        <path d="M21 39H100V43H21Z" fill="#a18b48" />
        <path d="M26 41H96V44H26Z" fill={on ? color : "#9b9465"} />
        {on && <path d="M26 41H96V44H26Z" fill="#fff2ca" opacity={quietness === undefined ? 0.8 : lampBrightness(quietness)} />}
        <path d="M40 10H79V14H86V16H33V14H40Z" fill="#233f2e" />
        <path d="M54 8H64V11H54Z" fill="#af8b47" />
      </g>
    </svg>
  );
}

export function StudyTable({
  occupied = false,
  className = "",
}: {
  occupied?: boolean;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 80 70"
      className={`study-table ${occupied ? "occupied-table" : "empty-table"} ${className}`}
      aria-hidden="true"
      shapeRendering="crispEdges"
    >
      <path d="M5 9h70v39H5zM29 53h24v14H29z" fill="#252b1e" />
      <path d="M3 5h70v37H3z" fill="#9a7546" />
      <path d="M6 8h64v30H6z" fill="#765334" />
      <path d="M7 9h62v2H7zM9 18h22v1H9zm24 12h28v1H33z" fill="#af8750" />
      <path d="M3 39h70v4H3zM9 43h5v7H9zm54 0h5v7h-5z" fill="#4d3725" />
      <path d="M30 49h21v13H30z" fill="#967044" />
      <path d="M33 51h15v8H33z" fill="#665033" />
      {occupied && (
        <g className="seated-reader">
          <path d="M28 39h23v14H28z" fill="#657b53" />
          <path d="M26 39h5v8h-5zm23 0h5v8h-5z" fill="#ba946a" />
          <path d="M33 43h14v13H33z" fill="#3e3024" />
          <path d="M35 44h10v5H35z" fill="#72543a" />
          <path d="M32 17h20v13H32z" fill="#d6c59a" />
          <path d="M41 18h1v11h-1zM35 20h4v1h-4zm9 0h5v1h-5z" fill="#9b865c" />
        </g>
      )}
    </svg>
  );
}

export function PixelIcon({
  name,
  className = "",
}: {
  name: "book" | "arrow" | "close" | "seat" | "check" | "spark" | "stairs" | "pause" | "leaf" | "frontDesk";
  className?: string;
}) {
  const paths = {
    book: (
      <>
        <path d="M2 3h5v1h2V3h5v11H9v1H7v-1H2z" fill="#b39a62" />
        <path d="M3 4h4v1h1v8H7v-1H3zm6 1h1V4h3v8h-3v1H9z" fill="#e8d8b5" />
        <path d="M4 6h2v1H4zm6 0h2v1h-2z" fill="#966a45" />
      </>
    ),
    arrow: <path d="M8 2h2v2h2v2h2v4h-2v2h-2v2H8v-4H2V6h6z" fill="currentColor" />,
    close: (
      <path
        d="M3 2h2v2h2v2h2V4h2V2h2v3h-2v2H9v2h2v2h2v3h-2v-2H9v-2H7v2H5v2H3v-3h2V9h2V7H5V5H3z"
        fill="currentColor"
      />
    ),
    seat: (
      <>
        <path d="M4 2h8v7H4zM2 8h2v4h8V8h2v6h-2v2h-2v-2H6v2H4v-2H2z" fill="currentColor" />
        <path d="M5 3h6v4H5z" fill="#604f31" />
      </>
    ),
    check: (
      <path d="M1 7h3v3h2V8h2V6h2V4h2V2h3v4h-2v2h-2v2H9v2H7v2H4v-2H2v-2H1z" fill="currentColor" />
    ),
    spark: <path d="M7 0h2v4h2v2h4v3h-4v2H9v4H7v-4H5V9H1V6h4V4h2z" fill="currentColor" />,
    stairs: <path d="M1 12h3V9h3V6h3V3h5v2h-3v3H9v3H6v3H1z" fill="currentColor" />,
    pause: <path d="M3 2h4v12H3zm6 0h4v12H9z" fill="currentColor" />,
    leaf: <path d="M8 1h5v7h-2v3H8v2H5v2H3v-3H2V7h2V4h4zm1 4H7v3H5v3h2V9h2z" fill="currentColor" />,
    // 2026-12-02 (uu-dev): the student librarian behind the front desk (same colours as the reception art).
    frontDesk: (
      <>
        <path d="M5 1h6v1H5zM4 2h8v1H4z" fill="#34271e" />
        <path d="M4 3h8v1H4z" fill="#483629" />
        <path d="M4 4h1v1H4zM7 4h2v1H7zM11 4h1v1H11zM4 5h2v1H4zM7 5h2v1H7zM10 5h2v1H10zM4 6h8v1H4zM5 7h6v1H5zM2 10h1v1H2zM13 10h1v1H13z" fill="#ba946a" />
        <path d="M5 4h2v1H5zM9 4h2v1H9z" fill="#d5b771" />
        <path d="M6 5h1v1H6zM9 5h1v1H9z" fill="#30271e" />
        <path d="M3 8h10v1H3zM2 9h12v1H2zM3 10h10v1H3z" fill="#5f7355" />
        <path d="M0 11h8v1H0zM12 11h4v1H12z" fill="#b08750" />
        <path d="M8 11h4v1H8z" fill="#d5c196" />
        <path d="M0 12h16v1H0zM0 13h1v1H0zM7 13h1v1H7zM15 13h1v1H15zM0 14h1v1H0zM7 14h1v1H7zM15 14h1v1H15zM0 15h16v1H0z" fill="#9c7041" />
        <path d="M1 13h6v1H1zM8 13h7v1H8zM1 14h6v1H1zM8 14h7v1H8z" fill="#4f3524" />
      </>
    ),
  };
  return (
    <svg
      viewBox="0 0 16 16"
      className={`pixel-icon ${className}`}
      aria-hidden="true"
      shapeRendering="crispEdges"
    >
      {paths[name]}
    </svg>
  );
}

export function Student({ walking = false }: { walking?: boolean }) {
  return (
    <svg
      viewBox="0 0 24 36"
      className={`student-sprite ${walking ? "walking" : ""}`}
      aria-hidden="true"
      shapeRendering="crispEdges"
    >
      <path d="M7 1h11v3h3v10h-3v3H7v-3H4V5h3z" fill="#403026" />
      <path d="M7 8h11v7H7z" fill="#c8a476" />
      <path d="M9 10h2v2H9zm6 0h2v2h-2z" fill="#2a2a22" />
      <path d="M6 16h13v3h3v11h-4v-6H7v6H3V19h3z" fill="#6e8860" />
      <path d="M9 18h7v12H9z" fill="#a88e53" />
      <path className="sprite-leg-one" d="M7 28h5v7H5v-3h2z" fill="#44382a" />
      <path className="sprite-leg-two" d="M13 28h5v4h2v3h-7z" fill="#302d25" />
    </svg>
  );
}
