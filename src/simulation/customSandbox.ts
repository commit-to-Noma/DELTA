/**
 * Click-anywhere sandbox: judge-placed custom actions on the real 2D solver.
 * Pump = point sink inlet, Barrier = raised cells, Blockage = raised impermeable
 * block (elevation up, infiltration off). All are screening representations,
 * labelled as such in the UI — never presented as surveyed engineering.
 */
import {
  BostonCatchmentDataset,
  CriticalFacility,
  ModelledDrainageInlet,
  RoadSegment,
  createHydraulicConfigFromCatchment
} from '../data/catchmentLoader';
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
  assets: {
    facilities: Array<{ id: string; name: string; gridCell: [number, number]; accessArteries: string[] }>;
    roads: Array<{ id: string; name: string; gridCells: [number, number][] }>;
    drainageInlets: Array<{
      id: string;
      name: string;
      gridCell: [number, number];
      capacityM3PerSec: number;
      blockageRatio: number;
    }>;
  };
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

function parseAssetCell(value: unknown, nx: number, ny: number, label: string): [number, number] {
  if (
    !Array.isArray(value) ||
    value.length !== 2 ||
    !Number.isInteger(value[0]) ||
    !Number.isInteger(value[1]) ||
    Number(value[0]) < 0 ||
    Number(value[0]) >= ny ||
    Number(value[1]) < 0 ||
    Number(value[1]) >= nx
  ) {
    return invalidPreset(`${label} must be a [row, col] cell inside the grid.`);
  }
  return [Number(value[0]), Number(value[1])];
}

function parseAssets(value: unknown, nx: number, ny: number): CustomCatchmentPreset['assets'] {
  if (value === undefined || value === null) {
    return { facilities: [], roads: [], drainageInlets: [] };
  }
  if (!isObject(value)) return invalidPreset('assets must be an object containing facilities, roads, and drainageInlets arrays.');

  const parseList = (key: string): JsonObject[] => {
    const list = value[key];
    if (list === undefined) return [];
    if (!Array.isArray(list) || !list.every(isObject)) {
      return invalidPreset(`assets.${key} must be an array of objects.`);
    }
    return list;
  };
  const requiredText = (item: JsonObject, key: string, label: string): string => {
    const text = item[key];
    if (typeof text !== 'string' || !text.trim() || text.length > 160) {
      return invalidPreset(`${label}.${key} must be a non-empty string (max 160 characters).`);
    }
    return text.trim();
  };
  const uniqueIds = new Set<string>();
  const addId = (item: JsonObject, label: string): string => {
    const id = requiredText(item, 'id', label);
    if (uniqueIds.has(id)) return invalidPreset(`asset id '${id}' must be unique.`);
    uniqueIds.add(id);
    return id;
  };

  const facilities = parseList('facilities').map((item, index) => {
    const label = `assets.facilities[${index}]`;
    const id = addId(item, label);
    const accessArteries = item.accessArteries === undefined ? [] : item.accessArteries;
    if (!Array.isArray(accessArteries) || !accessArteries.every((name) => typeof name === 'string')) {
      return invalidPreset(`${label}.accessArteries must be an array of strings.`);
    }
    return {
      id,
      name: requiredText(item, 'name', label),
      gridCell: parseAssetCell(item.gridCell, nx, ny, `${label}.gridCell`),
      accessArteries: [...accessArteries] as string[]
    };
  });
  const roads = parseList('roads').map((item, index) => {
    const label = `assets.roads[${index}]`;
    const cells = item.gridCells;
    if (!Array.isArray(cells) || cells.length === 0) {
      return invalidPreset(`${label}.gridCells must contain at least one [row, col] cell.`);
    }
    return {
      id: addId(item, label),
      name: requiredText(item, 'name', label),
      gridCells: cells.map((cell, cellIndex) =>
        parseAssetCell(cell, nx, ny, `${label}.gridCells[${cellIndex}]`)
      )
    };
  });
  const drainageInlets = parseList('drainageInlets').map((item, index) => {
    const label = `assets.drainageInlets[${index}]`;
    const capacity = item.capacityM3PerSec === undefined ? 0.1 : item.capacityM3PerSec;
    const blockage = item.blockageRatio === undefined ? 0 : item.blockageRatio;
    if (typeof capacity !== 'number' || !Number.isFinite(capacity) || capacity <= 0) {
      return invalidPreset(`${label}.capacityM3PerSec must be a positive finite number.`);
    }
    if (typeof blockage !== 'number' || !Number.isFinite(blockage) || blockage < 0 || blockage > 1) {
      return invalidPreset(`${label}.blockageRatio must be between 0 and 1.`);
    }
    return {
      id: addId(item, label),
      name: requiredText(item, 'name', label),
      gridCell: parseAssetCell(item.gridCell, nx, ny, `${label}.gridCell`),
      capacityM3PerSec: capacity,
      blockageRatio: blockage
    };
  });
  return { facilities, roads, drainageInlets };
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
  const assets = parseAssets(properties.assets, Number(nx), Number(ny));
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
    elevationMatrix,
    assets
  };
}

