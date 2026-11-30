import { TABLE_POSITIONS } from "./fisher.ts";

/** The only library open in the first release. Other libraries are intentionally not listed. */
export const FISHER_LIBRARY = { id: "fisher", name: "Fisher Fine Arts Library" } as const;

export type FixedTable = {
  id: string;
  floor: number;
  positionIndex: number;
  area: string;
  x: number;
  y: number;
  capacity: number;
};

/** Physical capacity keeps the original furniture rule: every fifth table seats six, the rest four. */
export function tableCapacity(positionIndex: number) {
  return positionIndex % 5 === 4 ? 6 : 4;
}

/** Fixed Fisher tables at the visible artwork furniture positions. Source for the DB seed migration. */
export const FISHER_TABLES: FixedTable[] = Object.entries(TABLE_POSITIONS).flatMap(([floor, positions]) =>
  positions.map((p, i) => ({
    id: `fisher-${floor}-${i}`,
    floor: Number(floor),
    positionIndex: i,
    area: p.area,
    x: p.x,
    y: p.y,
    capacity: tableCapacity(i),
  })),
);
