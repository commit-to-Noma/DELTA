/**
 * DELTA Simulation Telemetry Validation & Scenario Integrity Engine
 * 
 * Implements strict schema validation, deterministic canonical scenario hashing,
 * and staleness detection for simulation telemetry persisted to Forge App Storage.
 */

import crypto from 'crypto';

export const MAX_SIMULATION_PAYLOAD_BYTES = 65536; // 64 KB
export const DEFAULT_STALENESS_THRESHOLD_MS = 24 * 60 * 60 * 1000; // 24 hours
export const CANONICAL_SCENARIO_HASH_VERSION = 'v2';
export const SIMULATION_RUN_KEY = 'simulation:latest-run';
export const INTERVENTIONS_EVAL_KEY = 'simulation:latest-interventions';
export const SIMULATION_SNAPSHOT_KEY_PREFIX = 'simulation:snapshot:';
export const INTERVENTION_EVALUATION_KEY_PREFIX = 'simulation:evaluation:';

export function getSimulationRunKey(projectKey) {
  if (!projectKey || typeof projectKey !== 'string') return SIMULATION_RUN_KEY;
  return `simulation:latest-run:${projectKey.toUpperCase()}`;
}

export function getInterventionsEvalKey(projectKey) {
  if (!projectKey || typeof projectKey !== 'string') return INTERVENTIONS_EVAL_KEY;
  return `simulation:latest-interventions:${projectKey.toUpperCase()}`;
}
const WATER_BALANCE_ABSOLUTE_TOLERANCE_M3 = 5;

export function simulationSnapshotKey(scenarioHash) {
  return `${SIMULATION_SNAPSHOT_KEY_PREFIX}${scenarioHash}`;
}

export function interventionEvaluationKey(scenarioHash) {
  return `${INTERVENTION_EVALUATION_KEY_PREFIX}${scenarioHash}`;
}

function canonicalScenarioV1(inputs) {
  return {
    cellResolutionM: Number(inputs.cellResolutionM ?? 25.0),
    durationHours: Number(inputs.durationHours ?? 6.0),
    gridDimensions: String(inputs.gridDimensions ?? '64x64'),
    infiltrationRateMmPerHour: Number(inputs.infiltrationRateMmPerHour ?? 2.0),
    manningN: Number(inputs.manningN ?? 0.025),
    sector: String(inputs.sector ?? 'Boston Longwood Medical Area & Muddy River Catchment (EPSG:26986)'),
    stormDepthMm: Number(inputs.stormDepthMm ?? (inputs.stormId === '10-year' ? 78.5 : inputs.stormId === '100-year' ? 122.0 : 104.2)),
    stormId: String(inputs.stormId ?? '50-year')
  };
}

function canonicalScenarioV2(inputs) {
  return {
    ...canonicalScenarioV1(inputs),
    cellResolutionM: Number(inputs.cellSpacingXM ?? inputs.dx ?? inputs.cellResolutionM ?? 25.2),
    cellSpacingYM: Number(inputs.cellSpacingYM ?? inputs.dy ?? 34.0)
  };
}

function hashCanonicalScenario(canonical) {
  const sortedKeys = Object.keys(canonical).sort();
  const canonicalString = JSON.stringify(canonical, sortedKeys);
  const hashHex = crypto.createHash('sha256').update(canonicalString).digest('hex');
  return `sha256:${hashHex}`;
}

/**
 * Computes a deterministic canonical SHA-256 scenario hash from model parameters.
 * Does NOT trust client-supplied hashes as proof of physical validity.
 */
export function computeCanonicalScenarioHash(inputs = {}) {
  const canonical = canonicalScenarioV2(inputs);

  return {
    canonicalScenario: canonical,
    scenarioHash: hashCanonicalScenario(canonical),
    scenarioHashVersion: CANONICAL_SCENARIO_HASH_VERSION
  };
}

export function verifyCanonicalScenarioHash(record) {
  if (!record || typeof record !== 'object') return false;
  const version = record.scenarioHashVersion;
  if ((version !== undefined && version !== null && !['v1', CANONICAL_SCENARIO_HASH_VERSION].includes(version)) ||
      !record.canonicalScenario || !record.scenarioHash) return false;
  const versions = version === undefined || version === null ? ['v1', CANONICAL_SCENARIO_HASH_VERSION] : [version];
  return versions.some((candidateVersion) => {
    const canonical = candidateVersion === 'v1'
      ? canonicalScenarioV1(record.canonicalScenario)
      : canonicalScenarioV2(record.canonicalScenario);
    return hashCanonicalScenario(canonical) === record.scenarioHash;
  });
}

