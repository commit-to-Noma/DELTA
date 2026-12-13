/**
 * DELTA Shared Incident Workspace State Architecture
 *
 * Single source of truth coordinating:
 * - Packaged Boston Longwood / Muddy River catchment dataset
 * - Selected rainfall profile (NOAA regional benchmark or synthetic stress profile)
 * - Active drainage disruption configuration
 * - Selected intervention plan (Alpha, Beta, Gamma)
 * - Solver-backed multi-scenario evaluation & spatial disruption recalculation
 * - SHA-256 scenario hash binding & stale-result invalidation
 * - Synchronized decision records & staged operational work orders
 * - Workspace stage navigation & map selection state
 *
 * Strict Integrity Guarantee:
 * Changing the rainfall profile or disruption configuration immediately invalidates
 * dependent cached outputs and triggers fresh solver execution. Historical decision
 * records and work orders are preserved and never silently rebound to a
 * different scenario hash.
 */

import React, {
  createContext,
  useContext,
  useState,
  useMemo,
  useEffect,
  useCallback,
  useRef
} from 'react';
import { BostonCatchmentDataset, loadBostonCatchment } from '../data/catchmentLoader';
import catchmentPreset from '../data/sampleCatchmentPreset.json';
import {
  AUTHORITATIVE_STRESS_PROFILES,
  executeMultiScenarioEvaluationAsync,
  MultiScenarioEvaluationResult,
  ScenarioEvaluationProgress,
  StressProfile
} from '../simulation/interventionEngine';
import {
  AUTHORITATIVE_DISRUPTIONS,
  DisruptionScenario,
  executeSpatialDisruptionComparisonAsync,
  SpatialDisruptionComparisonResult
} from '../simulation/disruptionEngine';
import { computeScenarioHash } from '../simulation/decisionBriefingEngine';
import {
  buildCustomCatchmentDataset,
  CustomAction,
  CustomCatchmentPreset,
  CustomSandboxResult,
  executeCustomSandboxAsync,
  validateCustomAction
} from '../simulation/customSandbox';
import {
  getStoredWorkOrders,
  OperationalWorkOrder
} from '../simulation/workOrderEngine';
import { invokeSafe } from '../services/forgeBridge';
import type { CanvasLayerVisibility } from '../components/simulation/GeographicSimulationCanvas';

export type WorkspaceStage =
  | 'intelligence'
  | 'simulation'
  | 'interventions'
  | 'briefing'
  | 'operations'
  | 'issue-panel';

export type PlanId = 'plan-alpha' | 'plan-beta' | 'plan-gamma' | 'plan-custom';

export interface CachedEvaluationEntry {
  configKey: string;
  scenarioHash: string;
  result: MultiScenarioEvaluationResult;
}

export interface CachedDisruptionEntry {
  configKey: string;
  result: SpatialDisruptionComparisonResult;
}

/**
 * Deterministic key identifying the exact rainfall + disruption input configuration.
 */
export function buildScenarioConfigKey(
  profileId: string,
  activeDisruptionIds: string[],
  catchmentId?: string
): string {
  const sorted = Array.from(new Set(activeDisruptionIds)).sort();
  const scenarioKey = `${profileId}::${sorted.join(',') || 'NOMINAL'}`;
  return catchmentId ? `${catchmentId}::${scenarioKey}` : scenarioKey;
}

/**
 * Verifies that a cached evaluation strictly matches the active configuration key.
 */
export function isEvaluationFreshForConfig(
  entry: CachedEvaluationEntry | null | undefined,
  activeConfigKey: string
): boolean {
  return Boolean(entry && entry.configKey === activeConfigKey);
}

/**
 * Returns the decision bound to the exact active scenario hash, without mutating
 * or falsely binding historical decisions from different scenarios.
 */
