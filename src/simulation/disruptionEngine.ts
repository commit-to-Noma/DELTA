/**
 * DELTA Disruption & In-Flight Replanning Engine (Phase 2)
 *
 * Simulates dynamic physical disruptions against the Boston Longwood & Muddy River
 * catchment model using the 2D diffusive-wave hydraulic solver:
 * 1. Mid-storm culvert debris blockage (e.g. 80% loss at CULVERT-01-BROOKLINE).
 * 2. Real-time solver recalculation comparing baseline vs. disrupted conditions.
 * 3. Physical road network & hospital corridor passability re-evaluation.
 * 4. Deterministic, physics-derived causal engineering explanations.
 */

import {
  BostonCatchmentDataset,
  createHydraulicConfigFromCatchment
} from '../data/catchmentLoader';
import {
  createHydraulicState,
  stepHydraulics,
  SimulationState,
  HydraulicGridConfig
} from './hydraulicSolver';
import { countImpassableCorridors } from './impassableCorridors';

export interface DisruptionScenario {
  id: string;
  name: string;
  type: 'CULVERT_BLOCKAGE' | 'ROAD_CLOSURE' | 'PUMP_TRIP';
  targetInletId: string;
  targetName: string;
  gridCell: [number, number];
  blockageRatio: number; // 0.0 (open) to 1.0 (fully blocked)
  description: string;
  plainConsequence?: string;
  nominalCapacityM3PerSec: number;
  effectiveCapacityM3PerSec: number;
}

export interface HospitalAccessRouteDetail {
  roadName: string;
  maxDepthM: number;
  status: 'PASSABLE' | 'CAUTION' | 'IMPASSABLE';
}

export interface HospitalImpact {
  name: string;
  gridCell: [number, number];
  waterDepthM: number;
  status: 'ACCESSIBLE' | 'CAUTION_PERIMETER_PONDING' | 'ISOLATED_INUNDATION';
  campusGroundElevationM?: number;
  buildingStandingWaterDepthM?: number;
  perimeterMaxDepthM?: number;
  accessRoutesStatus?: HospitalAccessRouteDetail[];
  overallRoutePassability?: 'PASSABLE' | 'CAUTION' | 'IMPASSABLE';
  accessStatusDescription?: string;
}

export interface RoadPassabilityImpact {
  roadId: string;
  name: string;
  maxDepthM: number;
  status: 'DRY_PASSABLE' | 'CAUTION_MINOR_PONDING' | 'CRITICAL_IMPASSABLE';
  newlyImpassable: boolean;
  averageDepthM?: number;
  passableCellCount?: number;
  cautionCellCount?: number;
  impassableCellCount?: number;
  totalCellCount?: number;
}

export interface DisruptionRecalculationResult {
  disruption: DisruptionScenario;
  simulatedTimeSeconds: number;
  baseline: {
    cumulativeDrainageM3: number;
    currentStorageM3: number;
    maxWaterDepthM: number;
    chokePointDepthM: number;
    impassableRoadCount: number;
    atRiskHospitalCount: number;
    hospitals: HospitalImpact[];
  };
  disrupted: {
    cumulativeDrainageM3: number;
    currentStorageM3: number;
    maxWaterDepthM: number;
    chokePointDepthM: number;
    impassableRoadCount: number;
    atRiskHospitalCount: number;
    hospitals: HospitalImpact[];
  };
  delta: {
    retainedWaterVolumeDeltaM3: number; // +extra water trapped on surface
    chokePointWaterDepthDeltaM: number; // +depth rise at the culvert
    maxWaterDepthDeltaM: number;
    newlyImpassableRoads: RoadPassabilityImpact[];
    newlyAtRiskHospitals: string[];
  };
  causalExplanation: string;
  replanRecommendation: {
    tacticalShift: string;
    prioritizedIntervention: string;
    engineeringRationale: string;
  };
  disruptedDepthArray: Float64Array;
  baselineDepthArray: Float64Array;
}

/**
 * Authoritative catalogue of physical disruptions grounded in the Longwood catchment.
 */