function addWaterBalanceErrors(metrics, label, errors) {
  const totalWaterVolumeM3 = metrics.totalWaterVolumeM3;
  const totalDrainedM3 = metrics.totalDrainedM3 ?? metrics.cumulativeDrainageM3;
  const currentStorageM3 = metrics.currentStorageM3;
  const usesFullAccounting = metrics.cumulativeInfiltrationM3 !== undefined ||
    metrics.cumulativeBoundaryOutflowM3 !== undefined;
  const hasWaterBalanceValues = [
    totalWaterVolumeM3,
    metrics.totalDrainedM3,
    metrics.cumulativeDrainageM3,
    currentStorageM3,
    metrics.cumulativeInfiltrationM3,
    metrics.cumulativeBoundaryOutflowM3
  ].some((value) => value !== undefined && value !== null);
  if (!hasWaterBalanceValues) return;
  const fullAccountingValues = [
    totalWaterVolumeM3,
    totalDrainedM3,
    currentStorageM3,
    metrics.cumulativeInfiltrationM3,
    metrics.cumulativeBoundaryOutflowM3,
    metrics.initialStorageM3 ?? 0
  ];
  const requiredValues = usesFullAccounting
    ? fullAccountingValues.slice(0, 5)
    : fullAccountingValues.slice(0, 3);
  if (!requiredValues.every(Number.isFinite)) {
    errors.push(usesFullAccounting
      ? `${label} water balance requires finite rainfall, storage, drainage, infiltration, and boundary outflow volumes`
      : `${label} water balance requires finite totalWaterVolumeM3, totalDrainedM3, and currentStorageM3 values`);
    return;
  }

  const tolerance = Math.max(WATER_BALANCE_ABSOLUTE_TOLERANCE_M3, totalWaterVolumeM3 * 1e-6);
  const accountedWaterM3 = usesFullAccounting
    ? currentStorageM3 + totalDrainedM3 + metrics.cumulativeInfiltrationM3 + metrics.cumulativeBoundaryOutflowM3
    : currentStorageM3 + totalDrainedM3;
  const suppliedWaterM3 = totalWaterVolumeM3 + (metrics.initialStorageM3 ?? 0);
  if (
    totalDrainedM3 > suppliedWaterM3 + tolerance ||
    currentStorageM3 > suppliedWaterM3 + tolerance ||
    Math.abs(suppliedWaterM3 - accountedWaterM3) > tolerance ||
    (Number.isFinite(metrics.massBalanceErrorM3) && metrics.massBalanceErrorM3 > tolerance)
  ) {
    errors.push(usesFullAccounting
      ? `${label} water balance must conserve rainfall across storage, drainage, infiltration, and boundary outflow`
      : `${label} water balance must satisfy totalWaterVolumeM3 = totalDrainedM3 + currentStorageM3`);
  }
}

function addMetricBoundsErrors(metrics, label, errors) {
  if (!metrics || typeof metrics !== 'object' || Array.isArray(metrics)) {
    errors.push(`${label} must be an object`);
    return;
  }

  /** @type {Record<string, [number, number]>} */
  const bounds = {
    totalWaterVolumeM3: [0, 1e9],
    totalDrainedM3: [0, 1e9],
    cumulativeDrainageM3: [0, 1e9],
    cumulativeInfiltrationM3: [0, 1e9],
    cumulativeBoundaryOutflowM3: [0, 1e9],
    initialStorageM3: [0, 1e9],
    massBalanceErrorM3: [0, 1e9],
    currentStorageM3: [0, 1e9],
    maxWaterDepthM: [0, 50],
    peakInundationDepthM: [0, 50],
    peakInundationDepthCm: [0, 5000],
    impassableRoadsCount: [0, 5000],
    impassableRoadCount: [0, 5000],
    protectedRoadCount: [0, 5000],
    protectedRoadsCount: [0, 5000],
    atRiskHospitalCount: [0, 100]
  };

  for (const [field, [minimum, maximum]] of Object.entries(bounds)) {
    if (metrics[field] === undefined || metrics[field] === null) continue;
    const value = metrics[field];
    if (
      typeof value !== 'number' ||
      !Number.isFinite(value) ||
      value < minimum ||
      value > maximum ||
      (field.toLowerCase().includes('count') && !Number.isInteger(value))
    ) {
      errors.push(`${label}.${field} must be a finite number between ${minimum} and ${maximum}${field.toLowerCase().includes('count') ? ' and an integer' : ''}`);
    }
  }

  addWaterBalanceErrors(metrics, label, errors);
}

