/**
 * DELTA Hydraulic Simulation Engine
 * 2D Mass-Conserving Diffusive Wave Overland Flow Solver
 * Strictly adheres to MATHEMATICAL_SOLVER_SPECIFICATION.md
 */

export interface DrainageInlet {
  index: number;
  capacityM3PerSec: number;
  blockageRatio: number; // 0.0 (open) to 1.0 (fully blocked)
  inletId?: string; // Sourced unique identifier for provenance and accounting
}

export interface HydraulicGridConfig {
  nx: number;
  ny: number;
  dx: number; // cell width in meters in the configured projected CRS
  dy?: number; // cell height in meters; defaults to dx for square-grid compatibility
  elevation: Float64Array;
  manningN?: number; // default 0.025
  infiltrationRate?: Float64Array; // m/s infiltration capacity
  drainageInlets?: DrainageInlet[];
  openBoundaryIndices?: number[]; // cell indices that discharge freely out of domain
}

export interface WaterBalanceAccounting {
  initialStorageM3: number;
  currentStorageM3: number;
  cumulativeRainfallM3: number;
  cumulativeInfiltrationM3: number;
  cumulativeDrainageM3: number;
  cumulativeBoundaryOutflowM3: number;
  massBalanceErrorM3: number;
  relativeError: number;
  drainageByInletId?: Record<string, number>; // Inlet-specific cumulative volume in m³
}

export interface SimulationState {
  config: HydraulicGridConfig;
  waterDepth: Float64Array;
  accounting: WaterBalanceAccounting;
  totalTimeSeconds: number;
  lastMaxVelocity: number;
}

export interface HydraulicStepPreallocation {
  h: Float64Array;
  Qx: Float64Array;
  Qy: Float64Array;
  cellOutflowDemand: Float64Array;
  alpha: Float64Array;
  drainageCellIndices: Int32Array;
  drainageCapacities: Float64Array;
  drainageBlockageRatios: Float64Array;
  drainageInletIds: (string | undefined)[];
  openBoundaryIndices: Int32Array;
  openBoundaryWidths: Float64Array;
}

export interface StepOptions {
  dtMacroSeconds: number; // Duration of macro step (e.g. 1.0 or 2.0 s)
  rainfallRateMmPerHour: number; // Uniform or spatially-averaged rainfall
  // Screening solves may relax the 0.5 s precision cap; CFL/diffusion limits still govern stability.
  maxSubStepSeconds?: number;
  // Optional pre-allocated arrays for performance optimization
  prealloc?: Partial<HydraulicStepPreallocation>;
}

export function createHydraulicStepPreallocation(config: HydraulicGridConfig): HydraulicStepPreallocation {
  const { nx, ny, dx } = config;
  const dy = config.dy ?? dx;
  const drainageByCell = new Map<number, DrainageInlet>();
  for (const inlet of config.drainageInlets || []) drainageByCell.set(inlet.index, inlet);
  const drainageInlets = Array.from(drainageByCell.values());
  const openBoundaryIndices = Array.from(new Set(config.openBoundaryIndices || []));

  return {
    h: new Float64Array(nx * ny),
    Qx: new Float64Array((nx - 1) * ny),
    Qy: new Float64Array(nx * (ny - 1)),
    cellOutflowDemand: new Float64Array(nx * ny),
    alpha: new Float64Array(nx * ny),
    drainageCellIndices: Int32Array.from(drainageInlets, (inlet) => inlet.index),
    drainageCapacities: Float64Array.from(drainageInlets, (inlet) => inlet.capacityM3PerSec),
    drainageBlockageRatios: Float64Array.from(drainageInlets, (inlet) => inlet.blockageRatio),
    drainageInletIds: drainageInlets.map((inlet) => inlet.inletId),
    openBoundaryIndices: Int32Array.from(openBoundaryIndices),
    openBoundaryWidths: Float64Array.from(openBoundaryIndices, (cellIndex) => {
      const row = Math.floor(cellIndex / nx);
      const col = cellIndex % nx;
      return row === 0 || row === ny - 1 ? dx : col === 0 || col === nx - 1 ? dy : dx;
    })
  };
}