export const AUTHORITATIVE_DISRUPTIONS: DisruptionScenario[] = [
  {
    id: 'disruption-brookline-culvert',
    name: 'Brookline Avenue Culvert (Muddy River) Debris Blockage',
    type: 'CULVERT_BLOCKAGE',
    targetInletId: 'CULVERT-01-BROOKLINE',
    targetName: 'Brookline Avenue Muddy River Culvert Inflow',
    gridCell: [17, 26],
    blockageRatio: 1.0, // 100% complete debris choke
    nominalCapacityM3PerSec: 12.5,
    effectiveCapacityM3PerSec: 0.0,
    description: 'Upstream urban debris and fallen limbs choke the Brookline Avenue conduit grating, cutting off 100% of gravitational culvert conveyance.',
    plainConsequence: 'Blocks drainage toward Brigham & Women’s and BIDMC: water on Brookline Ave rises first.'
  },
  {
    id: 'disruption-fenway-choke',
    name: 'Fenway Emerald Necklace Choke Point Constriction',
    type: 'CULVERT_BLOCKAGE',
    targetInletId: 'CULVERT-02-FENWAY-CHOKE',
    targetName: 'Fenway Emerald Necklace Choke Point',
    gridCell: [8, 42],
    blockageRatio: 0.75, // 75% constriction
    nominalCapacityM3PerSec: 8.0,
    effectiveCapacityM3PerSec: 2.0,
    description: 'Backwater constriction along the Fenway channel neck restricts discharge conveyance into the lower Charles basin to 2.0 m³/s.',
    plainConsequence: 'Slows the Muddy River outflow: the Fenway and Park Drive area ponds earlier.'
  },
  {
    id: 'disruption-sump-loss',
    name: 'Longwood Low Basin Sump Inflow Loss',
    type: 'PUMP_TRIP',
    targetInletId: 'DRAIN-03-LONGWOOD-WEST',
    targetName: 'Assumed Overland Sump Inflow (Longwood Low Basin)',
    gridCell: [41, 22],
    blockageRatio: 1.0, // 100% loss
    nominalCapacityM3PerSec: 4.5,
    effectiveCapacityM3PerSec: 0.0,
    description: 'Total loss of gravity catch basin conveyance in the southern Longwood depression, trapping 100% of local surface runoff.',
    plainConsequence: 'Traps runoff in the low Longwood basin: southern hospital access roads pond first.'
  }
];

/**
 * Evaluates passability of hospital access nodes based on depth grid.
 * Clearly separates structural building flooding from access road compromise.
 */
export function evaluateHospitalAccess(
  dataset: BostonCatchmentDataset,
  waterDepth: Float64Array,
  excludedCells?: ReadonlySet<number>
): HospitalImpact[] {
  const { nx, ny } = dataset.metadata.grid;

  return dataset.criticalFacilities.map((fac) => {
    const [r, c] = fac.gridCell;
    const depthM = waterDepth[r * nx + c] || 0;
    const campusElev = dataset.elevationMatrix[r]?.[c] ?? 0;

    // Check perimeter 8-neighborhood (excluding placement-occupied cells when supplied)
    let perimeterMax = 0;
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        const nr = r + dr;
        const nc = c + dc;
        if (nr >= 0 && nr < ny && nc >= 0 && nc < nx) {
          const idx = nr * nx + nc;
          if (excludedCells?.has(idx)) continue;
          const pd = waterDepth[idx] || 0;
          if (pd > perimeterMax) perimeterMax = pd;
        }
      }
    }

    // Check named access arteries (excluding placement-occupied cells when supplied)
    const accessRoutesStatus: HospitalAccessRouteDetail[] = fac.accessArteries.map((arteryName) => {
      let arteryMaxDepth = 0;
      for (const road of dataset.criticalRoads) {
        if (road.name.toLowerCase().includes(arteryName.toLowerCase()) || arteryName.toLowerCase().includes(road.name.toLowerCase())) {
          for (const [rr, cc] of road.gridCells) {
            const idx = rr * nx + cc;
            if (excludedCells?.has(idx)) continue;
            const rd = waterDepth[idx] || 0;
            if (rd > arteryMaxDepth) arteryMaxDepth = rd;
          }
        }
      }
      let routeStatus: HospitalAccessRouteDetail['status'] = 'PASSABLE';
      if (arteryMaxDepth >= 0.30) {
        routeStatus = 'IMPASSABLE';
      } else if (arteryMaxDepth >= 0.15) {
        routeStatus = 'CAUTION';
      }
      return {
        roadName: arteryName,
        maxDepthM: Math.round(arteryMaxDepth * 1000) / 1000,
        status: routeStatus,
      };
    });

    const hasImpassableRoute = accessRoutesStatus.some((r) => r.status === 'IMPASSABLE');
    const hasCautionRoute = accessRoutesStatus.some((r) => r.status === 'CAUTION');

    let overallRoutePassability: HospitalImpact['overallRoutePassability'] = 'PASSABLE';
    if (hasImpassableRoute) {
      overallRoutePassability = 'IMPASSABLE';
    } else if (hasCautionRoute) {
      overallRoutePassability = 'CAUTION';
    }

    // Determine status (preserving existing test expectations where depthM >= 0.30 triggers ISOLATED_INUNDATION)
    let status: HospitalImpact['status'] = 'ACCESSIBLE';
    if (depthM >= 0.30 || hasImpassableRoute) {
      status = 'ISOLATED_INUNDATION';
    } else if (depthM >= 0.10 || hasCautionRoute || perimeterMax >= 0.15) {
      status = 'CAUTION_PERIMETER_PONDING';
    }

    // Descriptive engineering note
    let accessStatusDescription = 'Campus ground structurally dry (elev ' + campusElev.toFixed(1) + 'm). All screened ingress corridors below 15cm depth threshold (operational vehicular access unverified).';
    if (depthM >= 0.30) {
      accessStatusDescription = `Severe direct flooding at facility coordinate (${(depthM * 100).toFixed(1)} cm). High screening risk.`;
    } else if (hasImpassableRoute) {
      const blockedRoads = accessRoutesStatus.filter((r) => r.status === 'IMPASSABLE').map((r) => r.roadName).join(', ');
      accessStatusDescription = `Campus ground structurally dry (${(depthM * 100).toFixed(1)} cm water, elev ${campusElev.toFixed(1)}m). Screened access corridor exceeds 30cm depth threshold: ${blockedRoads}. Rerouting indicated (real-world transit unverified).`;
    } else if (hasCautionRoute) {
      accessStatusDescription = `Campus ground structurally dry; minor ponding on screened ingress corridors (15-30 cm). Operational screening caution.`;
    }

    return {
      name: fac.name,
      gridCell: fac.gridCell,
      waterDepthM: Math.round(depthM * 1000) / 1000,
      status,
      campusGroundElevationM: Math.round(campusElev * 100) / 100,
      buildingStandingWaterDepthM: Math.round(depthM * 1000) / 1000,
      perimeterMaxDepthM: Math.round(perimeterMax * 1000) / 1000,
      accessRoutesStatus,
      overallRoutePassability,
      accessStatusDescription,
    };
  });
}