/**
 * Validates decision-record metrics without claiming to reproduce the hydraulic solver.
 */
export function validateDecisionPhysicalMetrics(payload) {
  const errors = [];
  for (const key of ['baselineMetrics', 'interventionMetrics', 'physicalMetrics']) {
    if (payload[key] !== undefined && payload[key] !== null) {
      addMetricBoundsErrors(payload[key], key, errors);
    }
  }

  const differential = payload.differentialMetrics;
  if (differential !== undefined && differential !== null) {
    addMetricBoundsErrors(differential, 'differentialMetrics', errors);
    /** @type {[string, number, number][]} */
    const differentialBounds = [
      ['avoidedSurfaceVolumeM3', -1e9, 1e9],
      ['peakDepthReductionM', -50, 50],
      ['maxDepthReductionM', -50, 50]
    ];
    for (const [field, minimum, maximum] of differentialBounds) {
      if (differential[field] === undefined || differential[field] === null) continue;
      const value = differential[field];
      if (typeof value !== 'number' || !Number.isFinite(value) || value < minimum || value > maximum) {
        errors.push(`differentialMetrics.${field} must be a finite number between ${minimum} and ${maximum}`);
      }
    }
  }

  if (errors.length) {
    const err = new Error(`Decision physical validation failed: ${errors.join('; ')}`);
    err.code = 'INVALID_PHYSICAL_METRICS';
    err.details = errors;
    throw err;
  }
}

/**
 * Validates the schema, bounds, and payload limits of a simulation run payload.
 * Rejects malformed, empty, or oversized payloads with structured errors.
 */
