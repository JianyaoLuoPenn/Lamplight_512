// Attribution: Written with Claude Code (Anthropic) under teammate Wenqing Zhao's (csmasteruu)
// direction (uu-dev branch, PR #1). See ATTRIBUTIONS.md.
/*
 * 2026-12-02 (uu-dev): patches over the title and compass that are baked into each floor's artwork.
 *
 * Each floor's PNG has its own title and compass, in a different style and place (3F's title is at
 * the bottom, 2F has a second label at the bottom, the Ground floor has two compasses). Because the
 * map page stretches the artwork, they got stretched too. The PNGs are Git LFS files we must not
 * edit, so each baked-in title/compass is covered with the background colour measured around it,
 * and FisherFloorLabels.tsx draws one shared title and compass on top, never stretched.
 *
 * Values are % of the artwork (so the patches stretch with it). `line` redraws, inside the patch,
 * a frame line that ran behind a bottom label: y/h in % of the patch, one colour per artwork pixel row.
 * Keys are floor ids (0 = Ground … 4 = 4F), matching FISHER_FLOORS.
 */
export type ArtCover = { x: number; y: number; w: number; h: number; color: string; line?: { y: number; h: number; colors: string[] } };

export const FLOOR_ART_COVERS: Record<number, ArtCover[]> = {
  0: [
    { x: 4.545, y: 3.987, w: 36.523, h: 7.895, color: '#11211e' },
    { x: 92.584, y: 4.705, w: 2.552, h: 7.097, color: '#10201d' },
    { x: 12.36, y: 16.746, w: 2.951, h: 8.692, color: '#10211e' },
  ],
  1: [
    { x: 4.226, y: 3.828, w: 36.762, h: 9.809, color: '#11201b' },
    { x: 93.461, y: 3.828, w: 2.392, h: 5.821, color: '#101f1b' },
  ],
  2: [
    { x: 4.42, y: 3.244, w: 40.516, h: 2.83, color: '#0f201c' },
    { x: 4.144, y: 5.245, w: 32.689, h: 2.692, color: '#0f211c' },
    { x: 94.291, y: 2.968, w: 1.934, h: 4.141, color: '#0f201c' },
    { x: 27.348, y: 94.341, w: 45.304, h: 3.589, color: '#0e201c', line: { y: 53.846, h: 5.769, colors: ['#192a21', '#29392a', '#1f2f24'] } },
  ],
  3: [
    { x: 89.394, y: 3.828, w: 2.392, h: 6.3, color: '#101e1d' },
    { x: 31.978, y: 90.909, w: 33.333, h: 5.104, color: '#101f1d', line: { y: 64.062, h: 7.812, colors: ['#13201c', '#43452f', '#66603d', '#444630', '#14211d'] } },
  ],
  4: [
    { x: 5.582, y: 4.226, w: 35.327, h: 10.048, color: '#0d1e1c' },
    { x: 91.786, y: 4.306, w: 2.472, h: 6.061, color: '#0d1e1c' },
  ],
};