/**
 * Evaluates road passability across critical emergency corridors with cell-by-cell breakdown.
 */
export function evaluateRoadPassability(
  dataset: BostonCatchmentDataset,
  waterDepth: Float64Array,
  baselineImpassableSet?: Set<string>,
  excludedCells?: ReadonlySet<number>
): RoadPassabilityImpact[] {
  const { nx } = dataset.metadata.grid;
  const impacts: RoadPassabilityImpact[] = [];

  for (const road of dataset.criticalRoads) {
    let maxDepth = 0;
    let sumDepth = 0;
    let passableCount = 0;
    let cautionCount = 0;
    let impassableCount = 0;
    let totalCells = 0;

    for (const [r, c] of road.gridCells) {
      const idx = r * nx + c;
      if (excludedCells?.has(idx)) continue;
      totalCells++;
      const d = waterDepth[idx] || 0;
      if (d > maxDepth) maxDepth = d;
      sumDepth += d;

      if (d >= 0.30) impassableCount++;
      else if (d >= 0.15) cautionCount++;
      else passableCount++;
    }

    const avgDepth = totalCells > 0 ? sumDepth / totalCells : 0;

    let status: RoadPassabilityImpact['status'] = 'DRY_PASSABLE';
    if (maxDepth >= 0.30) {
      status = 'CRITICAL_IMPASSABLE';
    } else if (maxDepth >= 0.10) {
      status = 'CAUTION_MINOR_PONDING';
    }

    const isNewlyImpassable = status === 'CRITICAL_IMPASSABLE' && (!baselineImpassableSet || !baselineImpassableSet.has(road.roadId));

    impacts.push({
      roadId: road.roadId,
      name: road.name,
      maxDepthM: Math.round(maxDepth * 1000) / 1000,
      status,
      newlyImpassable: isNewlyImpassable,
      averageDepthM: Math.round(avgDepth * 1000) / 1000,
      passableCellCount: passableCount,
      cautionCellCount: cautionCount,
      impassableCellCount: impassableCount,
      totalCellCount: totalCells,
    });
  }

  return impacts;
}

/**
 * Runs the 2D hydraulic solver to compare a nominal baseline storm vs. a disrupted scenario.
 * Executes genuine hydrodynamic recalculation with adaptive sub-stepping.
 */
