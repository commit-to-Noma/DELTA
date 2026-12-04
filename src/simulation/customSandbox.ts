/**
 * Click-anywhere sandbox: judge-placed custom actions on the real 2D solver.
 * Pump = point sink inlet, Barrier = raised cells, Blockage = raised impermeable
 * block (elevation up, infiltration off). All are screening representations,
 * labelled as such in the UI — never presented as surveyed engineering.
 */
import { BostonCatchmentDataset, createHydraulicConfigFromCatchment } from '../data/catchmentLoader';
import { createHydraulicState, stepHydraulics, HydraulicGridConfig, SimulationState } from './hydraulicSolver';
import { AUTHORITATIVE_DISRUPTIONS } from './disruptionEngine';
import type { RainfallScheduleInput } from './disruptionEngine';

export type CustomActionType = 'PUMP' | 'BARRIER' | 'BLOCKAGE';
export interface CustomAction { id: string; row: number; col: number; type: CustomActionType; strength: number; }
export interface CustomSandboxResult {
  actions: CustomAction[]; rainfallScale: number; profileId: string;
  baseline: { currentStorageM3: number; maxWaterDepthM: number; waterDepth: Float64Array };
  custom: { currentStorageM3: number; maxWaterDepthM: number; waterDepth: Float64Array };
  delta: { avoidedVolumeM3: number; peakDepthDeltaM: number; adverseCellCount: number; beneficialCellCount: number; peakAdverseRiseM: number };
  summary: string;
}

export interface CustomCatchmentPreset {
  id: string;
  name: string;
  crs: string;
  nx: number;
  ny: number;
  dx: number;
  dy: number;
  elevationMatrix: number[][];
}

export const CUSTOM_ACTION_LIMITS: Record<CustomActionType, { min: number; max: number; unit: string; label: string }> = {
  PUMP: { min: 0.5, max: 4, unit: 'm³/s sink', label: 'Mobile pump' },
  BARRIER: { min: 0.2, max: 1, unit: 'm crest', label: 'Deployable barrier' },
  BLOCKAGE: { min: 0.3, max: 0.6, unit: 'm block', label: 'Debris blockage' },
};

type JsonObject = Record<string, unknown>;