export function parseCustomCatchmentJson(json: string): CustomCatchmentPreset {
  let input: unknown;
  try {
    input = JSON.parse(json);
  } catch {
    return invalidPreset('file is not valid JSON.');
  }
  return parseCustomCatchmentPreset(input);
}

export function buildCustomCatchmentDataset(preset: CustomCatchmentPreset): BostonCatchmentDataset {
  const { nx, ny, dx, dy } = preset;
  const elevations = preset.elevationMatrix.flat();
  const gridCell = (cell: [number, number]) => cell[0] * nx + cell[1];
  const facilities: CriticalFacility[] = preset.assets.facilities.map((facility) => ({
    facilityId: facility.id,
    name: facility.name,
    osmId: 0,
    osmType: 'node',
    category: 'Imported critical facility',
    operator: '',
    emergency: true,
    location: { lat: 0, lon: 0, projectedX: 0, projectedY: 0 },
    gridCell: facility.gridCell,
    accessArteries: facility.accessArteries,
    isMeasuredLocation: false
  }));
  const roads: RoadSegment[] = preset.assets.roads.map((road) => {
    const roadElevations = road.gridCells.map(([row, col]) => preset.elevationMatrix[row][col]);
    return {
      roadId: road.id,
      osmId: 0,
      name: road.name,
      highwayType: 'imported',
      coordinates: [],
      projectedCoordinates: [],
      gridCells: road.gridCells,
      elevationProfileM: roadElevations,
      averageElevationM: roadElevations.reduce((sum, elevation) => sum + elevation, 0) / roadElevations.length,
      criticalForHospitalAccess: false,
      isSourcedFeature: false
    };
  });
  const drainageInlets: ModelledDrainageInlet[] = preset.assets.drainageInlets.map((inlet) => ({
    inletId: inlet.id,
    name: inlet.name,
    location: { lat: 0, lon: 0, projectedX: 0, projectedY: 0 },
    gridCell: inlet.gridCell,
    gridIndex: gridCell(inlet.gridCell),
    designCapacityM3PerSec: inlet.capacityM3PerSec,
    defaultBlockageRatio: inlet.blockageRatio,
    isModelledAssumption: true,
    modellingRationale: 'Imported planning asset; location and capacity require field verification.'
  }));

  return {
    datasetVersion: '1.0.0',
    catchmentId: preset.id,
    catchmentName: preset.name,
    description: 'Imported screening catchment; terrain and assets require local validation.',
    creationDate: new Date().toISOString(),
    license: {
      topography: 'User supplied',
      infrastructure: 'User supplied',
      syntheticAssumptions: 'Screening only'
    },
    attribution: {
      topography: 'User supplied',
      infrastructure: 'User supplied',
      meteorology: 'Authoritative DELTA storm profiles'
    },
    metadata: {
      grid: {
        nx,
        ny,
        dx,
        dy,
        cellAreaM2: dx * dy,
        totalAreaKm2: (nx * dx * ny * dy) / 1_000_000,
        orientation: 'Row-major (NORTH->SOUTH, WEST->EAST)'
      },
      spatialReference: {
        authoritativeProjectedCRS: preset.crs,
        alternativeProjectedCRS: '',
        geographicCRS: 'EPSG:4326',
        verticalDatum: 'User supplied',
        projectionType: 'User supplied projected coordinate system',
        projectedBounds: {
          xmin: 0,
          xmax: nx * dx,
          ymin: 0,
          ymax: ny * dy,
          widthM: nx * dx,
          heightM: ny * dy
        }
      },
      derivedGeographicCorners: {
        northWest: { lat: 0, lon: 0 },
        northEast: { lat: 0, lon: 0 },
        southWest: { lat: 0, lon: 0 },
        southEast: { lat: 0, lon: 0 }
      },
      geographicBoundingEnvelope: { south: 0, north: 0, west: 0, east: 0 },
      elevationStatistics: {
        minElevationM: Math.min(...elevations),
        maxElevationM: Math.max(...elevations),
        meanElevationM: elevations.reduce((sum, elevation) => sum + elevation, 0) / elevations.length,
        sourceResolutionM: Math.min(dx, dy),
        resamplingMethod: 'Not resampled'
      }
    },
    elevationMatrix: preset.elevationMatrix,
    criticalFacilities: facilities,
    criticalRoads: roads,
    modelledDrainageInlets: drainageInlets,
    rainfallProfiles: {
      source: 'Authoritative DELTA storm profiles',
      isEvidenceBasedHydrograph: false,
      stormEvents: []
    }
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
 * Computes optimal protective sandbox placements based on current water depths
 * and threatened hospital road corridors. Never suggests a BLOCKAGE as a mitigation.
 * 
 * @param dataset The catchment dataset (Boston or custom)
 * @param waterDepth Current water depth array
 * @param activeDisruptions Active disruption configurations
 * @returns Array of optimal protective placement suggestions (PUMP and/or BARRIER)
 */
export function computeOptimalSandboxPlacements(
  dataset: BostonCatchmentDataset | CustomCatchmentPreset,
  waterDepth: Float64Array,
  activeDisruptions: typeof AUTHORITATIVE_DISRUPTIONS
): CustomAction[] {
  void activeDisruptions;
  const isCustom = 'nx' in dataset && 'ny' in dataset && !('metadata' in dataset);
  const nx = isCustom ? dataset.nx : dataset.metadata.grid.nx;
  const ny = isCustom ? dataset.ny : dataset.metadata.grid.ny;
  
  const elevation = Float64Array.from(dataset.elevationMatrix.flat());
  
  // Find highest-depth ponding cell (> 2 cm) for Mobile Pump
  let maxDepth = 0.02;
  let pumpRow = -1;
  let pumpCol = -1;
  
  for (let r = 0; r < ny; r++) {
    for (let c = 0; c < nx; c++) {
      const idx = r * nx + c;
      const depth = waterDepth[idx] || 0;
      const elev = elevation[idx] || 0;
      if (depth > maxDepth && elev < 100) {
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
  let bestRoadDepth = -1;
  
  if (!isCustom) {
    const criticalRoads = (dataset as BostonCatchmentDataset).criticalRoads;
    const criticalFacilities = (dataset as BostonCatchmentDataset).criticalFacilities;
    
    for (const road of criticalRoads) {
      for (const [r, c] of road.gridCells) {
        const idx = r * nx + c;
        const depth = waterDepth[idx] || 0;
        
        if (depth > 0.1) {
          for (const facility of criticalFacilities) {
            const [fr, fc] = facility.gridCell;
            const distance = Math.sqrt(Math.pow(r - fr, 2) + Math.pow(c - fc, 2));
            
            if (distance < minHospitalDistance || (distance === minHospitalDistance && depth > bestRoadDepth)) {
              minHospitalDistance = distance;
              bestRoadDepth = depth;
              barrierRow = r;
              barrierCol = c;
            }
          }
        }
      }
    }
  }
  
  // Create only protective placement suggestions (never BLOCKAGE)
  const placements: CustomAction[] = [];
  
  if (pumpRow !== -1 && pumpCol !== -1) {
    placements.push({
      id: `auto-pump-${pumpRow}-${pumpCol}`,
      row: pumpRow,
      col: pumpCol,
      type: 'PUMP',
      strength: CUSTOM_ACTION_LIMITS.PUMP.max
    });
  }
  
  if (barrierRow !== -1 && barrierCol !== -1) {
    placements.push({
      id: `auto-barrier-${barrierRow}-${barrierCol}`,
      row: barrierRow,
      col: barrierCol,
      type: 'BARRIER',
      strength: CUSTOM_ACTION_LIMITS.BARRIER.max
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
  return { actions: valid, rainfallScale: scale, profileId: profile.id, baseline, custom, delta: { avoidedVolumeM3: avoided, peakDepthDeltaM: Math.round((custom.maxWaterDepthM - baseline.maxWaterDepthM) * 1000) / 1000, adverseCellCount: adverse, beneficialCellCount: beneficial, peakAdverseRiseM: Math.round(peakRise * 1000) / 1000 }, summary: valid.length ? `${valid.length} custom sandbox action(s) at rainfall ×${scale}: ${avoided >= 0 ? `${avoided.toLocaleString()} m³ avoided` : `${Math.abs(avoided).toLocaleString()} m³ additional storage (adverse)`}, ${adverse} placement side-effect cell(s) ≥1 cm. 2D physics estimate (verify site access before field rollout).` : 'No custom actions placed.' };
}