export function executeDisruptionRecalculation(
  dataset: BostonCatchmentDataset,
  disruptionId: string = 'disruption-brookline-culvert',
  simulatedSeconds: number = 3600, // 1 hour storm progression
  rainfallRateMmPerHour: number = 35.0 // peak intensity
): DisruptionRecalculationResult {
  const disruption = AUTHORITATIVE_DISRUPTIONS.find((d) => d.id === disruptionId) || AUTHORITATIVE_DISRUPTIONS[0];

  // 1. Build Baseline Configuration (Nominal drainage, 0% blockage)
  const baselineConfig: HydraulicGridConfig = createHydraulicConfigFromCatchment(dataset, {
    manningN: 0.025,
    defaultInfiltrationMmPerHour: 2.0,
    openBoundaries: 'muddy_river_outlet'
  });

  // 2. Build Disrupted Configuration (Injected blockage ratio)
  const disruptedConfig: HydraulicGridConfig = createHydraulicConfigFromCatchment(dataset, {
    manningN: 0.025,
    defaultInfiltrationMmPerHour: 2.0,
    openBoundaries: 'muddy_river_outlet'
  });

  // Apply disruption to the matching drainage inlet
  if (disruptedConfig.drainageInlets) {
    disruptedConfig.drainageInlets = disruptedConfig.drainageInlets.map((inlet) => {
      const [r, c] = disruption.gridCell;
      const targetIndex = r * dataset.metadata.grid.nx + c;
      if (inlet.index === targetIndex) {
        return {
          ...inlet,
          blockageRatio: disruption.blockageRatio
        };
      }
      return inlet;
    });
  }

  // 3. Step Baseline State
  let baselineState: SimulationState = createHydraulicState(baselineConfig);
  // Step in 20-second macro steps to advance physical wave propagation efficiently
  const dtMacro = 20.0;
  const numSteps = Math.max(1, Math.floor(simulatedSeconds / dtMacro));

  for (let s = 0; s < numSteps; s++) {
    baselineState = stepHydraulics(baselineState, {
      dtMacroSeconds: dtMacro,
      rainfallRateMmPerHour
    });
  }

  // 4. Step Disrupted State under identical rain conditions
  let disruptedState: SimulationState = createHydraulicState(disruptedConfig);
  for (let s = 0; s < numSteps; s++) {
    disruptedState = stepHydraulics(disruptedState, {
      dtMacroSeconds: dtMacro,
      rainfallRateMmPerHour
    });
  }

  const { nx } = dataset.metadata.grid;
  const [chokeR, chokeC] = disruption.gridCell;
  const chokeIdx = chokeR * nx + chokeC;

  const baselineChokeDepth = baselineState.waterDepth[chokeIdx] || 0;
  const disruptedChokeDepth = disruptedState.waterDepth[chokeIdx] || 0;

  // Max depths across grid
  let baselineMaxDepth = 0;
  let disruptedMaxDepth = 0;
  for (let i = 0; i < baselineState.waterDepth.length; i++) {
    if (baselineState.waterDepth[i] > baselineMaxDepth) baselineMaxDepth = baselineState.waterDepth[i];
    if (disruptedState.waterDepth[i] > disruptedMaxDepth) disruptedMaxDepth = disruptedState.waterDepth[i];
  }

  // Evaluate impacts
  const baselineHospitals = evaluateHospitalAccess(dataset, baselineState.waterDepth);
  const disruptedHospitals = evaluateHospitalAccess(dataset, disruptedState.waterDepth);

  const baselineRoadImpacts = evaluateRoadPassability(dataset, baselineState.waterDepth);
  const baselineImpassableIds = new Set(
    baselineRoadImpacts.filter((r) => r.status === 'CRITICAL_IMPASSABLE').map((r) => r.roadId)
  );

  const disruptedRoadImpacts = evaluateRoadPassability(dataset, disruptedState.waterDepth, baselineImpassableIds);
  const newlyImpassableRoads = disruptedRoadImpacts.filter((r) => r.newlyImpassable);

  const newlyAtRiskHospitals = disruptedHospitals
    .filter((h, idx) => h.status !== 'ACCESSIBLE' && baselineHospitals[idx].status === 'ACCESSIBLE')
    .map((h) => h.name);

  // Compute physical deltas
  const retainedDeltaM3 = Math.round(
    disruptedState.accounting.currentStorageM3 - baselineState.accounting.currentStorageM3
  );
  const chokeDepthDeltaM = Math.round((disruptedChokeDepth - baselineChokeDepth) * 1000) / 1000;
  const maxDepthDeltaM = Math.round((disruptedMaxDepth - baselineMaxDepth) * 1000) / 1000;

  // Generate deterministic, physics-based causal explanation (Zero hardcoded numbers)
  const lostConveyanceM3S = (disruption.nominalCapacityM3PerSec - disruption.effectiveCapacityM3PerSec).toFixed(1);
  const retainedDeltaFormatted = retainedDeltaM3.toLocaleString();
  const chokeDeltaCm = (chokeDepthDeltaM * 100).toFixed(1);

  const causalExplanation = 
    `A ${Math.round(disruption.blockageRatio * 100)}% capacity reduction occurred at ${disruption.targetName} ` +
    `([${disruption.gridCell[0]}, ${disruption.gridCell[1]}]), cutting conveyance by ${lostConveyanceM3S} m³/s ` +
    `(from ${disruption.nominalCapacityM3PerSec.toFixed(1)} to ${disruption.effectiveCapacityM3PerSec.toFixed(1)} m³/s). ` +
    `Over ${simulatedSeconds}s of rainfall, this obstruction trapped ${retainedDeltaFormatted} m³ of excess stormwater ` +
    `on the surface, driving a ${chokeDeltaCm} cm backwater depth rise at the culvert headwall. ` +
    (newlyImpassableRoads.length > 0 
      ? `The resulting overland flood wave severed ${newlyImpassableRoads.length} critical road corridor(s) (including ${newlyImpassableRoads[0].name}), ` +
        `compromising access to ${newlyAtRiskHospitals.length > 0 ? newlyAtRiskHospitals.join(', ') : "key medical facilities"}.`
      : `Water pooled across local low points without severing major arteries.`);

  const replanRecommendation = {
    tacticalShift: 'PIVOT_TO_CULVERT_CLEARANCE_AND_ACTIVE_PUMPING',
    prioritizedIntervention: 'Plan Beta (Clear Brookline Culvert & Deploy Mobile High-Capacity Pump #1)',
    engineeringRationale: 
      `Passive perimeter sandbagging (Plan Alpha) cannot mitigate the ${retainedDeltaFormatted} m³ surface backwater surge ` +
      `caused by culvert obstruction. Direct clearance of ${disruption.targetInletId} and high-capacity suction deployment ` +
      `is physically required to restore gravity conveyance and lower flood stages below the 0.30m impassability threshold.`
  };

  return {
    disruption,
    simulatedTimeSeconds: simulatedSeconds,
    baseline: {
      cumulativeDrainageM3: Math.round(baselineState.accounting.cumulativeDrainageM3),
      currentStorageM3: Math.round(baselineState.accounting.currentStorageM3),
      maxWaterDepthM: Math.round(baselineMaxDepth * 1000) / 1000,
      chokePointDepthM: Math.round(baselineChokeDepth * 1000) / 1000,
      impassableRoadCount: countImpassableCorridors(baselineRoadImpacts),
      atRiskHospitalCount: baselineHospitals.filter((h) => h.status !== 'ACCESSIBLE').length,
      hospitals: baselineHospitals
    },
    disrupted: {
      cumulativeDrainageM3: Math.round(disruptedState.accounting.cumulativeDrainageM3),
      currentStorageM3: Math.round(disruptedState.accounting.currentStorageM3),
      maxWaterDepthM: Math.round(disruptedMaxDepth * 1000) / 1000,
      chokePointDepthM: Math.round(disruptedChokeDepth * 1000) / 1000,
      impassableRoadCount: countImpassableCorridors(disruptedRoadImpacts),
      atRiskHospitalCount: disruptedHospitals.filter((h) => h.status !== 'ACCESSIBLE').length,
      hospitals: disruptedHospitals
    },
    delta: {
      retainedWaterVolumeDeltaM3: retainedDeltaM3,
      chokePointWaterDepthDeltaM: chokeDepthDeltaM,
      maxWaterDepthDeltaM: maxDepthDeltaM,
      newlyImpassableRoads,
      newlyAtRiskHospitals
    },
    causalExplanation,
    replanRecommendation,
    disruptedDepthArray: disruptedState.waterDepth,
    baselineDepthArray: baselineState.waterDepth
  };
}