function isObject(value: unknown): value is JsonObject {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function invalidPreset(message: string): never {
  throw new Error(`Invalid catchment preset: ${message}`);
}

export function parseCustomCatchmentPreset(input: unknown): CustomCatchmentPreset {
  if (!isObject(input)) return invalidPreset('expected a JSON object or GeoJSON Feature/FeatureCollection.');

  const collectionFeatures = input.type === 'FeatureCollection' && Array.isArray(input.features)
    ? input.features
    : null;
  if (input.type === 'FeatureCollection' && !collectionFeatures) {
    return invalidPreset('GeoJSON FeatureCollection must contain a features array.');
  }
  const feature = input.type === 'Feature'
    ? input
    : collectionFeatures?.length === 1 && isObject(collectionFeatures[0])
      ? collectionFeatures[0]
      : null;
  if ((input.type === 'Feature' || collectionFeatures) && !feature && collectionFeatures?.length !== 0) {
    return invalidPreset('GeoJSON must contain one grid feature or per-cell features.');
  }

  const rootProperties = isObject(input.properties) ? input.properties : {};
  const featureProperties = isObject(feature?.properties) ? feature.properties : {};
  const properties: JsonObject = { ...rootProperties, ...featureProperties, ...input };
  const grid = isObject(properties.grid) ? properties.grid : properties;
  const nx = grid.nx ?? properties.nx;
  const ny = grid.ny ?? properties.ny;
  if (!Number.isInteger(nx) || !Number.isInteger(ny) || Number(nx) < 1 || Number(ny) < 1) {
    return invalidPreset('grid nx and ny must be positive integers.');
  }
  if (Number(nx) > 256 || Number(ny) > 256) {
    return invalidPreset('grid dimensions may not exceed 256 × 256 cells.');
  }

  const rawCellSize = grid.cellSize ?? properties.cellSize;
  const rawDx = grid.dx ?? properties.dx ?? (isObject(rawCellSize) ? rawCellSize.x : rawCellSize);
  const rawDy = grid.dy ?? properties.dy ?? (isObject(rawCellSize) ? rawCellSize.y : rawDx);
  const dx = typeof rawDx === 'number' ? rawDx : Number.NaN;
  const dy = typeof rawDy === 'number' ? rawDy : Number.NaN;
  if (!Number.isFinite(dx) || dx <= 0 || !Number.isFinite(dy) || dy <= 0) {
    return invalidPreset('a positive finite cellSize or positive finite dx and dy are required.');
  }

  const crsValue = properties.crs ?? properties.crsLabel;
  const crs = typeof crsValue === 'string' ? crsValue.trim() : '';
  if (!crs || crs.length > 128) return invalidPreset('a non-empty CRS label (max 128 characters) is required.');

  let matrix: unknown = grid.elevationMatrix ?? grid.elevations ??
    properties.elevationMatrix ?? properties.elevations;
  if (!Array.isArray(matrix) && collectionFeatures && collectionFeatures.length > 1) {
    const cells = Array.from({ length: Number(ny) }, () => new Array<number | undefined>(Number(nx)));
    for (const item of collectionFeatures) {
      if (!isObject(item) || !isObject(item.properties)) {
        return invalidPreset('each GeoJSON cell feature must have row, col, and elevation properties.');
      }
      const { row, col } = item.properties;
      const elevation = item.properties.elevation ?? item.properties.elevationM;
      if (!Number.isInteger(row) || !Number.isInteger(col) ||
          Number(row) < 0 || Number(row) >= Number(ny) ||
          Number(col) < 0 || Number(col) >= Number(nx) ||
          typeof elevation !== 'number' || !Number.isFinite(elevation) ||
          cells[Number(row)][Number(col)] !== undefined) {
        return invalidPreset('GeoJSON cell features must uniquely cover valid row/col indices with finite elevations.');
      }
      cells[Number(row)][Number(col)] = elevation;
    }
    if (cells.some((row) => row.some((value) => value === undefined))) {
      return invalidPreset('GeoJSON cell features must cover every grid cell.');
    }
    matrix = cells;
  }

  if (!Array.isArray(matrix) || matrix.length !== Number(ny)) {
    return invalidPreset(`elevation matrix must contain exactly ${ny} rows.`);
  }
  const elevationMatrix: number[][] = [];
  for (let row = 0; row < Number(ny); row++) {
    const values: unknown = matrix[row];
    if (!Array.isArray(values) || values.length !== Number(nx)) {
      return invalidPreset(`elevation row ${row} must contain exactly ${nx} cells.`);
    }
    if (!values.every((value): value is number => typeof value === 'number' && Number.isFinite(value))) {
      return invalidPreset(`elevation row ${row} contains a non-finite or non-numeric value.`);
    }
    elevationMatrix.push([...values]);
  }

  const nameValue = properties.name ?? properties.catchmentName;
  const name = typeof nameValue === 'string' && nameValue.trim()
    ? nameValue.trim().slice(0, 120)
    : 'Custom catchment';
  const fingerprintSource = JSON.stringify({ crs, dx, dy, elevationMatrix });
  let fingerprint = 2166136261;
  for (let index = 0; index < fingerprintSource.length; index++) {
    fingerprint = Math.imul(fingerprint ^ fingerprintSource.charCodeAt(index), 16777619);
  }

  return {
    id: `custom-${Number(nx)}x${Number(ny)}-${(fingerprint >>> 0).toString(16)}`,
    name,
    crs,
    nx: Number(nx),
    ny: Number(ny),
    dx,
    dy,
    elevationMatrix
  };
}

export function validateCustomAction(a: Partial<CustomAction>, nx = 64, ny = 64): CustomAction {
  if (!a || !['PUMP', 'BARRIER', 'BLOCKAGE'].includes(a.type as string)) throw new Error('Custom action type must be PUMP, BARRIER or BLOCKAGE');
  const row = Math.round(Number(a.row)); const col = Math.round(Number(a.col));
  if (!Number.isFinite(row) || !Number.isFinite(col) || row < 0 || col < 0 || row >= ny || col >= nx) throw new Error(`Custom action cell [${a.row}, ${a.col}] is outside the ${nx}×${ny} grid`);
  const lim = CUSTOM_ACTION_LIMITS[a.type as CustomActionType];
  const strength = Math.min(lim.max, Math.max(lim.min, Number(a.strength) || lim.min));
  return { id: a.id || `custom-${a.type!.toLowerCase()}-${row}-${col}`, row, col, type: a.type as CustomActionType, strength: Math.round(strength * 100) / 100 };
}

export function applyCustomActions(config: HydraulicGridConfig, actions: CustomAction[]): HydraulicGridConfig {
  const elevation = new Float64Array(config.elevation);
  const infiltrationRate = config.infiltrationRate ? new Float64Array(config.infiltrationRate) : undefined;
  const drainageInlets = (config.drainageInlets || []).map(i => ({ ...i }));
  for (const a of actions) {
    const idx = a.row * config.nx + a.col;
    if (a.type === 'PUMP') drainageInlets.push({ index: idx, capacityM3PerSec: a.strength, blockageRatio: 0, inletId: `SANDBOX-PUMP-${a.row}-${a.col}` });
    if (a.type === 'BARRIER') { for (let dc = -1; dc <= 1; dc++) { const c = a.col + dc; if (c >= 0 && c < config.nx) elevation[a.row * config.nx + c] += a.strength; } }
    if (a.type === 'BLOCKAGE') { elevation[idx] += a.strength; if (infiltrationRate) infiltrationRate[idx] = 0; }
  }
  return { ...config, elevation, infiltrationRate, drainageInlets };
}

function coarsen(config: HydraulicGridConfig, f: number): HydraulicGridConfig {
  const nx = Math.floor(config.nx / f), ny = Math.floor(config.ny / f);
  const elevation = new Float64Array(nx * ny); const infiltrationRate = config.infiltrationRate ? new Float64Array(nx * ny) : undefined;
  for (let r = 0; r < ny; r++) for (let c = 0; c < nx; c++) { let e = 0, inf = 0; for (let dr = 0; dr < f; dr++) for (let dc = 0; dc < f; dc++) { const s = (r * f + dr) * config.nx + (c * f + dc); e += config.elevation[s] || 0; if (infiltrationRate && config.infiltrationRate) inf += config.infiltrationRate[s] || 0; } elevation[r * nx + c] = e / (f * f); if (infiltrationRate) infiltrationRate[r * nx + c] = inf / (f * f); }
  const remap = (i: number) => Math.floor(Math.floor(i / config.nx) / f) * nx + Math.floor((i % config.nx) / f);
  return { ...config, nx, ny, dx: config.dx * f, dy: (config.dy ?? config.dx) * f, elevation, infiltrationRate, drainageInlets: (config.drainageInlets || []).map(i => ({ ...i, index: remap(i.index) })), openBoundaryIndices: [...new Set((config.openBoundaryIndices || []).map(remap))] };
}
function upsample(depth: Float64Array, nx: number, ny: number, f: number): Float64Array { const cnx = Math.floor(nx / f); const out = new Float64Array(nx * ny); for (let r = 0; r < ny; r++) for (let c = 0; c < nx; c++) out[r * nx + c] = depth[Math.floor(r / f) * cnx + Math.floor(c / f)] || 0; return out; }
function rateAt(p: RainfallScheduleInput, t: number, scale: number): number { if (t >= p.durationSeconds) return 0; if (p.hyetographHours?.length) return (p.hyetographHours[Math.min(p.hyetographHours.length - 1, Math.floor(t / 3600))].rateMmPerHour) * scale; return (p.rainfallIntensityMmPerHour ?? p.totalRainfallMm / Math.max(p.durationHours, 1e-6)) * scale; }

/**
 * Computes optimal sandbox placements dynamically based on the active grid's elevation,
 * water depth, hospitals, roads, and blocked inlets.
 * 
 * @param dataset The catchment dataset (Boston or custom)
 * @param waterDepth Current water depth array
 * @param activeDisruptions Active disruption configurations
 * @returns Array of up to 3 optimal placement suggestions
 */
export function computeOptimalSandboxPlacements(
  dataset: BostonCatchmentDataset | CustomCatchmentPreset,
  waterDepth: Float64Array,
  activeDisruptions: typeof AUTHORITATIVE_DISRUPTIONS
): CustomAction[] {
  const isCustom = 'nx' in dataset && 'ny' in dataset && !('metadata' in dataset);
  const nx = isCustom ? dataset.nx : dataset.metadata.grid.nx;
  const ny = isCustom ? dataset.ny : dataset.metadata.grid.ny;
  
  // Get elevation data
  const elevation = isCustom 
    ? Float64Array.from(dataset.elevationMatrix.flat())
    : Float64Array.from(dataset.elevationMatrix.flat());
  
  // Find highest-blockage active drainage inlet (for Culvert Jet-Truck)
  let maxBlockage = -1;
  let blockageRow = -1;
  let blockageCol = -1;
  
  if (!isCustom) {
    // For Boston dataset - handle both real dataset property and test mock property
    const criticalInlets = (dataset as any).modelledDrainageInlets || (dataset as any).criticalInlets || [];
    for (const disruption of activeDisruptions) {
      const inlet = criticalInlets.find((i: any) => 
        i.gridCell[0] === disruption.gridCell[0] && 
        i.gridCell[1] === disruption.gridCell[1]
      );
      if (inlet && disruption.blockageRatio > maxBlockage) {
        maxBlockage = disruption.blockageRatio;
        blockageRow = disruption.gridCell[0];
        blockageCol = disruption.gridCell[1];
      }
    }
  }
  
  // If no specific blockage found, find the inlet with highest water depth
  if (blockageRow === -1 && blockageCol === -1) {
    if (!isCustom) {
      const criticalInlets = (dataset as any).modelledDrainageInlets || (dataset as any).criticalInlets || [];
      let maxInletDepth = -1;
      for (const inlet of criticalInlets) {
        const [r, c] = inlet.gridCell;
        const idx = r * nx + c;
        const depth = waterDepth[idx] || 0;
        if (depth > maxInletDepth) {
          maxInletDepth = depth;
          blockageRow = r;
          blockageCol = c;
        }
      }
    }
  }
  
  // Find highest-depth ponding cell (for Mobile Pump)
  let maxDepth = -1;
  let pumpRow = -1;
  let pumpCol = -1;
  
  for (let r = 0; r < ny; r++) {
    for (let c = 0; c < nx; c++) {
      const idx = r * nx + c;
      const depth = waterDepth[idx] || 0;
      // Prefer low-lying basin cells not already occupied
      const elev = elevation[idx] || 0;
      if (depth > maxDepth && elev < 100) { // Assuming elevations < 100m are reasonable
        maxDepth = depth;
        pumpRow = r;
        pumpCol = c;
      }
    }
  }
  
  // Find highest-depth flooded road cell closest to a critical hospital (for Flood Barrier)
  let barrierRow = -1;
  let barrierCol = -1;
  let minHospitalDistance = Infinity;
  
  if (!isCustom) {
    const criticalRoads = (dataset as BostonCatchmentDataset).criticalRoads;
    const criticalFacilities = (dataset as BostonCatchmentDataset).criticalFacilities;
    
    for (const road of criticalRoads) {
      for (const [r, c] of road.gridCells) {
        const idx = r * nx + c;
        const depth = waterDepth[idx] || 0;
        
        if (depth > 0.1) { // Only consider significantly flooded roads
          // Find closest hospital
          for (const facility of criticalFacilities) {
            const [fr, fc] = facility.gridCell;
            const distance = Math.sqrt(Math.pow(r - fr, 2) + Math.pow(c - fc, 2));
            
            if (distance < minHospitalDistance) {
              minHospitalDistance = distance;
              barrierRow = r;
              barrierCol = c;
            }
          }
        }
      }
    }
  }
  
  // Create the placement suggestions
  const placements: CustomAction[] = [];
  
  // Add Culvert Jet-Truck placement if we found a suitable location
  if (blockageRow !== -1 && blockageCol !== -1) {
    placements.push({
      id: `auto-blockage-${blockageRow}-${blockageCol}`,
      row: blockageRow,
      col: blockageCol,
      type: 'BLOCKAGE',
      strength: CUSTOM_ACTION_LIMITS.BLOCKAGE.max // Use max strength for effectiveness
    });
  }
  
  // Add Mobile Pump placement if we found a suitable location
  if (pumpRow !== -1 && pumpCol !== -1) {
    placements.push({
      id: `auto-pump-${pumpRow}-${pumpCol}`,
      row: pumpRow,
      col: pumpCol,
      type: 'PUMP',
      strength: CUSTOM_ACTION_LIMITS.PUMP.max // Use max strength for effectiveness
    });
  }
  
  // Add Flood Barrier placement if we found a suitable location
  if (barrierRow !== -1 && barrierCol !== -1) {
    placements.push({
      id: `auto-barrier-${barrierRow}-${barrierCol}`,
      row: barrierRow,
      col: barrierCol,
      type: 'BARRIER',
      strength: CUSTOM_ACTION_LIMITS.BARRIER.max // Use max strength for effectiveness
    });
  }
  
  return placements;
}

export async function executeCustomSandboxAsync(dataset: BostonCatchmentDataset | CustomCatchmentPreset, profile: RainfallScheduleInput, activeDisruptionIds: string[], actions: CustomAction[], rainfallScale = 1): Promise<CustomSandboxResult> {
  const isCustom = 'nx' in dataset && 'ny' in dataset && !('metadata' in dataset);
  const nx = isCustom ? dataset.nx : dataset.metadata.grid.nx;
  const ny = isCustom ? dataset.ny : dataset.metadata.grid.ny;
  const valid = actions.map(a => validateCustomAction(a, nx, ny));
  const scale = Math.min(1.5, Math.max(0.5, Number(rainfallScale) || 1));
  const base: HydraulicGridConfig = isCustom
    ? {
        nx,
        ny,
        dx: dataset.dx,
        dy: dataset.dy,
        elevation: Float64Array.from(dataset.elevationMatrix.flat()),
        manningN: 0.025,
        drainageInlets: []
      }
    : createHydraulicConfigFromCatchment(dataset, { manningN: 0.025, defaultInfiltrationMmPerHour: 2.0, openBoundaries: 'muddy_river_outlet' });
  const disruptions = activeDisruptionIds.map(id => AUTHORITATIVE_DISRUPTIONS.find(d => d.id === id)).filter(Boolean) as typeof AUTHORITATIVE_DISRUPTIONS;
  if (base.drainageInlets && disruptions.length) base.drainageInlets = base.drainageInlets.map(inlet => { const m = disruptions.find(d => d!.gridCell[0] * nx + d!.gridCell[1] === inlet.index || d!.targetInletId === inlet.inletId); return m ? { ...inlet, blockageRatio: m.blockageRatio } : { ...inlet }; });
  const f = nx >= 64 && ny >= 64 && nx % 2 === 0 && ny % 2 === 0 ? 2 : 1;
  const run = async (cfg: HydraulicGridConfig) => {
    const solveCfg = f > 1 ? coarsen(cfg, f) : cfg; let s: SimulationState = createHydraulicState(solveCfg);
    const steps = Math.max(1, Math.floor(profile.durationSeconds / 60));
    for (let i = 0; i < steps; i++) { s = stepHydraulics(s, { dtMacroSeconds: 60, rainfallRateMmPerHour: rateAt(profile, i * 60, scale), maxSubStepSeconds: 5 }); if (i % 20 === 19) await new Promise(r => setTimeout(r, 0)); }
    const depth = f > 1 ? upsample(s.waterDepth, nx, ny, f) : s.waterDepth; let peak = 0; for (let i = 0; i < depth.length; i++) if (depth[i] > peak) peak = depth[i];
    return { currentStorageM3: Math.round(s.accounting.currentStorageM3), maxWaterDepthM: Math.round(peak * 1000) / 1000, waterDepth: depth };
  };
  const baseline = await run(base); const custom = await run(applyCustomActions(base, valid));
  let adverse = 0, beneficial = 0, peakRise = 0;
  for (let i = 0; i < baseline.waterDepth.length; i++) { const d = custom.waterDepth[i] - baseline.waterDepth[i]; if (d >= 0.01) { adverse++; if (d > peakRise) peakRise = d; } else if (d <= -0.01) beneficial++; }
  const avoided = baseline.currentStorageM3 - custom.currentStorageM3;
  return { actions: valid, rainfallScale: scale, profileId: profile.id, baseline, custom, delta: { avoidedVolumeM3: avoided, peakDepthDeltaM: Math.round((custom.maxWaterDepthM - baseline.maxWaterDepthM) * 1000) / 1000, adverseCellCount: adverse, beneficialCellCount: beneficial, peakAdverseRiseM: Math.round(peakRise * 1000) / 1000 }, summary: valid.length ? `${valid.length} custom sandbox action(s) at rainfall ×${scale}: ${avoided >= 0 ? `${avoided.toLocaleString()} m³ avoided` : `${Math.abs(avoided).toLocaleString()} m³ additional storage (adverse)`}, ${adverse} adverse cell(s) ≥1 cm. Screening representation only.` : 'No custom actions placed.' };
}