/**
 * Creates an initialized hydraulic simulation state.
 */
export function createHydraulicState(
  config: HydraulicGridConfig,
  initialDepth?: Float64Array
): SimulationState {
  if (!Number.isFinite(config.dx) || config.dx <= 0) {
    throw new Error('Grid dx must be a positive finite number');
  }
  const dy = config.dy ?? config.dx;
  if (!Number.isFinite(dy) || dy <= 0) {
    throw new Error('Grid dy must be a positive finite number');
  }
  const numCells = config.nx * config.ny;
  if (config.elevation.length !== numCells) {
    throw new Error(`Elevation array length (${config.elevation.length}) must match nx * ny (${numCells})`);
  }

  const waterDepth = new Float64Array(numCells);
  if (initialDepth) {
    if (initialDepth.length !== numCells) {
      throw new Error(`Initial depth array length must match nx * ny (${numCells})`);
    }
    for (let i = 0; i < numCells; i++) {
      if (initialDepth[i] < 0) throw new Error(`Negative initial depth at cell ${i}`);
      waterDepth[i] = initialDepth[i];
    }
  }

  const cellArea = config.dx * dy;
  let initialStorageM3 = 0;
  for (let i = 0; i < numCells; i++) {
    initialStorageM3 += waterDepth[i] * cellArea;
  }

  return {
    config: {
      ...config,
      dy,
      manningN: config.manningN ?? 0.025,
      infiltrationRate: config.infiltrationRate ?? new Float64Array(numCells),
      drainageInlets: config.drainageInlets ?? [],
      openBoundaryIndices: config.openBoundaryIndices ?? [],
    },
    waterDepth,
    accounting: {
      initialStorageM3,
      currentStorageM3: initialStorageM3,
      cumulativeRainfallM3: 0,
      cumulativeInfiltrationM3: 0,
      cumulativeDrainageM3: 0,
      cumulativeBoundaryOutflowM3: 0,
      massBalanceErrorM3: 0,
      relativeError: 0,
      drainageByInletId: {},
    },
    totalTimeSeconds: 0,
    lastMaxVelocity: 0,
  };
}

/**
 * Advances the simulation by dtMacroSeconds using adaptive sub-stepping.
 * Guarantees mass conservation and strictly non-negative water depth.
 */