export interface RainfallScheduleInput {
  id: string;
  name: string;
  durationSeconds: number;
  durationHours: number;
  totalRainfallMm: number;
  rainfallIntensityMmPerHour?: number;
  hyetographHours?: { hourIndex: number; startHour: number; endHour: number; depthMm: number; rateMmPerHour: number }[];
}

export interface AffectedInletDelta {
  disruptionId: string;
  inletId: string;
  targetName: string;
  gridCell: [number, number];
  blockageRatio: number;
  nominalCapacityM3PerSec: number;
  effectiveCapacityM3PerSec: number;
  nominalDepthM: number;
  disruptedDepthM: number;
  depthChangeM: number; // disrupted - nominal (+ = deeper under disruption)
  nominalDrainageM3: number;
  disruptedDrainageM3: number;
  drainageLossM3: number;
}

export interface SpatialDisruptionComparisonResult {
  profileId: string;
  profileName: string;
  activeDisruptionIds: string[];
  activeDisruptions: DisruptionScenario[];
  simulatedTimeSeconds: number;
  dtMacroSeconds: number;
  nominal: {
    cumulativeDrainageM3: number;
    currentStorageM3: number;
    maxWaterDepthM: number;
    impassableRoadCount: number;
    cautionRoadCount: number;
    atRiskHospitalCount: number;
    roads: RoadPassabilityImpact[];
    hospitals: HospitalImpact[];
    waterDepth: Float64Array;
    relativeConservationError: number;
  };
  disrupted: {
    cumulativeDrainageM3: number;
    currentStorageM3: number;
    maxWaterDepthM: number;
    impassableRoadCount: number;
    cautionRoadCount: number;
    atRiskHospitalCount: number;
    roads: RoadPassabilityImpact[];
    hospitals: HospitalImpact[];
    waterDepth: Float64Array;
    relativeConservationError: number;
  };
  delta: {
    retainedWaterVolumeDeltaM3: number; // disrupted - nominal storage (+ = extra water retained)
    lostDrainageVolumeM3: number;       // nominal - disrupted drainage
    maxWaterDepthDeltaM: number;
    newlyImpassableRoads: RoadPassabilityImpact[];
    newlyCautionRoads: RoadPassabilityImpact[];
    improvedRoads: RoadPassabilityImpact[];
    newlyAtRiskHospitals: string[];
    adverseCellCount: number;           // cells where disrupted - nominal >= 0.01m
    beneficialCellCount: number;        // cells where nominal - disrupted >= 0.01m
    peakAdverseDepthRiseM: number;
    peakBeneficialDrawdownM: number;
  };
  affectedInletMetrics: AffectedInletDelta[];
  causalSummary: string;
}

function getScheduleRateAtElapsed(schedule: RainfallScheduleInput, elapsedSeconds: number): number {
  if (elapsedSeconds >= schedule.durationSeconds) return 0.0;
  if (schedule.hyetographHours && schedule.hyetographHours.length > 0) {
    const idx = Math.min(schedule.hyetographHours.length - 1, Math.floor(elapsedSeconds / 3600));
    return schedule.hyetographHours[idx].rateMmPerHour;
  }
  return schedule.rainfallIntensityMmPerHour ?? (schedule.totalRainfallMm / Math.max(schedule.durationHours, 1e-6));
}

