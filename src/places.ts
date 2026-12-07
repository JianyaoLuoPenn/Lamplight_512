// Attribution: Written with Claude Code (Anthropic, Claude Opus) under Jianyao Luo's direction,
// review and testing. See ATTRIBUTIONS.md.
import { TABLE_POSITIONS, TABLE_TYPE_CAPACITY, type TableType } from "./fisher.ts";

/** The only library open in the first release. Other libraries are intentionally not listed. */
export const FISHER_LIBRARY = { id: "fisher", name: "Fisher Fine Arts Library" } as const;

export type FixedTable = {
  id: string;
  floor: number;
  positionIndex: number;
  area: string;
  x: number;
  y: number;
  type: TableType;
  capacity: number;
};

/**
 * Physical capacity follows the furniture drawn in the artwork (2026-12-02; was every fifth table = 6, else 4):
 * long tables use their own chair count, every other type its type's capacity.
 */
export function tableCapacity(type: TableType, seats?: number) {
  return seats ?? TABLE_TYPE_CAPACITY[type];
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
    type: p.type,
    capacity: tableCapacity(p.type, p.seats),
  })),
);
