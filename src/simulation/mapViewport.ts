/**
 * Pure viewport math for the geospatial canvas (Phase 1).
 * A viewport is zoom + pan applied on top of the base square layout.
 * Screen = baseOrigin + pan + gridCoord * cellSize * zoom
 * Grid  = (screen - baseOrigin - pan) / (cellSize * zoom)
 */
export interface ViewportTransform { zoom: number; panX: number; panY: number }
export interface MapLayout { width: number; height: number; originX: number; originY: number; displaySize: number; cellSize: number }
export interface MapLabelRequest { id: string; x: number; y: number; width: number; height: number }
export interface MapLabelBounds { left: number; top: number; right: number; bottom: number }
export interface MapLabelPlacement extends MapLabelRequest {}
export const MIN_ZOOM = 1;
export const MAX_ZOOM = 8;
export const identityViewport = (): ViewportTransform => ({ zoom: 1, panX: 0, panY: 0 });
export const clampZoom = (z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));

export function computeMapLayout(width: number, height: number, nx: number, padding = 12): MapLayout {
  const displaySize = Math.max(100, Math.min(width - padding * 2, height - padding * 2));
  return { width, height, originX: Math.floor((width - displaySize) / 2), originY: Math.floor((height - displaySize) / 2), displaySize, cellSize: displaySize / nx };
}
export const viewOrigin = (l: MapLayout, v: ViewportTransform) => ({ x: l.originX + v.panX, y: l.originY + v.panY });
export const viewDisplaySize = (l: MapLayout, v: ViewportTransform) => l.displaySize * v.zoom;
export const viewCellSize = (l: MapLayout, v: ViewportTransform) => l.cellSize * v.zoom;

/** Clamp pan strictly inside the canvas viewport so the map can never be dragged out of view. */
export function clampViewportPan(v: ViewportTransform, layout: MapLayout): ViewportTransform {
  const zoom = clampZoom(v.zoom);
  const scaled = layout.displaySize * zoom;
  const panX = scaled <= layout.width
    ? 0
    : Math.min(-layout.originX, Math.max(layout.width - scaled - layout.originX, v.panX));
  const panY = scaled <= layout.height
    ? 0
    : Math.min(-layout.originY, Math.max(layout.height - scaled - layout.originY, v.panY));
  return { zoom, panX, panY };
}

/** Zoom keeping the screen focal point fixed over the same grid point. */
export function zoomAtPoint(v: ViewportTransform, factor: number, focalX: number, focalY: number, layout: MapLayout): ViewportTransform {
  const zoom = clampZoom(v.zoom * factor);
  if (zoom === v.zoom) return clampViewportPan({ ...v, zoom }, layout);
  const ratio = zoom / v.zoom;
  const ox = layout.originX + v.panX, oy = layout.originY + v.panY;
  return clampViewportPan(
    { zoom, panX: focalX - (focalX - ox) * ratio - layout.originX, panY: focalY - (focalY - oy) * ratio - layout.originY },
    layout
  );
}
export const panBy = (v: ViewportTransform, dx: number, dy: number): ViewportTransform => ({ ...v, panX: v.panX + dx, panY: v.panY + dy });

/** Inverse screen-to-grid mapping. Returns fractional grid coords plus floored cell, or null outside the map. */
export function screenToGrid(clientX: number, clientY: number, layout: MapLayout, v: ViewportTransform, nx: number, ny: number) {
  const o = viewOrigin(layout, v); const cs = viewCellSize(layout, v);
  const gx = (clientX - o.x) / cs, gy = (clientY - o.y) / cs;
  const col = Math.floor(gx), row = Math.floor(gy);
  if (row < 0 || row >= ny || col < 0 || col >= nx) return null;
  return { row, col, gx, gy };
}
export function gridToScreen(row: number, col: number, layout: MapLayout, v: ViewportTransform) {
  const o = viewOrigin(layout, v); const cs = viewCellSize(layout, v);
  return { x: o.x + (col + 0.5) * cs, y: o.y + (row + 0.5) * cs };
}