/**
 * Executes a full spatial 2D solver comparison between unobstructed nominal drainage
 * and the active set of physical drainage disruptions under the exact selected rainfall profile.
 */
// Screening solves run on a 2x-coarsened grid (4x fewer cells, larger stable
// sub-steps) and are upsampled back to full resolution for display deltas.
export function coarsenHydraulicConfig(config: HydraulicGridConfig, factor: number): HydraulicGridConfig {
  const nx = Math.floor(config.nx / factor);
  const ny = Math.floor(config.ny / factor);
  const elevation = new Float64Array(nx * ny);
  const infiltrationRate = config.infiltrationRate ? new Float64Array(nx * ny) : undefined;
  for (let r = 0; r < ny; r++) {
    for (let c = 0; c < nx; c++) {
      let eSum = 0;
      let iSum = 0;
      for (let dr = 0; dr < factor; dr++) {
        for (let dc = 0; dc < factor; dc++) {
          const src = (r * factor + dr) * config.nx + (c * factor + dc);
          eSum += config.elevation[src] || 0;
          if (infiltrationRate && config.infiltrationRate) iSum += config.infiltrationRate[src] || 0;
        }
      }
      elevation[r * nx + c] = eSum / (factor * factor);
      if (infiltrationRate) infiltrationRate[r * nx + c] = iSum / (factor * factor);
    }
  }
  const remap = (index: number) => Math.floor(Math.floor(index / config.nx) / factor) * nx + Math.floor((index % config.nx) / factor);
  return {
    ...config,
    nx,
    ny,
    dx: config.dx * factor,
    dy: (config.dy ?? config.dx) * factor,
    elevation,
    infiltrationRate,
    drainageInlets: (config.drainageInlets || []).map((inlet) => ({ ...inlet, index: remap(inlet.index) })),
    openBoundaryIndices: [...new Set((config.openBoundaryIndices || []).map(remap))]
  };
}

export function upsampleDepth(depth: Float64Array, nx: number, ny: number, factor: number): Float64Array {
  const coarseNx = Math.floor(nx / factor);
  const out = new Float64Array(nx * ny);
  for (let r = 0; r < ny; r++) {
    for (let c = 0; c < nx; c++) {
      out[r * nx + c] = depth[Math.floor(r / factor) * coarseNx + Math.floor(c / factor)] || 0;
    }
  }
  return out;
}

