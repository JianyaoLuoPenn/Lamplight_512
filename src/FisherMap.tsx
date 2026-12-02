import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type PointerEvent as ReactPointerEvent } from 'react';
import { getFisherFloor } from './fisher';
import { mapFillSize, mapLabelSize } from './map-geometry';
import { FloorArtCovers, FloorCompass, FloorTitle } from './FisherFloorLabels';
import './fisher-map.css';
export type MapView = { zoom: number; x: number; y: number };
type Props = { floor: number; view: MapView; onViewChange: (view: MapView) => void; children?: ReactNode };
const limit = (n: number, low: number, high: number) => Math.max(low, Math.min(high, n));
const MAX_ZOOM = 8;
export function FisherMap({ floor, view, onViewChange, children }: Props) {
  const asset = getFisherFloor(floor);
  const container = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 1, height: 1 });
  // onControl: the finger landed on a table or other control. It still counts for a two-finger pinch,
  // but on its own it never pans, so tapping a table keeps working.
  const pointers = useRef(new Map<number, { x: number; y: number; onControl: boolean }>());
  const latest = useRef(view);
  latest.current = view;
  // 2026-12-02 (uu-dev): at 100% the whole floor plan is stretched to fill the camera — never cropped.
  const base = mapFillSize(size.width, size.height);
  // Floor title + compass: one size for every floor, from the camera (not the zoom), never stretched.
  const labelSize = mapLabelSize(base.width, base.height);
  const geometry = useRef({ size, base });
  geometry.current = { size, base };
  useLayoutEffect(() => {
    const element = container.current;
    if (!element) return;
    // Establish the camera before paint; ResizeObserver only handles later resizes.
    if (element.clientWidth > 0 && element.clientHeight > 0) {
      setSize({width:element.clientWidth,height:element.clientHeight});
    }
    const observer = new ResizeObserver(([entry]) => {
      const {width,height} = entry.contentRect;
      if (width > 0 && height > 0) setSize({width,height});
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [floor]);
  const update = useCallback((next: MapView) => {
    const { size: s, base: b } = geometry.current;
    const zoom = limit(next.zoom, 1, MAX_ZOOM);
    const halfX = Math.min(50, s.width / (b.width * zoom) * 50);
    const halfY = Math.min(50, s.height / (b.height * zoom) * 50);
    const result = { zoom, x: limit(next.x, halfX, 100 - halfX), y: limit(next.y, halfY, 100 - halfY) };
    latest.current = result;
    onViewChange(result);
  }, [onViewChange]);
  const zoomAt = useCallback((zoom: number, px = 0, py = 0) => {
    const current = latest.current;
    const nextZoom = limit(zoom, 1, MAX_ZOOM);
    const b = geometry.current.base;
    update({ zoom: nextZoom, x: current.x + px / b.width * (1 / current.zoom - 1 / nextZoom) * 100, y: current.y + py / b.height * (1 / current.zoom - 1 / nextZoom) * 100 });
  }, [update]);
  useEffect(() => {
    const el = container.current;
    if (!el) return;
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = el.getBoundingClientRect();
      zoomAt(latest.current.zoom * Math.exp(-event.deltaY * .002), event.clientX - rect.left - rect.width / 2, event.clientY - rect.top - rect.height / 2);
    };
    // 2026-12-02 (uu-dev): iPhone Safari zooms the whole page on a two-finger pinch unless the page
    // stops it, even with touch-action: none. Over the map, block the page's own pinch and scroll so
    // the pointer handlers below zoom and pan the map. Taps (and so table taps) are unaffected.
    const touchMove = (event: TouchEvent) => { if (event.cancelable) event.preventDefault(); };
    const gesture = (event: Event) => event.preventDefault();
    el.addEventListener('wheel', wheel, { passive: false });
    el.addEventListener('touchmove', touchMove, { passive: false });
    el.addEventListener('gesturestart', gesture);
    el.addEventListener('gesturechange', gesture);
    el.addEventListener('gestureend', gesture);
    return () => {
      el.removeEventListener('wheel', wheel);
      el.removeEventListener('touchmove', touchMove);
      el.removeEventListener('gesturestart', gesture);
      el.removeEventListener('gesturechange', gesture);
      el.removeEventListener('gestureend', gesture);
    };
  }, [zoomAt]);
  const start = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    // A new gesture starts clean, so a finger whose "up" was never seen can't linger as a ghost.
    if (event.isPrimary) pointers.current.clear();
    // A finger on a table still joins a pinch (it used to be ignored, so pinching over tables failed).
    const onControl = !!(event.target as HTMLElement).closest('button,a,input,select,textarea,[data-map-interactive]');
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY, onControl });
    if (onControl) return;
    event.currentTarget.focus({ preventScroll: true });
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const move = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(event.pointerId)) return;
    const before = [...pointers.current.values()];
    const own = pointers.current.get(event.pointerId)!;
    pointers.current.set(event.pointerId, { ...own, x: event.clientX, y: event.clientY });
    const after = [...pointers.current.values()];
    const v = latest.current;
    if (before.length >= 2) {
      const center = (p: typeof before) => ({ x: (p[0].x + p[1].x) / 2, y: (p[0].y + p[1].y) / 2 });
      const distance = (p: typeof before) => Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
      const a = center(before), b = center(after), rect = container.current!.getBoundingClientRect();
      const zoom = limit(v.zoom * distance(after) / Math.max(1, distance(before)), 1, MAX_ZOOM);
      const localX = a.x - rect.left - rect.width / 2, localY = a.y - rect.top - rect.height / 2;
      update({ zoom, x: v.x + localX / base.width * (1 / v.zoom - 1 / zoom) * 100 - (b.x - a.x) / (base.width * zoom) * 100, y: v.y + localY / base.height * (1 / v.zoom - 1 / zoom) * 100 - (b.y - a.y) / (base.height * zoom) * 100 });
    } else if (!own.onControl) {
      update({ ...v, x: v.x - (after[0].x - before[0].x) / (base.width * v.zoom) * 100, y: v.y - (after[0].y - before[0].y) / (base.height * v.zoom) * 100 });
    }
  };
  const end = (event: ReactPointerEvent<HTMLDivElement>) => { pointers.current.delete(event.pointerId); };
  const zoom = limit(view.zoom, 1, MAX_ZOOM);
  const imageWidth = base.width * zoom, imageHeight = base.height * zoom;
  return <div className="fisher-map-slot"><div className="fisher-map-frame"><div className="fisher-map" ref={container} tabIndex={0} role="region" aria-label={`${asset.name} map. Drag to pan. Pinch, scroll or press plus and minus to zoom. Arrow keys pan.`} data-testid="fisher-map" onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end} onKeyDown={event => {
    if ((event.target as HTMLElement).closest('button,a,input,select,textarea')) return;
    const v = latest.current, step = event.shiftKey ? 15 : 5;
    if (event.key === '+' || event.key === '=') zoomAt(v.zoom + .25);
    else if (event.key === '-') zoomAt(v.zoom - .25);
    else if (event.key === 'Home' || event.key === '0') update({ zoom: 1, x: 50, y: 50 });
    else if (event.key.startsWith('Arrow')) update({ ...v, x: v.x + (event.key === 'ArrowRight' ? step : event.key === 'ArrowLeft' ? -step : 0) / v.zoom, y: v.y + (event.key === 'ArrowDown' ? step : event.key === 'ArrowUp' ? -step : 0) / v.zoom });
    else return;
    event.preventDefault();
  }}>
    <div className="fisher-map-layer" data-testid="fisher-map-layer" style={{ '--map-label': `${labelSize}px`, width: imageWidth, height: imageHeight, transform: `translate(${size.width / 2 - view.x / 100 * imageWidth}px, ${size.height / 2 - view.y / 100 * imageHeight}px)` } as CSSProperties}>
      <img src={asset.src} alt={`Approved pixel artwork of Fisher Fine Arts Library, ${asset.name}. Illustrative, not a verified indoor survey.`} width={asset.width} height={asset.height} draggable={false} />
      <FloorArtCovers floor={asset.id} />
      <FloorTitle name={asset.name} />
      <FloorCompass />
      <div className="fisher-map-overlays">{children}</div>
    </div>
    </div>
  </div></div>;
}
export default FisherMap;
