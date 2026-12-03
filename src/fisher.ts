/** Approved source artwork. Furniture/availability are illustrative, not surveyed. */
export const FISHER_FLOORS = [
  { id: 0, label: 'Ground', name: 'Ground Floor', src: '/fisher/pixel-1-clean.png', width: 1254, height: 1254 },
  { id: 1, label: '1F', name: 'First Floor', src: '/fisher/pixel-2-clean.png', width: 1254, height: 1254 },
  { id: 2, label: '2F', name: 'Second Floor', src: '/fisher/pixel-3-clean.png', width: 1086, height: 1449 },
  { id: 3, label: '3F', name: 'Third Floor', src: '/fisher/pixel-4-clean.png', width: 1254, height: 1254 },
  { id: 4, label: '4F', name: 'Fourth Floor', src: '/fisher/pixel-5-clean.png', width: 1254, height: 1254 },
] as const;
export function getFisherFloor(id: number) { return FISHER_FLOORS.find(f => f.id === id) ?? FISHER_FLOORS[1]; }
/**
 * Furniture types drawn in the artwork, each with one fixed seat count (user decision 2026-12-02):
 * carrel = single study booth or one-chair desk (1), desk = two-chair desk (2),
 * small = small square or short table with chairs on several sides (4), long = long reading table.
 * Long tables have different numbers of chairs in the artwork, so each one lists its own seat count
 * (third value in its point; user decision 2026-12-02). Other types use the type's capacity.
 */
export type TableType = 'carrel' | 'desk' | 'small' | 'long';
export const TABLE_TYPE_CAPACITY: Record<TableType, number> = { carrel: 1, desk: 2, small: 4, long: 6 };
export type IllustrativeTablePosition = { x: number; y: number; area: string; type: TableType; seats?: number };
/** Points are [x, y] or, for long tables, [x, y, chairs drawn in the artwork]. */
const positions = (points: number[][], area: string, type: TableType): IllustrativeTablePosition[] =>
  points.map(([x, y, seats]) => (seats === undefined ? { x, y, area, type } : { x, y, area, type, seats }));
/** Centers of visible furniture in approved artwork, never a claim about actual tables or seating. */
export const TABLE_POSITIONS: Record<number, IllustrativeTablePosition[]> = {
  0: [...positions([[53.9,21.8],[61.7,21.8],[53.9,27.7],[61.7,27.7],[53.9,33.5],[61.7,33.5],[53.9,39.4],[61.7,39.4],[53.9,45.2],[61.7,45.2],[53.9,51.2],[61.7,51.2]], 'Illustrated central hall', 'desk'), ...positions([[30.2,62,6],[30.2,72,6],[30.2,79,6]], 'Illustrated room 039', 'long'), ...positions([[52.6,15.1],[55.8,13.7],[60.4,13.6],[62.8,15.1]], 'North apse', 'carrel'), ...positions([[43,41]], 'Architectural Archives', 'small'), ...positions([[68.6,79],[71.7,79]], 'Materials Library', 'desk')],
  1: [...positions([[54.2,11],[60.6,11],[50.5,15.4],[64.5,15.4]], 'Apse', 'small'), ...positions([[53,26.8],[61.6,26.8]], 'Class of 1964 Reading Room', 'small'), ...positions([[53,35.4,7],[61.4,35.4,7],[53.2,50.3,7],[61.4,50.2,7]], 'Class of 1964 Reading Room', 'long'), ...positions([[45.6,67.1],[68.3,67.1],[54,74.8],[61.8,74.8],[46.2,82.7],[69,82.7]], 'Illustrated south stacks', 'small'), ...positions([[69.9,41.1],[69.9,49]], 'East corridor', 'small')],
  2: [...positions([[54.8,11.8],[62,11.8],[43.7,21.3],[73,21.3]], 'Illustrated apse', 'small'), ...positions([[71.2,69.4],[77.3,69.4],[71.1,72.5],[77.4,72.5],[71.5,79.3],[77.4,79.3],[71.6,82.7],[77.4,82.7]], 'Illustrated south carrels', 'carrel'), ...positions([[53.2,26.1],[63.3,26.1],[53.3,33.2],[63.3,33.2],[53.3,40.1],[63.3,40.1],[53.4,47.5],[63.3,47.5]], 'North reading room', 'desk')],
  3: [...positions([[42.5,69.6,5],[53.7,69.6,6],[42.4,75.2,6],[53.7,75.2,7],[42.4,80.7,7],[53.7,80.7,7]], 'Illustrated south reading area', 'long'), ...positions([[62.3,67.6],[68.7,67.6],[62.3,71.6],[70.8,71.6],[62.3,75.6],[70.8,75.6],[62.3,79.6],[70.7,80]], 'Illustrated south carrels', 'carrel'), ...positions([[54.1,13.8]], 'North reading room', 'small'), ...positions([[54.1,21.1,5],[54.1,28.3,5],[54.1,39.1,7],[54.1,47.6,7]], 'North reading room', 'long'), ...positions([[64.4,67.6],[70.8,67.6],[64.4,79.6],[68.7,79.8]], 'Illustrated south carrels', 'carrel')],
  4: [...positions([[42.3,73.5,8],[57,73.5,8],[42.3,81.8,8],[57,81.8,8]], 'Illustrated south reading area', 'long'), ...positions([[68,71],[73.6,71],[68,76],[73.6,76],[68,83],[73.6,82.7]], 'Illustrated south carrels', 'carrel'), ...positions([[54.3,15.7],[61.4,15.7],[53.9,22.6],[61.5,22.6],[54.6,32.8],[61.5,32.8],[54.3,43.4],[61.5,43.4],[54.4,54],[61.6,54]], 'North reading room', 'small')],
};
export const FISHER_ROUTE_VERIFIED = false;
export const FISHER_MAP_NOTICE = 'Illustrative floor artwork. Table locations and availability are simulated; indoor routes are not verified.';
export function illustrativeTables(floor: number): IllustrativeTablePosition[] { return TABLE_POSITIONS[floor] ?? TABLE_POSITIONS[1]; }