export function* executeSpatialDisruptionComparisonSteps(
  dataset: BostonCatchmentDataset,
  activeDisruptionIds: string[],
  schedule: RainfallScheduleInput,
  dtMacro: number = 30.0
): Generator<void, SpatialDisruptionComparisonResult, void> {
  const { nx } = dataset.metadata.grid;
  const activeDisruptions = activeDisruptionIds
    .map((id) => AUTHORITATIVE_DISRUPTIONS.find((d) => d.id === id))
    .filter((d): d is DisruptionScenario => Boolean(d));

  // 1. Nominal unobstructed catchment config
  const nominalConfig: HydraulicGridConfig = createHydraulicConfigFromCatchment(dataset, {
    manningN: 0.025,
    defaultInfiltrationMmPerHour: 2.0,
    openBoundaries: 'muddy_river_outlet'
  });

  // 2. Disrupted catchment config with exact selected disruptions
  const disruptedConfig: HydraulicGridConfig = createHydraulicConfigFromCatchment(dataset, {
    manningN: 0.025,
    defaultInfiltrationMmPerHour: 2.0,
    openBoundaries: 'muddy_river_outlet'
  });

  if (disruptedConfig.drainageInlets && activeDisruptions.length > 0) {
    disruptedConfig.drainageInlets = disruptedConfig.drainageInlets.map((inlet) => {
      const matched = activeDisruptions.find(
        (d) => d.gridCell[0] * nx + d.gridCell[1] === inlet.index || d.targetInletId === inlet.inletId
      );
      if (matched) {
        return {
          ...inlet,
          blockageRatio: matched.blockageRatio
        };
      }
      return { ...inlet };
    });
  }

  const numSteps = Math.max(1, Math.floor(schedule.durationSeconds / dtMacro));

  const coarsenFactor = nx >= 64 ? 2 : 1;
  const nominalSolveConfig = coarsenFactor > 1 ? coarsenHydraulicConfig(nominalConfig, coarsenFactor) : nominalConfig;
  const disruptedSolveConfig = coarsenFactor > 1 ? coarsenHydraulicConfig(disruptedConfig, coarsenFactor) : disruptedConfig;

  // Step Nominal State
  let nominalState: SimulationState = createHydraulicState(nominalSolveConfig);
  for (let s = 0; s < numSteps; s++) {
    const rate = getScheduleRateAtElapsed(schedule, s * dtMacro);
    nominalState = stepHydraulics(nominalState, {
      dtMacroSeconds: dtMacro,
      rainfallRateMmPerHour: rate,
      maxSubStepSeconds: 5.0
    });
    if (s % 20 === 19) yield;
  }

  // Step Disrupted State (if no disruptions active, clone nominal deterministically)
  let disruptedState: SimulationState;
  if (activeDisruptions.length === 0) {
    disruptedState = {
      ...nominalState,
      waterDepth: new Float64Array(nominalState.waterDepth),
      accounting: {
        ...nominalState.accounting,
        drainageByInletId: { ...(nominalState.accounting.drainageByInletId || {}) }
      }
    };
  } else {
    disruptedState = createHydraulicState(disruptedSolveConfig);
    for (let s = 0; s < numSteps; s++) {
      const rate = getScheduleRateAtElapsed(schedule, s * dtMacro);
      disruptedState = stepHydraulics(disruptedState, {
        dtMacroSeconds: dtMacro,
        rainfallRateMmPerHour: rate,
        maxSubStepSeconds: 5.0
      });
      if (s % 20 === 19) yield;
    }
  }

  if (coarsenFactor > 1) {
    const fullNy = nominalConfig.ny;
    nominalState = { ...nominalState, waterDepth: upsampleDepth(nominalState.waterDepth, nx, fullNy, coarsenFactor) };
    disruptedState = { ...disruptedState, waterDepth: upsampleDepth(disruptedState.waterDepth, nx, fullNy, coarsenFactor) };
  }

  // Max depths and spatial differences
  let nominalMaxDepth = 0;
  let disruptedMaxDepth = 0;
  let adverseCellCount = 0;
  let beneficialCellCount = 0;
  let peakAdverseDepthRiseM = 0;
  let peakBeneficialDrawdownM = 0;

  for (let i = 0; i < nominalState.waterDepth.length; i++) {
    const hNom = nominalState.waterDepth[i] || 0;
    const hDis = disruptedState.waterDepth[i] || 0;
    if (hNom > nominalMaxDepth) nominalMaxDepth = hNom;
    if (hDis > disruptedMaxDepth) disruptedMaxDepth = hDis;

    const rise = hDis - hNom;
    if (rise >= 0.01) {
      adverseCellCount++;
      if (rise > peakAdverseDepthRiseM) peakAdverseDepthRiseM = rise;
    } else if (rise <= -0.01) {
      beneficialCellCount++;
      const draw = Math.abs(rise);
      if (draw > peakBeneficialDrawdownM) peakBeneficialDrawdownM = draw;
    }
  }

  const nominalHospitals = evaluateHospitalAccess(dataset, nominalState.waterDepth);
  const disruptedHospitals = evaluateHospitalAccess(dataset, disruptedState.waterDepth);

  const nominalRoads = evaluateRoadPassability(dataset, nominalState.waterDepth);
  const nominalImpassableIds = new Set(
    nominalRoads.filter((r) => r.status === 'CRITICAL_IMPASSABLE').map((r) => r.roadId)
  );
  const nominalCautionOrWorseIds = new Set(
    nominalRoads.filter((r) => r.status !== 'DRY_PASSABLE').map((r) => r.roadId)
  );

  const disruptedRoads = evaluateRoadPassability(dataset, disruptedState.waterDepth, nominalImpassableIds);
  const newlyImpassableRoads = disruptedRoads.filter((r) => r.newlyImpassable);
  const newlyCautionRoads = disruptedRoads.filter(
    (r) => r.status === 'CAUTION_MINOR_PONDING' && !nominalCautionOrWorseIds.has(r.roadId)
  );
  const improvedRoads = disruptedRoads.filter(
    (r) => r.status !== 'CRITICAL_IMPASSABLE' && nominalImpassableIds.has(r.roadId)
  );

  const newlyAtRiskHospitals = disruptedHospitals
    .filter((h, idx) => h.status !== 'ACCESSIBLE' && nominalHospitals[idx].status === 'ACCESSIBLE')
    .map((h) => h.name);

  const affectedInletMetrics: AffectedInletDelta[] = activeDisruptions.map((d) => {
    const idx = d.gridCell[0] * nx + d.gridCell[1];
    const hNom = nominalState.waterDepth[idx] || 0;
    const hDis = disruptedState.waterDepth[idx] || 0;
    const nomDrain = nominalState.accounting.drainageByInletId?.[d.targetInletId] || 0;
    const disDrain = disruptedState.accounting.drainageByInletId?.[d.targetInletId] || 0;
    return {
      disruptionId: d.id,
      inletId: d.targetInletId,
      targetName: d.targetName,
      gridCell: d.gridCell,
      blockageRatio: d.blockageRatio,
      nominalCapacityM3PerSec: d.nominalCapacityM3PerSec,
      effectiveCapacityM3PerSec: d.effectiveCapacityM3PerSec,
      nominalDepthM: Math.round(hNom * 1000) / 1000,
      disruptedDepthM: Math.round(hDis * 1000) / 1000,
      depthChangeM: Math.round((hDis - hNom) * 1000) / 1000,
      nominalDrainageM3: Math.round(nomDrain),
      disruptedDrainageM3: Math.round(disDrain),
      drainageLossM3: Math.round(nomDrain - disDrain)
    };
  });

  const retainedWaterVolumeDeltaM3 = Math.round(
    disruptedState.accounting.currentStorageM3 - nominalState.accounting.currentStorageM3
  );
  const lostDrainageVolumeM3 = Math.round(
    nominalState.accounting.cumulativeDrainageM3 - disruptedState.accounting.cumulativeDrainageM3
  );

  const causalSummary =
    activeDisruptions.length === 0
      ? `Nominal unobstructed drainage configuration under ${schedule.name}. All three modelled drainage inlets operate at their nominal screening capacities with 0 active disruptions.`
      : `${activeDisruptions.length} active drainage disruption(s) (${activeDisruptions.map((d) => d.targetInletId).join(', ')}) under ${schedule.name}. ` +
        `Modelled surface storage increases by ${retainedWaterVolumeDeltaM3.toLocaleString()} m³ (${lostDrainageVolumeM3.toLocaleString()} m³ lost modelled inlet drainage), ` +
        `producing depth increases ≥1 cm across ${adverseCellCount} grid cells (peak rise +${(peakAdverseDepthRiseM * 100).toFixed(1)} cm) ` +
        `and ${newlyImpassableRoads.length} newly ≥30 cm road screening transition(s).`;

  return {
    profileId: schedule.id,
    profileName: schedule.name,
    activeDisruptionIds: activeDisruptions.map((d) => d.id),
    activeDisruptions,
    simulatedTimeSeconds: schedule.durationSeconds,
    dtMacroSeconds: dtMacro,
    nominal: {
      cumulativeDrainageM3: Math.round(nominalState.accounting.cumulativeDrainageM3),
      currentStorageM3: Math.round(nominalState.accounting.currentStorageM3),
      maxWaterDepthM: Math.round(nominalMaxDepth * 1000) / 1000,
      impassableRoadCount: countImpassableCorridors(nominalRoads),
      cautionRoadCount: nominalRoads.filter((r) => r.status === 'CAUTION_MINOR_PONDING').length,
      atRiskHospitalCount: nominalHospitals.filter((h) => h.status !== 'ACCESSIBLE').length,
      roads: nominalRoads,
      hospitals: nominalHospitals,
      waterDepth: nominalState.waterDepth,
      relativeConservationError: nominalState.accounting.relativeError
    },
    disrupted: {
      cumulativeDrainageM3: Math.round(disruptedState.accounting.cumulativeDrainageM3),
      currentStorageM3: Math.round(disruptedState.accounting.currentStorageM3),
      maxWaterDepthM: Math.round(disruptedMaxDepth * 1000) / 1000,
      impassableRoadCount: countImpassableCorridors(disruptedRoads),
      cautionRoadCount: disruptedRoads.filter((r) => r.status === 'CAUTION_MINOR_PONDING').length,
      atRiskHospitalCount: disruptedHospitals.filter((h) => h.status !== 'ACCESSIBLE').length,
      roads: disruptedRoads,
      hospitals: disruptedHospitals,
      waterDepth: disruptedState.waterDepth,
      relativeConservationError: disruptedState.accounting.relativeError
    },
    delta: {
      retainedWaterVolumeDeltaM3,
      lostDrainageVolumeM3,
      maxWaterDepthDeltaM: Math.round((disruptedMaxDepth - nominalMaxDepth) * 1000) / 1000,
      newlyImpassableRoads,
      newlyCautionRoads,
      improvedRoads,
      newlyAtRiskHospitals,
      adverseCellCount,
      beneficialCellCount,
      peakAdverseDepthRiseM: Math.round(peakAdverseDepthRiseM * 1000) / 1000,
      peakBeneficialDrawdownM: Math.round(peakBeneficialDrawdownM * 1000) / 1000
    },
    affectedInletMetrics,
    causalSummary
  };
}


export function executeSpatialDisruptionComparison(
  dataset: BostonCatchmentDataset,
  activeDisruptionIds: string[],
  schedule: RainfallScheduleInput,
  dtMacro: number = 30.0
): SpatialDisruptionComparisonResult {
  const gen = executeSpatialDisruptionComparisonSteps(dataset, activeDisruptionIds, schedule, dtMacro);
  let step = gen.next();
  while (!step.done) step = gen.next();
  return step.value;
}

/** Chunked variant: yields to the event loop between solver step batches so Forge iframes stay responsive. */
export async function executeSpatialDisruptionComparisonAsync(
  dataset: BostonCatchmentDataset,
  activeDisruptionIds: string[],
  schedule: RainfallScheduleInput,
  dtMacro: number = 30.0
): Promise<SpatialDisruptionComparisonResult> {
  const gen = executeSpatialDisruptionComparisonSteps(dataset, activeDisruptionIds, schedule, dtMacro);
  let step = gen.next();
  while (!step.done) {
    await new Promise((resolve) => setTimeout(resolve, 0));
    step = gen.next();
  }
  return step.value;
}