export function stepHydraulics(
  state: SimulationState,
  options: StepOptions
): SimulationState {
  const { config, waterDepth, accounting } = state;
  const { nx, ny, dx } = config;
  const dy = config.dy ?? dx;
  const numCells = nx * ny;
  const cellArea = dx * dy;
  const manningN = config.manningN || 0.025;
  const slopeEpsilon = 1e-4;
  const depthEpsilon = 1e-5; // minimum depth for flow conveyance (0.01 mm)

  const z = config.elevation;
  const rainIntensityMPerSec = options.rainfallRateMmPerHour / 3.6e6;
  const maxSubStepSeconds = options.maxSubStepSeconds ?? 0.5;
  const infilRate = config.infiltrationRate;

  // Use pre-allocated arrays when provided for performance optimization
  const h = options.prealloc?.h ? options.prealloc.h : new Float64Array(waterDepth);
  if (!options.prealloc?.h) {
    // Only copy if we're not using a pre-allocated array
    for (let i = 0; i < waterDepth.length; i++) {
      h[i] = waterDepth[i];
    }
  }

  // Staggered face flux arrays
  // Horizontal X-faces: (nx - 1) * ny
  // Vertical Y-faces: nx * (ny - 1)
  const numXFaces = (nx - 1) * ny;
  const numYFaces = nx * (ny - 1);
  const Qx = options.prealloc?.Qx || new Float64Array(numXFaces);
  const Qy = options.prealloc?.Qy || new Float64Array(numYFaces);
  if (!options.prealloc?.Qx) Qx.fill(0);
  if (!options.prealloc?.Qy) Qy.fill(0);

  // Cell outflow demand accumulator
  const cellOutflowDemand = options.prealloc?.cellOutflowDemand || new Float64Array(numCells);
  if (!options.prealloc?.cellOutflowDemand) cellOutflowDemand.fill(0);

  const needsDrainageFallback = !options.prealloc?.drainageCellIndices ||
    !options.prealloc?.drainageCapacities ||
    !options.prealloc?.drainageBlockageRatios ||
    !options.prealloc?.drainageInletIds;
  const drainageFallback = needsDrainageFallback
    ? Array.from(new Map((config.drainageInlets || []).map((inlet) => [inlet.index, inlet])).values())
    : [];
  const drainageCellIndices = options.prealloc?.drainageCellIndices ??
    Int32Array.from(drainageFallback, (inlet) => inlet.index);
  const drainageCapacities = options.prealloc?.drainageCapacities ??
    Float64Array.from(drainageFallback, (inlet) => inlet.capacityM3PerSec);
  const drainageBlockageRatios = options.prealloc?.drainageBlockageRatios ??
    Float64Array.from(drainageFallback, (inlet) => inlet.blockageRatio);
  const drainageInletIds = options.prealloc?.drainageInletIds ??
    drainageFallback.map((inlet) => inlet.inletId);
  const drainageCount = drainageCellIndices.length;
  const boundaryIndices = options.prealloc?.openBoundaryIndices ?? Int32Array.from(new Set(config.openBoundaryIndices || []));
  const boundaryWidths = options.prealloc?.openBoundaryWidths ?? Float64Array.from(boundaryIndices, (cellIndex) => {
    const row = Math.floor(cellIndex / nx);
    const col = cellIndex % nx;
    return row === 0 || row === ny - 1 ? dx : col === 0 || col === nx - 1 ? dy : dx;
  });

  // Scale factor alpha
  const alpha = options.prealloc?.alpha || new Float64Array(numCells);
  if (!options.prealloc?.alpha) alpha.fill(0);

  let dtRemaining = options.dtMacroSeconds;
  let cumRain = accounting.cumulativeRainfallM3;
  let cumInfil = accounting.cumulativeInfiltrationM3;
  let cumDrain = accounting.cumulativeDrainageM3;
  let cumOutfall = accounting.cumulativeBoundaryOutflowM3;
  const drainageByInletId: Record<string, number> = { ...(accounting.drainageByInletId || {}) };
  let maxObservedVelocity = 0;

  // Adaptive sub-stepping loop
  while (dtRemaining > 1e-6) {
    // 1. Calculate maximum stable substep (Parabolic diffusion + Advective CFL limit)
    let maxDiffusionCoeff = 1e-6;
    let maxDepth = 0;

    for (let c = 0; c < numCells; c++) {
      const depth = h[c];
      if (depth > maxDepth) maxDepth = depth;
      cellOutflowDemand[c] = 0;
    }

    // Estimate diffusion coefficient from max depth
    if (maxDepth > depthEpsilon) {
      // D_max approximation assuming moderate slope ~0.005
      const hFlowMax = maxDepth;
      maxDiffusionCoeff = (1 / manningN) * Math.pow(hFlowMax, 5 / 3) / Math.sqrt(0.005 + slopeEpsilon);
    }

    const dtDiffusive = (0.5 * cellArea) / (4 * maxDiffusionCoeff);
    const waveSpeed = Math.sqrt(9.81 * Math.max(0.01, maxDepth));
    const dtAdvective = (0.5 * Math.min(dx, dy)) / (waveSpeed + 1.0);

    // Limit maximum sub-step for precision; prevent sub-step from exceeding dtRemaining
    let dtSub = Math.min(dtRemaining, maxSubStepSeconds, dtDiffusive, dtAdvective);
    if (dtSub < 0.01 && dtRemaining >= 0.01) {
      dtSub = 0.01; // Floor to prevent infinite stalls, but never exceed dtRemaining
    } else if (dtSub > dtRemaining) {
      dtSub = dtRemaining;
    }

    // 2. Rainfall input (m3/s converted into cell addition)
    if (rainIntensityMPerSec > 0) {
      const rainVolPerCell = rainIntensityMPerSec * cellArea * dtSub;
      for (let c = 0; c < numCells; c++) {
        h[c] += rainVolPerCell / cellArea;
      }
      cumRain += rainVolPerCell * numCells;
    }

    // 4. Pass 1: Compute unconstrained face fluxes and donor-cell demands.
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const c1 = j * nx + i;
        const eta1 = z[c1] + h[c1];

        if (i < nx - 1) {
          const c2 = c1 + 1;
          const faceIdx = j * (nx - 1) + i;
          const deltaEta = eta1 - (z[c2] + h[c2]);
          Qx[faceIdx] = 0;
          if (Math.abs(deltaEta) > 1e-6) {
            const hFlow = Math.max(0, Math.max(eta1, z[c2] + h[c2]) - Math.max(z[c1], z[c2]));
            if (hFlow > depthEpsilon) {
              const slope = Math.abs(deltaEta) / dx;
              const velocity = (1 / manningN) * Math.pow(hFlow, 2 / 3) * Math.sqrt(slope);
              if (velocity > maxObservedVelocity) maxObservedVelocity = velocity;
              const qMagnitude = velocity * dy * hFlow;
              if (deltaEta > 0) {
                Qx[faceIdx] = qMagnitude;
                cellOutflowDemand[c1] += qMagnitude * dtSub;
              } else {
                Qx[faceIdx] = -qMagnitude;
                cellOutflowDemand[c2] += qMagnitude * dtSub;
              }
            }
          }
        }
        if (j < ny - 1) {
          const c2 = c1 + nx;
          const faceIdx = c1;
          const deltaEta = eta1 - (z[c2] + h[c2]);
          Qy[faceIdx] = 0;
          if (Math.abs(deltaEta) > 1e-6) {
            const hFlow = Math.max(0, Math.max(eta1, z[c2] + h[c2]) - Math.max(z[c1], z[c2]));
            if (hFlow > depthEpsilon) {
              const slope = Math.abs(deltaEta) / dy;
              const velocity = (1 / manningN) * Math.pow(hFlow, 2 / 3) * Math.sqrt(slope);
              if (velocity > maxObservedVelocity) maxObservedVelocity = velocity;
              const qMagnitude = velocity * dx * hFlow;
              if (deltaEta > 0) {
                Qy[faceIdx] = qMagnitude;
                cellOutflowDemand[c1] += qMagnitude * dtSub;
              } else {
                Qy[faceIdx] = -qMagnitude;
                cellOutflowDemand[c2] += qMagnitude * dtSub;
              }
            }
          }
        }
      }
    }

    // 6. Pass 2: Calculate donor cell limiting factor (strictly guarantees h >= 0)
    // Scale factor alpha in [0, 1]
    for (let c = 0; c < numCells; c++) {
      const availableVol = h[c] * cellArea;
      const demand = cellOutflowDemand[c];
      if (demand > availableVol && demand > 0) {
        alpha[c] = availableVol / demand;
      } else {
        alpha[c] = 1.0;
      }
    }

    // 7. Pass 3 & 4: Apply limited fluxes symmetrically to adjacent cells
    // Horizontal transfers
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx - 1; i++) {
        const faceIdx = j * (nx - 1) + i;
        const qRaw = Qx[faceIdx];
        if (qRaw !== 0) {
          const c1 = j * nx + i;
          const c2 = c1 + 1;

          // Donor is the cell releasing water
          const donorAlpha = qRaw > 0 ? alpha[c1] : alpha[c2];
          const qActual = qRaw * donorAlpha;
          const volTransfer = qActual * dtSub;

          h[c1] -= volTransfer / cellArea;
          h[c2] += volTransfer / cellArea;
        }
      }
    }

    // Vertical transfers
    for (let j = 0; j < ny - 1; j++) {
      for (let i = 0; i < nx; i++) {
        const faceIdx = j * nx + i;
        const qRaw = Qy[faceIdx];
        if (qRaw !== 0) {
          const c1 = j * nx + i;
          const c2 = c1 + nx;

          const donorAlpha = qRaw > 0 ? alpha[c1] : alpha[c2];
          const qActual = qRaw * donorAlpha;
          const volTransfer = qActual * dtSub;

          h[c1] -= volTransfer / cellArea;
          h[c2] += volTransfer / cellArea;
        }
      }
    }

    // 8. Drainage inlets removal
    if (drainageCount > 0) {
      for (let i = 0; i < drainageCount; i++) {
        const cellIdx = drainageCellIndices[i];
        const capacity = drainageCapacities[i];
        const blockageRatio = drainageBlockageRatios[i];
        const inletId = drainageInletIds[i];
        const cellVol = h[cellIdx] * cellArea;
        if (cellVol > 0 && blockageRatio < 1.0) {
          const effectiveCap = capacity * (1.0 - blockageRatio);
          const maxDrainVol = effectiveCap * dtSub;
          const drainVol = Math.min(cellVol, maxDrainVol);

          h[cellIdx] -= drainVol / cellArea;
          cumDrain += drainVol;

          const key = inletId || `inlet_${cellIdx}`;
          drainageByInletId[key] = (drainageByInletId[key] || 0) + drainVol;
        }
      }
    }

    // 9. Infiltration removal and non-negative depth guard.
    for (let c = 0; c < numCells; c++) {
      if (infilRate) {
        const rateMPerSec = infilRate[c];
        if (rateMPerSec > 0 && h[c] > 0) {
          const potentialVol = rateMPerSec * cellArea * dtSub;
          const cellVol = h[c] * cellArea;
          const infilVol = Math.min(cellVol, potentialVol);

          h[c] -= infilVol / cellArea;
          cumInfil += infilVol;
        }
      }
      if (h[c] < 0) {
        if (h[c] > -1e-12) {
          h[c] = 0;
        } else {
          throw new Error(`Numerical error: Negative depth ${h[c]} at cell ${c}`);
        }
      }
    }

    // 10. Open Boundary discharges
    if (boundaryIndices.length > 0) {
      for (let i = 0; i < boundaryIndices.length; i++) {
        const c = boundaryIndices[i];
        if (h[c] > depthEpsilon) {
          const vOut = (1 / manningN) * Math.pow(h[c], 2 / 3) * Math.sqrt(0.01);
          const qOut = vOut * boundaryWidths[i] * h[c];
          const outVol = Math.min(h[c] * cellArea, qOut * dtSub);
          h[c] -= outVol / cellArea;
          cumOutfall += outVol;
        }
      }
    }

    dtRemaining -= dtSub;
  }

  // 11. Compute final storage & rigorous water balance error
  let currentStorageM3 = 0;
  for (let c = 0; c < numCells; c++) {
    currentStorageM3 += h[c] * cellArea;
  }

  const expectedStorageM3 =
    accounting.initialStorageM3 + cumRain - cumInfil - cumDrain - cumOutfall;

  const massBalanceErrorM3 = Math.abs(currentStorageM3 - expectedStorageM3);
  const totalWaterProcessed = Math.max(1.0, accounting.initialStorageM3, cumRain);
  const relativeError = massBalanceErrorM3 / totalWaterProcessed;

  return {
    config,
    waterDepth: h,
    accounting: {
      initialStorageM3: accounting.initialStorageM3,
      currentStorageM3,
      cumulativeRainfallM3: cumRain,
      cumulativeInfiltrationM3: cumInfil,
      cumulativeDrainageM3: cumDrain,
      cumulativeBoundaryOutflowM3: cumOutfall,
      massBalanceErrorM3,
      relativeError,
      drainageByInletId,
    },
    totalTimeSeconds: state.totalTimeSeconds + options.dtMacroSeconds,
    lastMaxVelocity: maxObservedVelocity,
  };
}