export function findMatchingDecisionForHash(
  decisions: any[],
  activeScenarioHash: string | null
): any | null {
  if (!activeScenarioHash || !Array.isArray(decisions)) return null;
  const normalized = activeScenarioHash.trim().toUpperCase();
  return (
    decisions.find((d) => {
      const h1 = (d?.scenarioHash || '').toString().trim().toUpperCase();
      const h2 = (d?.canonicalScenario?.briefingScenarioHash || d?.canonicalScenario?.scenarioHash || '')
        .toString()
        .trim()
        .toUpperCase();
      return h1 === normalized || h2 === normalized;
    }) || null
  );
}

/**
 * Returns the work order bound to the exact active scenario hash (and optionally plan).
 */
export function findMatchingWorkOrderForHash(
  workOrders: OperationalWorkOrder[],
  activeScenarioHash: string | null,
  preferredPlanId?: PlanId
): OperationalWorkOrder | null {
  if (!activeScenarioHash || !Array.isArray(workOrders)) return null;
  const normalized = activeScenarioHash.trim().toUpperCase();
  const matching = workOrders.filter(
    (wo) => (wo.supportingSimulationEvidence?.scenarioHash || '').trim().toUpperCase() === normalized
  );
  if (matching.length === 0) return null;
  if (preferredPlanId) {
    const exactPlan = matching.find((wo) => wo.planId === preferredPlanId);
    if (exactPlan) return exactPlan;
  }
  return matching[0];
}

export interface IncidentWorkspaceContextValue {
  // Dynamic authoritative dataset
  dataset: BostonCatchmentDataset;
  activeCatchmentId: string;
  setActiveCatchmentId: (id: string) => void;
  loadCustomCatchmentPreset: (preset: CustomCatchmentPreset) => void;

  // Navigation stage
  activeStage: WorkspaceStage;
  setActiveStage: (stage: WorkspaceStage) => void;

  // Active scenario configuration (single source of truth)
  activeProfileId: string;
  activeProfile: StressProfile;
  setActiveProfileId: (profileId: string) => void;

  activeDisruptionIds: string[];
  activeDisruptions: DisruptionScenario[];
  toggleDisruption: (disruptionId: string) => void;
  setActiveDisruptionIds: (ids: string[]) => void;
  clearAllDisruptions: () => void;

  selectedPlanId: PlanId;
  setSelectedPlanId: (planId: PlanId) => void;

  // Active configuration identity & computation state
  scenarioConfigKey: string;
  activeScenarioHash: string | null;
  isComputingEvaluation: boolean;
  evaluationError: string | null;
  evaluationProgress: ScenarioEvaluationProgress | null;
  evaluationCancelled: boolean;
  evaluationResult: MultiScenarioEvaluationResult | null;
  cancelEvaluation: () => void;
  recomputeActiveScenario: () => void;

  // Spatial disruption comparison synchronized with active profile + disruptions
  isComputingDisruption: boolean;
  disruptionComparison: SpatialDisruptionComparisonResult | null;
  ensureDisruptionComparison: () => void;

  // Governance & Operational Work Orders (preserving historical immutability)
  decisions: any[];
  workOrders: OperationalWorkOrder[];
  activeDecisionForScenario: any | null;
  latestHistoricalDecision: any | null;
  activeWorkOrderForScenario: OperationalWorkOrder | null;
  refreshGovernanceRecords: () => Promise<void>;
  registerNewDecision: (decision: any) => void;

  // Shared Map Layer & Selection State
  canvasLayers: CanvasLayerVisibility;
  toggleCanvasLayer: (layer: keyof CanvasLayerVisibility) => void;
  setCanvasLayers: React.Dispatch<React.SetStateAction<CanvasLayerVisibility>>;
  selectedCell: { row: number; col: number } | null;
  setSelectedCell: (cell: { row: number; col: number } | null) => void;
  selectedRoadId: string | null;
  setSelectedRoadId: (id: string | null) => void;
  selectedFacilityId: string | null;
  setSelectedFacilityId: (id: string | null) => void;
  selectedWorkOrderId: string | null;
  setSelectedWorkOrderId: (id: string | null) => void;
  customActions: CustomAction[];
  addCustomAction: (a: CustomAction) => void;
  removeCustomAction: (id: string) => void;
  undoCustomAction: () => void;
  clearCustomActions: () => void;
  sandboxRainfallScale: number;
  setSandboxRainfallScale: (v: number) => void;
  sandboxResult: CustomSandboxResult | null;
  sandboxError: string | null;
  isComputingSandbox: boolean;
  resetGoldenJourney: () => void;
}

