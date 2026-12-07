// Attribution: Written with Claude Code (Anthropic) under teammate Wenqing Zhao's (csmasteruu)
// direction (uu-dev branch, PR #1). See ATTRIBUTIONS.md.
import { FLOOR_ART_COVERS } from './fisher-art-covers';
import './fisher-floor-labels.css';

/*
 * 2026-12-02 (uu-dev): every floor's title and compass are drawn here, on top of the map, so they
 * are never stretched with the floor plan and look the same on every floor: same badge, same
 * compass, same size and same position. The artwork's own title/compass are hidden by
 * FloorArtCovers (see fisher-art-covers.ts). Sizes come from --map-label, set by FisherMap.
 */

const stripes = (colors: string[]) => `linear-gradient(${colors.map((c, i) => `${c} ${(i / colors.length * 100).toFixed(2)}% ${((i + 1) / colors.length * 100).toFixed(2)}%`).join(', ')})`;

export function FloorArtCovers({ floor }: { floor: number }) {
  return <>{(FLOOR_ART_COVERS[floor] ?? []).map((c, i) => (
    <span key={i} className="fisher-art-cover" aria-hidden="true" style={{ left: `${c.x}%`, top: `${c.y}%`, width: `${c.w}%`, height: `${c.h}%`, background: c.color }}>
      {c.line && <span style={{ top: `${c.line.y}%`, height: `${c.line.h}%`, background: stripes(c.line.colors) }} />}
    </span>
  ))}</>;
}

/** Same badge on every floor; sized in em of --map-label, so it scales uniformly and is never stretched. */
export function FloorTitle({ name }: { name: string }) {
  return <div className="fisher-floor-title" aria-hidden="true">
    <strong>Fisher Fine Arts Library</strong><span>{name}</span>
  </div>;
}

/** North is up on every floor. */
export function FloorCompass() {
  return <div className="fisher-floor-compass" aria-hidden="true">
    <span>N</span>
    <svg viewBox="0 0 6 16" shapeRendering="crispEdges" aria-hidden="true"><path d="M2 0h2v1h1v1h1v1H4v13H2V3H0V2h1V1h1z" /></svg>
  </div>;
}