export function validateSimulationRunPayload(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    const err = new Error('Invalid simulation payload: payload must be a non-null object');
    err.code = 'INVALID_SIMULATION_PAYLOAD';
    throw err;
  }

  // Payload size limit guard
  let jsonString;
  try {
    jsonString = JSON.stringify(payload);
  } catch (_e) {
    const err = new Error('Invalid simulation payload: circular structure cannot be serialized');
    err.code = 'INVALID_SIMULATION_PAYLOAD';
    throw err;
  }

  if (jsonString.length > MAX_SIMULATION_PAYLOAD_BYTES) {
    const err = new Error(`Simulation payload exceeds maximum permitted size of ${MAX_SIMULATION_PAYLOAD_BYTES} bytes (actual: ${jsonString.length} bytes)`);
    err.code = 'PAYLOAD_TOO_LARGE';
    throw err;
  }

  const errors = [];

  // Required sector
  if (typeof payload.sector !== 'string' || payload.sector.trim().length < 3 || payload.sector.length > 250) {
    errors.push('sector must be a string between 3 and 250 characters');
  }

  // Required stormId
  if (typeof payload.stormId !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(payload.stormId)) {
    errors.push('stormId must be an alphanumeric string (max 64 chars)');
  }

  // Required stormLabel (defaults if omitted)
  if (payload.stormLabel === undefined || payload.stormLabel === null) {
    payload.stormLabel = `NOAA Atlas 14 ${payload.stormId} Design Event`;
  } else if (typeof payload.stormLabel !== 'string' || payload.stormLabel.trim().length < 1 || payload.stormLabel.length > 250) {
    errors.push('stormLabel must be a non-empty string (max 250 chars)');
  }

  // Numeric time & rates
  if (typeof payload.elapsedSimulationSeconds !== 'number' || !Number.isFinite(payload.elapsedSimulationSeconds) || payload.elapsedSimulationSeconds < 0 || payload.elapsedSimulationSeconds > 86400) {
    errors.push('elapsedSimulationSeconds must be a finite number between 0 and 86,400 (24h)');
  }

  if (payload.cumulativeRainfallMm === undefined || payload.cumulativeRainfallMm === null) {
    payload.cumulativeRainfallMm = 0.0;
  } else if (typeof payload.cumulativeRainfallMm !== 'number' || !Number.isFinite(payload.cumulativeRainfallMm) || payload.cumulativeRainfallMm < 0 || payload.cumulativeRainfallMm > 2000) {
    errors.push('cumulativeRainfallMm must be a finite number between 0 and 2000 mm');
  }

  if (payload.currentRainfallMmPerHour === undefined || payload.currentRainfallMmPerHour === null) {
    payload.currentRainfallMmPerHour = 0.0;
  } else if (typeof payload.currentRainfallMmPerHour !== 'number' || !Number.isFinite(payload.currentRainfallMmPerHour) || payload.currentRainfallMmPerHour < 0 || payload.currentRainfallMmPerHour > 1000) {
    errors.push('currentRainfallMmPerHour must be a finite number between 0 and 1000 mm/h');
  }

  // Physical volumes & depths
  if (typeof payload.totalWaterVolumeM3 !== 'number' || !Number.isFinite(payload.totalWaterVolumeM3) || payload.totalWaterVolumeM3 < 0 || payload.totalWaterVolumeM3 > 1e9) {
    errors.push('totalWaterVolumeM3 must be a non-negative finite volume (max 1e9 m³)');
  }

  if (payload.totalDrainedM3 === undefined || payload.totalDrainedM3 === null) {
    payload.totalDrainedM3 = 0.0;
  } else if (typeof payload.totalDrainedM3 !== 'number' || !Number.isFinite(payload.totalDrainedM3) || payload.totalDrainedM3 < 0 || payload.totalDrainedM3 > 1e9) {
    errors.push('totalDrainedM3 must be a non-negative finite volume (max 1e9 m³)');
  }

  if (payload.currentStorageM3 === undefined || payload.currentStorageM3 === null) {
    payload.currentStorageM3 = Math.max(0, payload.totalWaterVolumeM3 - payload.totalDrainedM3);
  } else if (typeof payload.currentStorageM3 !== 'number' || !Number.isFinite(payload.currentStorageM3) || payload.currentStorageM3 < 0 || payload.currentStorageM3 > 1e9) {
    errors.push('currentStorageM3 must be a non-negative finite volume (max 1e9 m³)');
  }
  addWaterBalanceErrors(payload, 'simulation', errors);

  if (typeof payload.maxWaterDepthM !== 'number' || !Number.isFinite(payload.maxWaterDepthM) || payload.maxWaterDepthM < 0 || payload.maxWaterDepthM > 50) {
    errors.push('maxWaterDepthM must be a non-negative finite depth between 0 and 50 meters');
  }

  // Impact indices
  if (typeof payload.impassableRoadsCount !== 'number' || !Number.isInteger(payload.impassableRoadsCount) || payload.impassableRoadsCount < 0 || payload.impassableRoadsCount > 5000) {
    errors.push('impassableRoadsCount must be a non-negative integer <= 5000');
  }

  if (!Array.isArray(payload.atRiskFacilities)) {
    errors.push('atRiskFacilities must be an array of facility names');
  } else {
    if (payload.atRiskFacilities.length > 100) {
      errors.push('atRiskFacilities array cannot exceed 100 entries');
    }
    for (let i = 0; i < payload.atRiskFacilities.length; i++) {
      const fac = payload.atRiskFacilities[i];
      if (typeof fac !== 'string' || fac.length > 250) {
        errors.push(`atRiskFacilities[${i}] must be a string <= 250 chars`);
        break;
      }
    }
  }

  if (errors.length > 0) {
    const err = new Error(`Simulation payload validation failed: ${errors.join('; ')}`);
    err.code = 'INVALID_SIMULATION_PAYLOAD';
    err.details = errors;
    throw err;
  }
}

/**
 * Checks whether a stored simulation record has complete structure or is malformed.
 */
export function validateSimulationRecordIntegrity(record) {
  if (!record || typeof record !== 'object' || Array.isArray(record)) {
    return false;
  }
  // Check critical fields that consumers require
  if (
    typeof record.stormId !== 'string' ||
    typeof record.elapsedSimulationSeconds !== 'number' ||
    typeof record.maxWaterDepthM !== 'number' ||
    typeof record.totalWaterVolumeM3 !== 'number' ||
    typeof record.savedAt !== 'string' ||
    !record.scenarioHash
  ) {
    return false;
  }
  return true;
}

/**
 * Evaluates whether a record is older than the staleness threshold.
 */
export function isRecordStale(record, stalenessThresholdMs = DEFAULT_STALENESS_THRESHOLD_MS) {
  if (!record || !record.savedAt) return true;
  const savedTimestamp = Date.parse(record.savedAt);
  if (Number.isNaN(savedTimestamp)) return true;
  return (Date.now() - savedTimestamp) > stalenessThresholdMs;
}