const IncidentWorkspaceContext = createContext<IncidentWorkspaceContextValue | null>(null);

export const IncidentWorkspaceProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [activeCatchmentId, setActiveCatchmentIdState] = useState<string>('boston-longwood');
  const [customCatchmentPreset, setCustomCatchmentPreset] = useState<CustomCatchmentPreset | null>(null);
  
  const dataset = useMemo(() => {
    if (activeCatchmentId === 'boston-longwood') {
      return loadBostonCatchment();
    } else if (activeCatchmentId === 'custom-catchment') {
      if (!customCatchmentPreset) {
        throw new Error('Custom catchment was selected without a validated preset.');
      }
      return buildCustomCatchmentDataset(customCatchmentPreset);
    } else {
      // Convert the sample catchment preset to a BostonCatchmentDataset format
      const preset: any = catchmentPreset;
      return {
        datasetVersion: '1.0.0',
        catchmentId: 'sample-grid',
        catchmentName: 'Sample Demonstration Grid',
        description: 'Screening Preset - Simplified 8x8 catchment for demonstration purposes',
        creationDate: new Date().toISOString(),
        license: {
          topography: 'Public Domain',
          infrastructure: 'Creative Commons Zero',
          syntheticAssumptions: 'For Demonstration Purposes Only'
        },
        attribution: {
          topography: 'Synthetic Grid',
          infrastructure: 'Demonstration Data',
          meteorology: 'Sample Profiles'
        },
        metadata: {
          grid: {
            nx: preset.nx,
            ny: preset.ny,
            dx: preset.dx,
            dy: preset.dy,
            cellAreaM2: preset.dx * preset.dy,
            totalAreaKm2: (preset.nx * preset.dx * preset.ny * preset.dy) / 1000000,
            orientation: 'Row-major (NORTH->SOUTH, WEST->EAST)'
          },
          spatialReference: {
            authoritativeProjectedCRS: preset.crs,
            alternativeProjectedCRS: '',
            geographicCRS: 'EPSG:4326',
            verticalDatum: 'MSL',
            projectionType: 'Universal Transverse Mercator',
            projectedBounds: {
              xmin: 0,
              xmax: preset.nx * preset.dx,
              ymin: 0,
              ymax: preset.ny * preset.dy,
              widthM: preset.nx * preset.dx,
              heightM: preset.ny * preset.dy
            }
          },
          derivedGeographicCorners: {
            northWest: { lat: 0, lon: 0 },
            northEast: { lat: 0, lon: 0 },
            southWest: { lat: 0, lon: 0 },
            southEast: { lat: 0, lon: 0 }
          },
          geographicBoundingEnvelope: {
            south: 0,
            north: 0,
            west: 0,
            east: 0
          },
          elevationStatistics: {
            minElevationM: Math.min(...preset.elevationMatrix.flat()),
            maxElevationM: Math.max(...preset.elevationMatrix.flat()),
            meanElevationM: preset.elevationMatrix.flat().reduce((a: number, b: number) => a + b, 0) / (preset.nx * preset.ny),
            sourceResolutionM: Math.min(preset.dx, preset.dy),
            resamplingMethod: 'Nearest Neighbor'
          }
        },
        elevationMatrix: preset.elevationMatrix,
        criticalFacilities: [],
        criticalRoads: [],
        modelledDrainageInlets: [],
        rainfallProfiles: {
          source: 'Synthetic Benchmark',
          isEvidenceBasedHydrograph: false,
          stormEvents: []
        }
      } as BostonCatchmentDataset;
    }
  }, [activeCatchmentId, customCatchmentPreset]);

  // 1. Operational Journey Stage
  const [activeStage, setActiveStage] = useState<WorkspaceStage>('simulation');

  // 2. Scenario Configuration State (Single Source of Truth)
  const [activeProfileId, setActiveProfileIdState] = useState<string>('reference-noaa-50yr');
  const [activeDisruptionIds, setActiveDisruptionIdsState] = useState<string[]>([
    'disruption-brookline-culvert'
  ]);
  const [selectedPlanId, setSelectedPlanId] = useState<PlanId>('plan-beta');

  // 3. Strictly Keyed Solver Caches (prevents stale cross-scenario reads)
  const evaluationCacheRef = useRef<Map<string, CachedEvaluationEntry>>(new Map());
  const disruptionCacheRef = useRef<Map<string, CachedDisruptionEntry>>(new Map());
  const disruptionInFlightRef = useRef<Set<string>>(new Set());
  const evaluationControllerRef = useRef<AbortController | null>(null);

  const [currentEvaluationEntry, setCurrentEvaluationEntry] = useState<CachedEvaluationEntry | null>(null);
  const lastSyncedEvaluationRef = useRef<MultiScenarioEvaluationResult | null>(null);
  const [isComputingEvaluation, setIsComputingEvaluation] = useState<boolean>(false);
  const [evaluationError, setEvaluationError] = useState<string | null>(null);
  const [evaluationProgress, setEvaluationProgress] = useState<ScenarioEvaluationProgress | null>(null);
  const [evaluationCancelled, setEvaluationCancelled] = useState<boolean>(false);

  const [currentDisruptionEntry, setCurrentDisruptionEntry] = useState<CachedDisruptionEntry | null>(null);
  const [isComputingDisruption, setIsComputingDisruption] = useState<boolean>(false);

  // 4. Governance & Operational Records
  const [decisions, setDecisions] = useState<any[]>([]);
  const [workOrders, setWorkOrders] = useState<OperationalWorkOrder[]>(() => getStoredWorkOrders());

  // 5. Shared Map Layers & Feature Selection
  const [canvasLayers, setCanvasLayers] = useState<CanvasLayerVisibility>({
    satellite: true,
    terrain: false,
    contours: false,
    water: true,
    vectors: true,
    roads: true,
    facilities: true,
    drainage: true,
    workOrders: true,
    adversePonding: true,
    legend: true
  });
  const [selectedCell, setSelectedCell] = useState<{ row: number; col: number } | null>(null);
  const [selectedRoadId, setSelectedRoadId] = useState<string | null>(null);
  const [selectedFacilityId, setSelectedFacilityId] = useState<string | null>(null);
  const [selectedWorkOrderId, setSelectedWorkOrderId] = useState<string | null>(null);
  const [customActions, setCustomActions] = useState<CustomAction[]>([]);
  const [sandboxRainfallScale, setSandboxRainfallScale] = useState<number>(1);
  const [sandboxResult, setSandboxResult] = useState<CustomSandboxResult | null>(null);
  const [sandboxError, setSandboxError] = useState<string | null>(null);
  const [isComputingSandbox, setIsComputingSandbox] = useState<boolean>(false);
  const sandboxKeyRef = useRef<string>('');

  const setActiveCatchmentId = useCallback((catchmentId: string) => {
    setActiveCatchmentIdState(catchmentId);
    if (catchmentId !== 'boston-longwood') {
      setActiveDisruptionIdsState([]);
      setCustomActions([]);
      setSandboxResult(null);
    }
  }, []);

  const loadCustomCatchmentPreset = useCallback((preset: CustomCatchmentPreset) => {
    setCustomCatchmentPreset(preset);
    setActiveCatchmentIdState('custom-catchment');
    setActiveDisruptionIdsState([]);
    setCustomActions([]);
    setSandboxResult(null);
  }, []);

  // Reset solver caches when catchment changes
  useEffect(() => {
    // Clear all caches when catchment changes
    evaluationCacheRef.current.clear();
    disruptionCacheRef.current.clear();
    disruptionInFlightRef.current.clear();
    
    // Reset current evaluation and disruption results
    setCurrentEvaluationEntry(null);
    setCurrentDisruptionEntry(null);
    
    // Reset custom actions
    setCustomActions([]);
    setSandboxResult(null);
    if (activeCatchmentId !== 'boston-longwood') {
      setActiveDisruptionIdsState([]);
    }
  }, [activeCatchmentId]);

  const addCustomAction = useCallback((a: CustomAction) => { const v = validateCustomAction(a); setCustomActions(prev => [...prev.filter(x => x.id !== v.id), v].slice(-12)); }, []);
  const removeCustomAction = useCallback((id: string) => setCustomActions(prev => prev.filter(x => x.id !== id)), []);
  const undoCustomAction = useCallback(() => setCustomActions(prev => prev.slice(0, -1)), []);
  const clearCustomActions = useCallback(() => setCustomActions([]), []);
  const resetGoldenJourney = useCallback(() => {
    setCustomActions([]);
    setSandboxRainfallScale(1);
    setActiveProfileIdState('reference-noaa-50yr');
    setActiveDisruptionIdsState(
      activeCatchmentId === 'boston-longwood' ? ['disruption-brookline-culvert'] : []
    );
    setSelectedPlanId('plan-gamma');
  }, [activeCatchmentId]);

  const activeProfile: StressProfile =
    AUTHORITATIVE_STRESS_PROFILES[activeProfileId] || AUTHORITATIVE_STRESS_PROFILES['reference-noaa-50yr'];

  const activeDisruptions: DisruptionScenario[] = useMemo(
    () =>
      activeDisruptionIds
        .map((id) => AUTHORITATIVE_DISRUPTIONS.find((d) => d.id === id))
        .filter((d): d is DisruptionScenario => Boolean(d)),
    [activeDisruptionIds]
  );

  const scenarioConfigKey = useMemo(
    () => buildScenarioConfigKey(activeProfileId, activeDisruptionIds, dataset.catchmentId),
    [activeProfileId, activeDisruptionIds, dataset.catchmentId]
  );

  // Strict freshness guard: never expose an evaluation that does not match scenarioConfigKey
  const evaluationResult = isEvaluationFreshForConfig(currentEvaluationEntry, scenarioConfigKey)
    ? currentEvaluationEntry!.result
    : null;

  // Auto-sync selectedPlanId to the #1 ranked / recommended plan ONLY when a new evaluationResult arrives
  useEffect(() => {
    if (evaluationResult && evaluationResult !== lastSyncedEvaluationRef.current) {
      lastSyncedEvaluationRef.current = evaluationResult;
      if (evaluationResult.ranking?.recommendedPlanId) {
        setSelectedPlanId((prev) => (prev === 'plan-custom' ? prev : (evaluationResult.ranking.recommendedPlanId as PlanId)));
      }
    }
  }, [evaluationResult, setSelectedPlanId]);

  const activeScenarioHash = isEvaluationFreshForConfig(currentEvaluationEntry, scenarioConfigKey)
    ? currentEvaluationEntry!.scenarioHash
    : null;

  const disruptionComparison =
    currentDisruptionEntry && currentDisruptionEntry.configKey === scenarioConfigKey
      ? currentDisruptionEntry.result
      : null;

  useEffect(() => {
    if (activeStage !== 'simulation' || customActions.length === 0) { if (customActions.length === 0) { setSandboxResult(null); setSandboxError(null); } return; }
    const key = `${scenarioConfigKey}::${sandboxRainfallScale}::${customActions.map(a => `${a.type}:${a.row}:${a.col}:${a.strength}`).join('|')}`;
    if (sandboxKeyRef.current === key && sandboxResult) return;
    sandboxKeyRef.current = key; setIsComputingSandbox(true); setSandboxError(null);
    let cancelled = false;
    void (async () => {
      try {
        const result = await executeCustomSandboxAsync(dataset, activeProfile, activeDisruptionIds, customActions, sandboxRainfallScale);
        if (!cancelled) setSandboxResult(result);
      } catch (error) {
        if (!cancelled) {
          setSandboxResult(null);
          setSandboxError(error instanceof Error ? error.message : String(error));
        }
      } finally {
        if (!cancelled) setIsComputingSandbox(false);
      }
    })();
    return () => { cancelled = true; setIsComputingSandbox(false); };
  }, [activeStage, customActions, sandboxRainfallScale, scenarioConfigKey, dataset, activeProfile, activeDisruptionIds, sandboxResult]);

  // Deterministic solver execution for active profile + disruptions
  const runEvaluationForActiveConfig = useCallback(
    (forceRecompute = false) => {
      const targetKey = buildScenarioConfigKey(activeProfileId, activeDisruptionIds, dataset.catchmentId);

      if (!forceRecompute) {
        const cached = evaluationCacheRef.current.get(targetKey);
        if (cached) {
          evaluationControllerRef.current?.abort();
          evaluationControllerRef.current = null;
          setCurrentEvaluationEntry(cached);
          setIsComputingEvaluation(false);
          setEvaluationError(null);
          setEvaluationProgress(null);
          setEvaluationCancelled(false);
          return;
        }
      }

      evaluationControllerRef.current?.abort();
      const controller = new AbortController();
      evaluationControllerRef.current = controller;
      // Immediately clear stale entry so consumers cannot read mismatched scenario results
      setCurrentEvaluationEntry((prev) => (prev && prev.configKey === targetKey ? prev : null));
      setIsComputingEvaluation(true);
      setEvaluationError(null);
      setEvaluationProgress(null);
      setEvaluationCancelled(false);

      const profile =
        AUTHORITATIVE_STRESS_PROFILES[activeProfileId] || AUTHORITATIVE_STRESS_PROFILES['reference-noaa-50yr'];
      const disruptionIdsCopy = [...activeDisruptionIds];

      let stale = false;
      (async () => {
        try {
          const dtMacro = profile.durationSeconds > 7200 ? 60.0 : 20.0;
          const result = await executeMultiScenarioEvaluationAsync(
            dataset,
            profile,
            profile.rainfallIntensityMmPerHour ?? profile.totalRainfallMm / profile.durationHours,
            dtMacro,
            disruptionIdsCopy,
            { maxSubStepSeconds: 5.0, coarsenFactor: 2 },
            {
              signal: controller.signal,
              onProgress: (progress) => {
                if (!stale && !controller.signal.aborted) setEvaluationProgress(progress);
              }
            }
          );
          if (stale || controller.signal.aborted) return;
          const hash = computeScenarioHash(result);
          const entry: CachedEvaluationEntry = { configKey: targetKey, scenarioHash: hash, result };
          evaluationCacheRef.current.set(targetKey, entry);
          setCurrentEvaluationEntry(entry);
        } catch (err) {
          if (!stale && !controller.signal.aborted) {
            setEvaluationError(err instanceof Error ? err.message : String(err));
          }
        } finally {
          if (!stale && evaluationControllerRef.current === controller) {
            evaluationControllerRef.current = null;
            setIsComputingEvaluation(false);
            setEvaluationProgress(null);
          }
        }
      })();

      return () => {
        stale = true;
        controller.abort();
        if (evaluationControllerRef.current === controller) evaluationControllerRef.current = null;
      };
    },
    [activeProfileId, activeDisruptionIds, dataset]
  );

  const cancelEvaluation = useCallback(() => {
    const controller = evaluationControllerRef.current;
    if (!controller) return;
    controller.abort();
    evaluationControllerRef.current = null;
    setIsComputingEvaluation(false);
    setEvaluationProgress(null);
    setEvaluationCancelled(true);
  }, []);

  // Compute evaluation lazily on stages that need it — never eagerly on initial load,
  // so the Forge project page renders immediately inside its iframe.
  useEffect(() => {
    if (!['interventions', 'briefing', 'operations'].includes(activeStage)) return;
    const cleanup = runEvaluationForActiveConfig(false);
    return () => {
      if (cleanup) cleanup();
    };
  }, [runEvaluationForActiveConfig, activeStage]);

  // Compute spatial disruption comparison (Nominal vs Disrupted) strictly under active profile + disruptions
  const ensureDisruptionComparison = useCallback(() => {
    const targetKey = buildScenarioConfigKey(activeProfileId, activeDisruptionIds, dataset.catchmentId);
    const cached = disruptionCacheRef.current.get(targetKey);
    if (cached) {
      setCurrentDisruptionEntry(cached);
      setIsComputingDisruption(false);
      return;
    }

    if (disruptionInFlightRef.current.has(targetKey)) return;
    disruptionInFlightRef.current.add(targetKey);
    setCurrentDisruptionEntry((prev) => (prev && prev.configKey === targetKey ? prev : null));
    setIsComputingDisruption(true);

    const profile =
      AUTHORITATIVE_STRESS_PROFILES[activeProfileId] || AUTHORITATIVE_STRESS_PROFILES['reference-noaa-50yr'];
    const disruptionIdsCopy = [...activeDisruptionIds];

    (async () => {
      try {
        const dtMacro = profile.durationSeconds > 7200 ? 60.0 : 20.0;
        const result = await executeSpatialDisruptionComparisonAsync(
          dataset,
          disruptionIdsCopy,
          profile,
          dtMacro
        );
        const entry: CachedDisruptionEntry = { configKey: targetKey, result };
        disruptionCacheRef.current.set(targetKey, entry);
        setCurrentDisruptionEntry(entry);
      } finally {
        disruptionInFlightRef.current.delete(targetKey);
        setIsComputingDisruption(false);
      }
    })();
  }, [activeProfileId, activeDisruptionIds, dataset]);

  // Keep disruption comparison synchronized when user is viewing Simulation & Disruption
  useEffect(() => {
    if (activeStage === 'simulation') {
      ensureDisruptionComparison();
    } else {
      // Ensure stale disruption entry is invalidated if config changed while on another stage
      setCurrentDisruptionEntry((prev) => (prev && prev.configKey === scenarioConfigKey ? prev : null));
    }
  }, [activeStage, scenarioConfigKey, ensureDisruptionComparison]);

  // Load & merge Forge KVS + local governance records
  const refreshGovernanceRecords = useCallback(async () => {
    const localWos = getStoredWorkOrders();
    let mergedWos = [...localWos];

    try {
      const woRes: any = await invokeSafe('listWorkOrders');
      if (woRes && woRes.success && Array.isArray(woRes.data)) {
        const forgeWos = woRes.data as OperationalWorkOrder[];
        mergedWos = [...forgeWos];
        for (const loc of localWos) {
          if (!mergedWos.some((m) => m.workOrderId === loc.workOrderId)) {
            mergedWos.push(loc);
          }
        }
      }
    } catch {
      // Standalone browser mode fallback
    }
    setWorkOrders(mergedWos);

    try {
      const decRes: any = await invokeSafe('listDecisions');
      if (decRes && decRes.success && Array.isArray(decRes.decisions)) {
        setDecisions(decRes.decisions);
      } else if (decRes && decRes.success && Array.isArray(decRes.data)) {
        setDecisions(decRes.data);
      }
    } catch {
      // Standalone browser mode fallback
    }
  }, []);

  // Reset governance records when catchment changes
  useEffect(() => {
    // Clear active disruptions when catchment changes to prevent leaks between districts
    setActiveDisruptionIdsState([]);
    refreshGovernanceRecords();
  }, [activeCatchmentId, refreshGovernanceRecords, setActiveDisruptionIdsState]);

  const registerNewDecision = useCallback((decision: any) => {
    if (!decision) return;
    setDecisions((prev) => {
      const id = decision.decisionId || decision.id;
      const filtered = prev.filter((d) => (d.decisionId || d.id) !== id);
      return [decision, ...filtered];
    });
  }, []);

  // Configuration mutation handlers (with explicit invalidation)
  const setActiveProfileId = useCallback((profileId: string) => {
    if (!AUTHORITATIVE_STRESS_PROFILES[profileId]) return;
    setActiveProfileIdState(profileId);
  }, []);

  const setActiveDisruptionIds = useCallback((ids: string[]) => {
    const valid = Array.from(
      new Set(ids.filter((id) => AUTHORITATIVE_DISRUPTIONS.some((d) => d.id === id)))
    ).sort();
    setActiveDisruptionIdsState(valid);
  }, []);

  const toggleDisruption = useCallback((disruptionId: string) => {
    if (!AUTHORITATIVE_DISRUPTIONS.some((d) => d.id === disruptionId)) return;
    setActiveDisruptionIdsState((prev) => {
      if (prev.includes(disruptionId)) {
        return prev.filter((id) => id !== disruptionId);
      }
      return [...prev, disruptionId].sort();
    });
  }, []);

  const clearAllDisruptions = useCallback(() => {
    setActiveDisruptionIdsState([]);
  }, []);

  const toggleCanvasLayer = useCallback((layer: keyof CanvasLayerVisibility) => {
    setCanvasLayers((prev) => ({ ...prev, [layer]: !prev[layer] }));
  }, []);

  const recomputeActiveScenario = useCallback(() => {
    evaluationCacheRef.current.delete(scenarioConfigKey);
    disruptionCacheRef.current.delete(scenarioConfigKey);
    runEvaluationForActiveConfig(true);
    if (activeStage === 'simulation') {
      ensureDisruptionComparison();
    }
  }, [scenarioConfigKey, runEvaluationForActiveConfig, activeStage, ensureDisruptionComparison]);

  const activeDecisionForScenario = useMemo(
    () => findMatchingDecisionForHash(decisions, activeScenarioHash),
    [decisions, activeScenarioHash]
  );

  const latestHistoricalDecision = decisions.length > 0 ? decisions[0] : null;

  const activeWorkOrderForScenario = useMemo(
    () => findMatchingWorkOrderForHash(workOrders, activeScenarioHash, selectedPlanId),
    [workOrders, activeScenarioHash, selectedPlanId]
  );

  const value: IncidentWorkspaceContextValue = {
    dataset,
    activeCatchmentId,
    setActiveCatchmentId,
    loadCustomCatchmentPreset,
    activeStage,
    setActiveStage,
    activeProfileId,
    activeProfile,
    setActiveProfileId,
    activeDisruptionIds,
    activeDisruptions,
    toggleDisruption,
    setActiveDisruptionIds,
    clearAllDisruptions,
    selectedPlanId,
    setSelectedPlanId,
    scenarioConfigKey,
    activeScenarioHash,
    isComputingEvaluation,
    evaluationError,
    evaluationProgress,
    evaluationCancelled,
    evaluationResult,
    cancelEvaluation,
    recomputeActiveScenario,
    isComputingDisruption,
    disruptionComparison,
    ensureDisruptionComparison,
    decisions,
    workOrders,
    activeDecisionForScenario,
    latestHistoricalDecision,
    activeWorkOrderForScenario,
    refreshGovernanceRecords,
    registerNewDecision,
    canvasLayers,
    toggleCanvasLayer,
    setCanvasLayers,
    selectedCell,
    setSelectedCell,
    selectedRoadId,
    setSelectedRoadId,
    selectedFacilityId,
    setSelectedFacilityId,
    selectedWorkOrderId,
    setSelectedWorkOrderId,
    customActions, addCustomAction, removeCustomAction, undoCustomAction, clearCustomActions,
    sandboxRainfallScale, setSandboxRainfallScale, sandboxResult, sandboxError, isComputingSandbox, resetGoldenJourney
  };

  return (
    <IncidentWorkspaceContext.Provider value={value}>
      {children}
    </IncidentWorkspaceContext.Provider>
  );
};

export function useIncidentWorkspace(): IncidentWorkspaceContextValue {
  const ctx = useContext(IncidentWorkspaceContext);
  if (!ctx) {
    throw new Error('useIncidentWorkspace must be used within an IncidentWorkspaceProvider');
  }
  return ctx;
}
