import { describe, it, expect } from 'vitest';
import * as fs from 'fs'; import * as path from 'path';
import { computeMapLayout, identityViewport, zoomAtPoint, clampViewportPan, panBy, screenToGrid, gridToScreen, waterColorForDepth, flowArrowForGradient, clampZoom, placeMapLabels } from '../../src/simulation/mapViewport';
import { loadBostonCatchment } from '../../src/data/catchmentLoader';
const read = (p: string) => fs.readFileSync(path.resolve(__dirname, '../..', p), 'utf8');
const L = computeMapLayout(800, 600, 64);

describe('Phase 1 map viewport inverse mapping', () => {
  it('round-trips every sampled cell centre at any zoom/pan', () => {
    const viewports = [identityViewport(), zoomAtPoint(identityViewport(), 2.5, 400, 300, L), panBy(zoomAtPoint(identityViewport(), 3, 200, 150, L), -73, 41), { zoom: 8, panX: -500, panY: 120 }];
    for (const v of viewports) for (const [r, c] of [[0, 0], [17, 26], [63, 63], [32, 40]] as const) {
      const s = gridToScreen(r, c, L, v); const g = screenToGrid(s.x, s.y, L, v, 64, 64);
      expect(g && [g.row, g.col]).toEqual([r, c]); expect(g!.gx).toBeCloseTo(c + 0.5, 6); expect(g!.gy).toBeCloseTo(r + 0.5, 6);
    }
  });
  it('zoomAtPoint keeps the focal grid point stationary and clamps zoom', () => {
    const before = screenToGrid(410, 290, L, identityViewport(), 64, 64)!;
    const z = zoomAtPoint(identityViewport(), 4, 410, 290, L); const after = screenToGrid(410, 290, L, z, 64, 64)!;
    expect(after.gx).toBeCloseTo(before.gx, 6); expect(after.gy).toBeCloseTo(before.gy, 6); expect(z.zoom).toBe(4);
    expect(clampZoom(99)).toBe(8); expect(clampZoom(0.1)).toBe(1); expect(screenToGrid(-50, -50, L, identityViewport(), 64, 64)).toBeNull();
  });
  it('sandbox placement cell is exact under zoom+pan (inverse of rendering transform)', () => {
    const v = panBy(zoomAtPoint(identityViewport(), 2, L.originX + 100, L.originY + 80, L), 37, -22);
    const s = gridToScreen(17, 26, L, v); // Brookline culvert cell
    expect(screenToGrid(s.x, s.y, L, v, 64, 64)).toMatchObject({ row: 17, col: 26 });
  });
});
describe('Map facility label layout', () => {
  it('keeps all five Longwood facility labels inside the canvas without collisions', () => {
    const dataset = loadBostonCatchment();
    const { nx } = dataset.metadata.grid;
    const layout = computeMapLayout(480, 380, nx);
    const labels = dataset.criticalFacilities.map((facility) => {
      const [row, col] = facility.gridCell;
      const point = gridToScreen(row, col, layout, identityViewport());
      const text = ({
        'FAC-01-BWH': "Brigham & Women's",
        'FAC-02-BCH': "Boston Children's",
        'FAC-03-BIDMC-W': 'BIDMC West',
        'FAC-04-BIDMC-E': 'BIDMC East',
        'FAC-05-DFCI': 'Dana-Farber'
      } as Record<string, string>)[facility.facilityId];
      return { id: facility.facilityId, ...point, width: text.length * 6 + 6, height: 14 };
    });
    const bounds = { left: 4, top: 4, right: 476, bottom: 376 };
    const placements = placeMapLabels(labels, bounds);

    expect(placements).toHaveLength(5);
    for (const placement of placements) {
      expect(placement.x).toBeGreaterThanOrEqual(bounds.left);
      expect(placement.y).toBeGreaterThanOrEqual(bounds.top);
      expect(placement.x + placement.width).toBeLessThanOrEqual(bounds.right);
      expect(placement.y + placement.height).toBeLessThanOrEqual(bounds.bottom);
    }
    for (let i = 0; i < placements.length; i++) {
      for (let j = i + 1; j < placements.length; j++) {
        const a = placements[i];
        const b = placements[j];
        expect(
          a.x < b.x + b.width + 3 &&
          a.x + a.width + 3 > b.x &&
          a.y < b.y + b.height + 3 &&
          a.y + a.height + 3 > b.y
        ).toBe(false);
      }
    }
  });

  it('clamps labels near the map edges and separates crowded placements', () => {
    const bounds = { left: 4, top: 4, right: 296, bottom: 196 };
    const placements = placeMapLabels([
      { id: 'north-west', x: 1, y: 1, width: 110, height: 14 },
      { id: 'north-east', x: 299, y: 1, width: 110, height: 14 },
      { id: 'south-west', x: 1, y: 199, width: 110, height: 14 },
      { id: 'south-east', x: 299, y: 199, width: 110, height: 14 },
      { id: 'center', x: 150, y: 100, width: 110, height: 14 }
    ], bounds);

    for (const placement of placements) {
      expect(placement.x).toBeGreaterThanOrEqual(bounds.left);
      expect(placement.y).toBeGreaterThanOrEqual(bounds.top);
      expect(placement.x + placement.width).toBeLessThanOrEqual(bounds.right);
      expect(placement.y + placement.height).toBeLessThanOrEqual(bounds.bottom);
    }
    for (let i = 0; i < placements.length; i++) {
      for (let j = i + 1; j < placements.length; j++) {
        const a = placements[i];
        const b = placements[j];
        expect(
          a.x < b.x + b.width + 3 &&
          a.x + a.width + 3 > b.x &&
          a.y < b.y + b.height + 3 &&
          a.y + a.height + 3 > b.y
        ).toBe(false);
      }
    }
  });
});
describe('Phase 1 water + flow + source wiring', () => {
  it('soft depth ramp is translucent and monotonic in alpha', () => {
    expect(waterColorForDepth(0.01)[3]).toBe(0); expect(waterColorForDepth(0.05)[3]).toBeGreaterThan(0);
    expect(waterColorForDepth(0.05)[3]).toBeLessThan(waterColorForDepth(0.3)[3]); expect(waterColorForDepth(0.3)[3]).toBeLessThanOrEqual(210);
    expect(flowArrowForGradient(0, 0, 10)).toBeNull(); expect(flowArrowForGradient(0.02, 0, 10)!.length).toBeGreaterThan(flowArrowForGradient(0.002, 0, 10)!.length);
  });
  it('clampViewportPan locks pan at zoom=1 when centered and clamps zoomed pan within viewport bounds', () => {
    const atOne = clampViewportPan({ zoom: 1, panX: 400, panY: -350 }, L);
    expect(atOne).toEqual({ zoom: 1, panX: 0, panY: 0 });

    const zoomed = clampViewportPan({ zoom: 3, panX: 9999, panY: -9999 }, L);
    expect(zoomed.panX).toBe(-L.originX);
    expect(zoomed.panY).toBe(L.height - L.displaySize * 3 - L.originY);
  });
  it('canvas has Cmd/Ctrl-gated wheel zoom, drag pan, controls, bilinear water and no on-canvas legend', () => {
    const src = read('src/components/simulation/GeographicSimulationCanvas.tsx');
    expect(src).toContain("addEventListener('wheel'"); expect(src).toContain('!e.ctrlKey && !e.metaKey'); expect(src).toContain('preventDefault()'); expect(src).toContain('{ passive: false }');
    expect(src).toContain('Reset'); expect(src).toContain('imageSmoothingEnabled = true'); expect(src).toContain('waterColorForDepth');
    expect(src).not.toContain('DELTA SCREENING DEPTHS'); expect(read('src/components/simulation/MapLegend.tsx')).toContain('DELTA SCREENING DEPTHS');
  });
  it('Stage 2 has prominent Run/Pause, 1x/5x/20x, Reset at top and throttled HUD wiring', () => {
    const src = read('src/components/shell/views/FloodSimulationView.tsx');
    expect(src).toContain('▶ Run Simulation'); expect(src).toContain('⏸ Pause'); expect(src).toContain('>1×<'); expect(src).toContain('>5×<'); expect(src).toContain('>20×<');
    expect(src.indexOf('▶ Run Simulation')).toBeLessThan(src.indexOf('<GeographicSimulationCanvas')); expect(src).toContain('hudRef'); expect(src).toContain('MapLegend');
  });
  it('Flow Vectors starts enabled without overriding a later user toggle', () => {
    const context = read('src/context/IncidentWorkspaceContext.tsx');
    const shell = read('src/components/shell/AppShell.tsx');
    expect(context).toContain('vectors: true');
    expect(shell).not.toContain("if (activeStage === 'simulation' && !canvasLayers.vectors)");
  });
});