export function placeMapLabels(
  requests: MapLabelRequest[],
  bounds: MapLabelBounds,
  gap = 3
): MapLabelPlacement[] {
  const directions = [
    { x: 0, y: -1 }, { x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 0 },
    { x: 1, y: -1 }, { x: 1, y: 1 }, { x: -1, y: 1 }, { x: -1, y: -1 }
  ];
  const placed: MapLabelPlacement[] = [];
  const boundsWidth = Math.max(0, bounds.right - bounds.left);
  const boundsHeight = Math.max(0, bounds.bottom - bounds.top);

  const clamp = (request: MapLabelRequest, x: number, y: number): MapLabelPlacement => {
    const width = Math.min(request.width, boundsWidth);
    const height = Math.min(request.height, boundsHeight);
    return {
      ...request,
      width,
      height,
      x: Math.max(bounds.left, Math.min(x, bounds.right - width)),
      y: Math.max(bounds.top, Math.min(y, bounds.bottom - height))
    };
  };
  const overlaps = (a: MapLabelPlacement, b: MapLabelPlacement) =>
    a.x < b.x + b.width + gap &&
    a.x + a.width + gap > b.x &&
    a.y < b.y + b.height + gap &&
    a.y + a.height + gap > b.y;

  for (const request of requests) {
    const width = Math.min(request.width, boundsWidth);
    const height = Math.min(request.height, boundsHeight);
    let placement: MapLabelPlacement | null = null;
    const maxRing = Math.max(1, Math.ceil(Math.max(boundsWidth, boundsHeight) / Math.max(height + gap, 1)));

    for (let ring = 0; ring < maxRing && !placement; ring++) {
      const offset = 8 + ring * (height + gap);
      for (const direction of directions) {
        const x = direction.x === 0
          ? request.x - width / 2
          : request.x + direction.x * offset - (direction.x < 0 ? width : 0);
        const y = direction.y === 0
          ? request.y - height / 2
          : request.y + direction.y * offset - (direction.y < 0 ? height : 0);
        const candidate = clamp(request, x, y);
        if (placed.every((other) => !overlaps(candidate, other))) {
          placement = candidate;
          break;
        }
      }
    }

    if (!placement) {
      const stepX = Math.max(width + gap, 1);
      const stepY = Math.max(height + gap, 1);
      for (let row = 0; row * stepY + height <= boundsHeight && !placement; row++) {
        for (let col = 0; col * stepX + width <= boundsWidth; col++) {
          const candidate = clamp(
            request,
            bounds.left + col * stepX,
            bounds.top + row * stepY
          );
          if (placed.every((other) => !overlaps(candidate, other))) {
            placement = candidate;
            break;
          }
        }
      }
    }

    if (!placement) {
      throw new Error(`Unable to place map label "${request.id}" within the available canvas bounds.`);
    }
    placed.push(placement);
  }

  return placed;
}

/** Soft translucent hydrological ramp: returns [r,g,b,a] (a 0-255), transparent below 2cm. */
export function waterColorForDepth(h: number): [number, number, number, number] {
  if (!Number.isFinite(h) || h < 0.02) return [0, 0, 0, 0];
  const stops: [number, [number, number, number, number]][] = [
    [0.02, [125, 211, 252, 55]], [0.05, [56, 189, 248, 95]], [0.15, [37, 99, 235, 135]],
    [0.30, [249, 115, 22, 165]], [0.60, [220, 38, 38, 195]], [1.2, [185, 28, 28, 210]],
  ];
  if (h <= stops[0][0]) return stops[0][1];
  for (let i = 1; i < stops.length; i++) {
    if (h <= stops[i][0]) {
      const [d0, c0] = stops[i - 1], [d1, c1] = stops[i]; const t = (h - d0) / (d1 - d0);
      return [0, 1, 2, 3].map((k) => Math.round(c0[k] + (c1[k] - c0[k]) * t)) as [number, number, number, number];
    }
  }
  return stops[stops.length - 1][1];
}
/** Velocity-scaled arrow geometry from surface gradient magnitude. */
export function flowArrowForGradient(gradX: number, gradY: number, cellSize: number) {
  const mag = Math.hypot(gradX, gradY);
  if (mag <= 0.0005) return null;
  const length = Math.min(cellSize * 2.4, Math.max(cellSize * 0.7, mag * 1400));
  return { dirX: gradX / mag, dirY: gradY / mag, mag, length, lineWidth: Math.min(2.8, 1 + mag * 220), headLen: Math.min(7, 3.5 + mag * 320) };
}
