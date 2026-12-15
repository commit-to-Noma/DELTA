/**
 * DELTA Step 1: Simulation and disruption workspace
 *
 * Map-first operational stage unifying:
 * 1. Spatial Disruption Replanning: Toggle real drainage disruptions (Brookline Culvert,
 *    Fenway Choke, Longwood Sump) under the shared active rainfall profile and inspect
 *    genuine 2D solver depth changes, inlet drainage losses, and road screening changes.
 * 2. Live Hydraulic Progression: Step-by-step interactive 2D diffusive-wave playback
 *    under the exact same active rainfall profile and disruption configuration.
 *
 * Every rainfall or disruption change updates shared IncidentWorkspaceContext so
 * the Decide step stays strictly synchronized.
 */

import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  RotateCcw,
  StepForward,
  AlertOctagon,
  ArrowRight,
  RefreshCw,
  Droplets,
  Save,
  ChevronDown,
  ChevronUp,
  Activity,
  CloudRain,
  CheckCircle2,
  Route,
  Hospital
} from 'lucide-react';
import { invokeSafe as invoke } from '../../../services/forgeBridge';
import { createHydraulicConfigFromCatchment } from '../../../data/catchmentLoader';
import sampleCatchmentPreset from '../../../data/sampleCatchmentPreset.json';
import {
  createHydraulicState,
  stepHydraulics,
  SimulationState
} from '../../../simulation/hydraulicSolver';
import { AUTHORITATIVE_DISRUPTIONS, evaluateRoadPassability } from '../../../simulation/disruptionEngine';
import { countImpassableCorridors } from '../../../simulation/impassableCorridors';
import {
  AUTHORITATIVE_STRESS_PROFILES,
  getRainfallRateAtElapsed,
  plainStormLabel
} from '../../../simulation/interventionEngine';
import { StageIntro } from '../../common/StageIntro';
import { useIncidentWorkspace } from '../../../context/IncidentWorkspaceContext';
import {
  GeographicSimulationCanvas,
  CellHoverInfo,
  MapHoverFeature
} from '../../simulation/GeographicSimulationCanvas';
import { CanvasLayerDock } from '../../simulation/CanvasLayerDock';
import { MapLegend } from '../../simulation/MapLegend';
import {
  CustomCatchmentPreset,
  CustomSandboxResult,
  executeCustomSandboxAsync,
  parseCustomCatchmentPreset,
  computeOptimalSandboxPlacements
} from '../../../simulation/customSandbox';

export const FloodSimulationView: React.FC = () => {
  const {
    dataset,
    setActiveCatchmentId,
    setActiveStage,
    activeProfileId,
    activeProfile,
    setActiveProfileId,
    activeDisruptionIds,
    activeDisruptions,
    toggleDisruption,
    clearAllDisruptions,
    disruptionComparison,
    isComputingDisruption,
    ensureDisruptionComparison,
    workOrders,
    canvasLayers,
    toggleCanvasLayer,
    selectedCell,
    setSelectedCell,
    selectedRoadId,
    setSelectedRoadId,
    selectedFacilityId,
    setSelectedFacilityId,
    customActions, addCustomAction, removeCustomAction, undoCustomAction, clearCustomActions,
    sandboxRainfallScale, setSandboxRainfallScale, sandboxResult, sandboxError, isComputingSandbox, resetGoldenJourney
  } = useIncidentWorkspace();
  const [sandboxEnabled, setSandboxEnabled] = useState(false);
  const [showAllSandboxActions, setShowAllSandboxActions] = useState(false);
  const [sandboxTool, setSandboxTool] = useState<'PUMP' | 'BARRIER' | 'BLOCKAGE'>('PUMP');
  const [sandboxStrength, setSandboxStrength] = useState(2);
  const [customPreset, setCustomPreset] = useState<CustomCatchmentPreset | null>(null);
  const [customPresetError, setCustomPresetError] = useState<string | null>(null);
  const [customPresetResult, setCustomPresetResult] = useState<CustomSandboxResult | null>(null);
  const [isRunningCustomPreset, setIsRunningCustomPreset] = useState(false);
  const [isAutoSuggesting, setIsAutoSuggesting] = useState(false);
  const [advancedSandboxOpen, setAdvancedSandboxOpen] = useState(false);
  const [autoSuggestNotice, setAutoSuggestNotice] = useState<string | null>(null);
  const [hoveredFeature, setHoveredFeature] = useState<MapHoverFeature | null>(null);
  const [sandboxPreviewMode, setSandboxPreviewMode] = useState<'with-placements' | 'unmitigated'>('with-placements');
  const customPresetInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleOpenImport = () => {
      (window as any).__deltaOpenCatchmentImport = false;
      setSandboxPreviewMode('with-placements');
      setStageMode('disruption-analysis');
      setAdvancedSandboxOpen(true);
      window.setTimeout(() => {
        customPresetInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        customPresetInputRef.current?.focus();
        customPresetInputRef.current?.click();
      }, 60);
    };
    if ((window as any).__deltaOpenCatchmentImport) {
      handleOpenImport();
    }
    window.addEventListener('delta:open-custom-catchment-import', handleOpenImport);
    return () => window.removeEventListener('delta:open-custom-catchment-import', handleOpenImport);
  }, []);

  const { nx, ny } = dataset.metadata.grid;

  const handleCustomPresetFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const target = event.currentTarget;
    const file = target.files?.[0];
    if (!file) return;
    try {
      if (file.size > 2 * 1024 * 1024) throw new Error('Invalid catchment preset: file exceeds the 2 MB import limit.');
      const preset = parseCustomCatchmentPreset(JSON.parse(await file.text()));
      setActiveCatchmentId('sample-grid');
      setCustomPreset(preset);
      setCustomPresetResult(null);
      setCustomPresetError(null);
      setSandboxEnabled(false);
      clearCustomActions();
    } catch (error) {
      setCustomPreset(null);
      setCustomPresetResult(null);
      setCustomPresetError(error instanceof Error ? error.message : 'Unable to read the catchment preset.');
      setSandboxEnabled(false);
      clearCustomActions();
    } finally {
      target.value = '';
    }
  };

  const loadSamplePreset = () => {
    try {
      setActiveCatchmentId('sample-grid');
      setCustomPreset(parseCustomCatchmentPreset(sampleCatchmentPreset));
      setCustomPresetResult(null);
      setCustomPresetError(null);
      setSandboxEnabled(false);
      clearCustomActions();
    } catch (error) {
      setCustomPreset(null);
      setCustomPresetResult(null);
      setCustomPresetError(error instanceof Error ? error.message : 'Unable to load the sample catchment preset.');
    }
  };

  const runCustomPreset = async () => {
    if (!customPreset || customPresetError) return;
    setIsRunningCustomPreset(true);
    setCustomPresetError(null);
    try {
      const result = await executeCustomSandboxAsync(customPreset, activeProfile, [], [], sandboxRainfallScale);
      setCustomPresetResult(result);
    } catch (error) {
      setCustomPresetResult(null);
      setCustomPresetError(error instanceof Error ? error.message : 'Custom catchment solver failed.');
    } finally {
      setIsRunningCustomPreset(false);
    }
  };

  const resetCustomPreset = () => {
    setActiveCatchmentId('boston-longwood');
    setCustomPreset(null);
    setCustomPresetResult(null);
    setCustomPresetError(null);
    setSandboxEnabled(false);
    clearCustomActions();
  };

  const handleAutoSuggest = async () => {
    if (isAutoSuggesting) return;
    
    setIsAutoSuggesting(true);
    try {
      // Get the current water depth based on the current simulation state (fallback to Peak Disrupted Surface if playback is still dry)
      const liveDepth = simStateRef.current.waterDepth;
      let livePeak = 0;
      for (let i = 0; i < liveDepth.length; i++) {
        if (liveDepth[i] > livePeak) livePeak = liveDepth[i];
      }
      const currentWaterDepth =
        stageMode === 'live-playback' && livePeak > 0.02
          ? liveDepth
          : disruptionComparison?.disrupted.waterDepth ?? new Float64Array(nx * ny);
      
      // Compute optimal placements
      const optimalPlacements = computeOptimalSandboxPlacements(
        dataset,
        currentWaterDepth,
        activeDisruptions
      );
      
      // Clear existing custom actions
      clearCustomActions();
      
      // Add the suggested protective placements
      for (const placement of optimalPlacements) {
        addCustomAction(placement);
      }
      
      setSandboxPreviewMode('with-placements');
      setStageMode('disruption-analysis');
      setAdvancedSandboxOpen(true);
      if (optimalPlacements.length > 0) {
        const summary = optimalPlacements
          .map((p) => `${p.type === 'PUMP' ? 'Mobile Pump' : 'Flood Barrier'} [${p.row}, ${p.col}]`)
          .join(' + ');
        setAutoSuggestNotice(`Auto-Suggested protective mitigations: ${summary}`);
      } else {
        setAutoSuggestNotice('No flooded cells above threshold yet. Run the storm or enable a drain blockage first.');
      }
    } catch (error) {
      console.error('Auto-suggest failed:', error);
    } finally {
      setIsAutoSuggesting(false);
    }
  };

  // Simulation sub-mode: spatial disruption analysis vs. live step-by-step progression
  const [stageMode, setStageMode] = useState<'disruption-analysis' | 'live-playback'>('disruption-analysis');
  const [mapDisplayMode, setMapDisplayMode] = useState<'standard' | 'delta'>('standard');
  const [hoveredCell, setHoveredCell] = useState<CellHoverInfo | null>(null);
  const [clickedCell, setClickedCell] = useState<CellHoverInfo | null>(null);
  const [showEngineeringDrawer, setShowEngineeringDrawer] = useState<boolean>(false);

  // Live Progression Playback State (strictly bound to activeProfile + activeDisruptionIds)
  const liveHydraulicConfig = useMemo(() => {
    const cfg = createHydraulicConfigFromCatchment(dataset, {
      manningN: 0.025,
      defaultInfiltrationMmPerHour: 2.0,
      openBoundaries: 'muddy_river_outlet'
    });
    if (cfg.drainageInlets && activeDisruptions.length > 0) {
      cfg.drainageInlets = cfg.drainageInlets.map((inlet) => {
        const matched = activeDisruptions.find(
          (d) => d.gridCell[0] * nx + d.gridCell[1] === inlet.index || d.targetInletId === inlet.inletId
        );
        return matched ? { ...inlet, blockageRatio: matched.blockageRatio } : { ...inlet };
      });
    }
    return cfg;
  }, [dataset, activeDisruptions, nx]);

  const [simState, setSimState] = useState<SimulationState>(() => createHydraulicState(liveHydraulicConfig));
  const simStateRef = useRef<SimulationState>(simState);

  // Render decoupling: solver advances in refs; canvas polls liveDepthRef, HUD state updates ~6 Hz.
  const liveDepthRef = useRef<Float64Array>(simState.waterDepth);
  const hudRef = useRef({ elapsed: 0, peak: 0, rate: 0, storage: 0, rain: 0, drainage: 0, infiltration: 0, outflow: 0, initialStorage: 0, relError: 0 });
  const [hud, setHud] = useState(hudRef.current);
  const lastHudAtRef = useRef(0);
  const hoverAtRef = useRef(0);
  const hoverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const syncHud = useCallback((state: SimulationState, force = false) => {
    const now = performance.now(); if (!force && now - lastHudAtRef.current < 160) return; lastHudAtRef.current = now;
    let peak = 0; for (let i = 0; i < state.waterDepth.length; i++) if (state.waterDepth[i] > peak) peak = state.waterDepth[i];
    hudRef.current = { elapsed: state.totalTimeSeconds, peak, rate: getRainfallRateAtElapsed(activeProfile, state.totalTimeSeconds), storage: state.accounting.currentStorageM3, rain: state.accounting.cumulativeRainfallM3, drainage: state.accounting.cumulativeDrainageM3, infiltration: state.accounting.cumulativeInfiltrationM3, outflow: state.accounting.cumulativeBoundaryOutflowM3, initialStorage: state.accounting.initialStorageM3, relError: state.accounting.relativeError };
    setHud(hudRef.current);
  }, [activeProfile]);
  const handleHoverThrottled = useCallback((info: CellHoverInfo | null) => {
    const now = Date.now(); if (now - hoverAtRef.current >= 100) { hoverAtRef.current = now; setHoveredCell(info); return; }
    if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current); hoverTimerRef.current = setTimeout(() => setHoveredCell(info), 100);
  }, []);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(1);
  const [saveTelemetryStatus, setSaveTelemetryStatus] = useState<string | null>(null);

  // Reset live playback cleanly whenever active profile or disruption configuration changes
  useEffect(() => {
    setIsPlaying(false);
    const fresh = createHydraulicState(liveHydraulicConfig);
    setSimState(fresh);
    simStateRef.current = fresh; liveDepthRef.current = fresh.waterDepth; syncHud(fresh, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveHydraulicConfig, activeProfileId]);

  // Ensure spatial disruption comparison is computed
  useEffect(() => {
    ensureDisruptionComparison();
  }, [ensureDisruptionComparison]);

  // Auto-persist initial Step 1 baseline snapshot to Forge KVS once per session so Rovo works immediately on fresh sites
  const autoSeededKvsRef = useRef<boolean>(false);
  useEffect(() => {
    if (autoSeededKvsRef.current || !disruptionComparison) return;
    autoSeededKvsRef.current = true;
    const activeDepth = disruptionComparison.disrupted.waterDepth;
    let peak = 0;
    for (let i = 0; i < activeDepth.length; i++) {
      if (activeDepth[i] > peak) peak = activeDepth[i];
    }
    const atRiskFacilities = disruptionComparison.disrupted.hospitals
      .filter((h) => h.status !== 'ACCESSIBLE')
      .map((h) => h.name);
    invoke('saveSimulationSnapshot', {
      profileId: activeProfile.id,
      activeDisruptionIds,
      elapsedSeconds: activeProfile.durationSeconds,
      peakDepthM: Math.round(peak * 1000) / 1000,
      atRiskFacilities,
      impassableRoadsCount: countImpassableCorridors(evaluateRoadPassability(dataset, activeDepth)),
      currentStorageM3: disruptionComparison.disrupted.currentStorageM3,
      totalDrainedM3: disruptionComparison.disrupted.cumulativeDrainageM3,
      totalWaterVolumeM3: disruptionComparison.disrupted.currentStorageM3 + disruptionComparison.disrupted.cumulativeDrainageM3,
      sector: 'Boston Longwood Medical Area & Muddy River Catchment (EPSG:26986)',
      stormDepthMm: activeProfile.totalRainfallMm,
      durationHours: activeProfile.durationHours,
      cellResolutionM: dataset.metadata.grid.dx,
      cellSpacingXM: dataset.metadata.grid.dx,
      cellSpacingYM: dataset.metadata.grid.dy
    }).catch(() => { /* non-fatal outside Forge */ });
  }, [activeDisruptionIds, activeProfile, dataset, disruptionComparison]);

  const advanceSimulation = useCallback(
    (steps: number = 1) => {
      let state = simStateRef.current;
      for (let i = 0; i < steps; i++) {
        if (state.totalTimeSeconds >= activeProfile.durationSeconds) {
          setIsPlaying(false);
          break;
        }
        const rate = getRainfallRateAtElapsed(activeProfile, state.totalTimeSeconds);
        state = stepHydraulics(state, {
          dtMacroSeconds: 30.0,
          rainfallRateMmPerHour: rate
        });
      }
      simStateRef.current = state; liveDepthRef.current = state.waterDepth; syncHud(state);
    },
    [activeProfile, syncHud]
  );

  useEffect(() => {
    if (!isPlaying || stageMode !== 'live-playback') return;
    let cancelled = false;
    let timerId: ReturnType<typeof setTimeout> | null = null;
    const stepsPerTick = playbackSpeed === 20 ? 4 : playbackSpeed === 5 ? 2 : 1;
    const runTick = () => {
      if (cancelled) return;
      advanceSimulation(stepsPerTick);
      if (!cancelled) {
        timerId = setTimeout(runTick, 40);
      }
    };
    timerId = setTimeout(runTick, 40);
    return () => {
      cancelled = true;
      if (timerId !== null) clearTimeout(timerId);
    };
  }, [isPlaying, stageMode, playbackSpeed, advanceSimulation]);

  const handleResetPlayback = () => {
    setIsPlaying(false);
    setClickedCell(null);
    setHoveredCell(null);
    const fresh = createHydraulicState(liveHydraulicConfig);
    setSimState(fresh); simStateRef.current = fresh; liveDepthRef.current = fresh.waterDepth; syncHud(fresh, true);
  };

  const handleSaveSnapshot = async () => {
    if (stageMode === 'live-playback') syncHud(simStateRef.current, true);
    setSaveTelemetryStatus('Saving...');
    try {
      const activeDepth =
        stageMode === 'disruption-analysis' && disruptionComparison
          ? disruptionComparison.disrupted.waterDepth
          : stageMode === 'live-playback'
            ? simStateRef.current.waterDepth
            : simState.waterDepth;
      let peak = 0;
      for (let i = 0; i < activeDepth.length; i++) {
        if (activeDepth[i] > peak) peak = activeDepth[i];
      }
      const atRiskFacilities = disruptionComparison
        ? disruptionComparison.disrupted.hospitals
            .filter((h) => h.status !== 'ACCESSIBLE')
            .map((h) => h.name)
        : (dataset.criticalFacilities || [])
            .filter((f) => {
              const [r, c] = f.gridCell;
              const idx = r * nx + c;
              return idx >= 0 && idx < activeDepth.length && activeDepth[idx] >= 0.15;
            })
            .map((f) => f.name);
      const res: any = await invoke('saveSimulationSnapshot', {
        profileId: activeProfile.id,
        activeDisruptionIds,
        elapsedSeconds:
          stageMode === 'disruption-analysis' ? activeProfile.durationSeconds : simStateRef.current.totalTimeSeconds,
        peakDepthM: Math.round(peak * 1000) / 1000,
        atRiskFacilities,
        impassableRoadsCount: countImpassableCorridors(evaluateRoadPassability(dataset, activeDepth)),
        currentStorageM3: stageMode === 'disruption-analysis' && disruptionComparison
          ? disruptionComparison.disrupted.currentStorageM3
          : Math.round(simStateRef.current.accounting.currentStorageM3),
        totalDrainedM3: stageMode === 'disruption-analysis' && disruptionComparison
          ? disruptionComparison.disrupted.cumulativeDrainageM3
          : Math.round(simStateRef.current.accounting.cumulativeDrainageM3),
        totalWaterVolumeM3: stageMode === 'disruption-analysis' && disruptionComparison
          ? disruptionComparison.disrupted.currentStorageM3 + disruptionComparison.disrupted.cumulativeDrainageM3
          : Math.round(simStateRef.current.accounting.cumulativeRainfallM3),
        sector: 'Boston Longwood Medical Area & Muddy River Catchment (EPSG:26986)',
        stormDepthMm: activeProfile.totalRainfallMm,
        durationHours: activeProfile.durationHours,
        cellResolutionM: dataset.metadata.grid.dx,
        cellSpacingXM: dataset.metadata.grid.dx,
        cellSpacingYM: dataset.metadata.grid.dy,
        gridDimensions: '64x64',
        infiltrationRateMmPerHour: 2,
        manningN: 0.025,
        timestamp: new Date().toISOString(),
        // Include water balance accounting data for live-playback mode validation
        ...(stageMode === 'live-playback' && {
          initialStorageM3: Math.round(simStateRef.current.accounting.initialStorageM3),
          cumulativeInfiltrationM3: Math.round(simStateRef.current.accounting.cumulativeInfiltrationM3),
          cumulativeBoundaryOutflowM3: Math.round(simStateRef.current.accounting.cumulativeBoundaryOutflowM3),
          massBalanceErrorM3: Math.round(simStateRef.current.accounting.massBalanceErrorM3 * 100) / 100
        })
      });
      setSaveTelemetryStatus(res?.success ? 'Snapshot saved: now live for Rovo & Jira Issue Panels' : (res as any)?.error?.message || 'Snapshot save failed');
    } catch (err: any) {
      setSaveTelemetryStatus(err?.message || 'Snapshot save failed');
    }
    setTimeout(() => setSaveTelemetryStatus(null), 2500);
  };

  // Water arrays bound to the canvas
  const zeroDepth = useMemo(() => new Float64Array(nx * ny), [nx, ny]);
  const hasCustomActions = Boolean(customActions.length);
  const blockedInletIds = useMemo(
    () => activeDisruptions.map((d) => d.targetInletId),
    [activeDisruptions]
  );
  const canvasWaterDepth =
    hasCustomActions && !customPreset && sandboxResult
      ? sandboxPreviewMode === 'with-placements'
        ? sandboxResult.custom.waterDepth
        : sandboxResult.baseline.waterDepth
      : stageMode === 'disruption-analysis'
      ? disruptionComparison?.disrupted.waterDepth ?? zeroDepth
      : simStateRef.current.waterDepth;

  // In Disruption Analysis Delta mode, pass nominal unobstructed depth as baseline:
  // delta = h_nominal - h_disrupted -> negative values show water depth INCREASE caused by disruption!
  const isSandboxWithPlacements =
    hasCustomActions && !customPreset && !!sandboxResult && sandboxPreviewMode === 'with-placements';
  const canvasBaselineDepth =
    isSandboxWithPlacements && sandboxResult
      ? sandboxResult.baseline.waterDepth
      : stageMode === 'disruption-analysis' && disruptionComparison
      ? disruptionComparison.nominal.waterDepth
      : null;

  const hospitalScreeningById = useMemo(() => {
    if (isSandboxWithPlacements || stageMode !== 'disruption-analysis' || !disruptionComparison?.disrupted?.hospitals) {
      return null;
    }
    const map: Record<string, { status: string; maxAccessDepthM: number; blockedArteries?: string[] }> = {};
    for (const h of disruptionComparison.disrupted.hospitals) {
      const routes = h.accessRoutesStatus || [];
      const maxAccessDepthM = routes.reduce((m, r) => Math.max(m, r.maxDepthM || 0), 0);
      map[h.name] = {
        status: h.status,
        maxAccessDepthM,
        blockedArteries: routes
          .filter((r) => r.status === 'IMPASSABLE')
          .map((r) => r.roadName)
      };
    }
    return map;
  }, [disruptionComparison, isSandboxWithPlacements, stageMode]);

  const effectiveCanvasViewMode: 'standard' | 'delta' =
    stageMode === 'disruption-analysis' ? mapDisplayMode : 'standard';

  const inspectorCell = hoveredCell || clickedCell;

  // Compute live peak depth & cell location when in playback mode
  const livePeakDepthM = hud.peak;
  const currentLiveRate = hud.rate;

  const peakCellInfo = useMemo(() => {
    if (livePeakDepthM <= 0 || !canvasWaterDepth || canvasWaterDepth.length === 0) return null;
    let maxIdx = 0;
    let maxVal = -1;
    for (let i = 0; i < canvasWaterDepth.length; i++) {
      if (canvasWaterDepth[i] > maxVal) {
        maxVal = canvasWaterDepth[i];
        maxIdx = i;
      }
    }
    if (maxVal <= 0) return null;
    const row = Math.floor(maxIdx / nx);
    const col = maxIdx % nx;
    const elevM = dataset.elevationMatrix[row]?.[col];
    return { row, col, elevM };
  }, [livePeakDepthM, canvasWaterDepth, nx, dataset]);

  const domainSummaryLabel = useMemo(() => {
    const g = dataset.metadata.grid;
    const areaKm2 = ((g.nx * g.ny * g.dx * g.dy) / 1e6).toFixed(2);
    return `Domain: ${areaKm2} km² (${g.nx}×${g.ny} @ ${g.dx} m × ${g.dy} m) · Initial = 0 m³ · Boundary Inflow = 0 m³`;
  }, [dataset]);

  return (
    <div className="flex flex-col gap-3 h-full font-sans">
      <StageIntro subtitle="Enter the active rainfall forecast and any field-reported drain blockages. DELTA simulates where water pools so you can compare plans in Step 2." />

      {/* Balanced 2-Column Command Layout (7 / 12 Tight Square Map + 5 / 12 Incident Inputs & Telemetry) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3 flex-1 min-h-0">
        {/* Left: Playback, Aspect-Matched Map, Legend & 1-Click Auto-Suggest */}
        <div className="xl:col-span-7 flex flex-col gap-2 bg-onyx-900 border border-onyx-800 rounded p-2.5">
          {/* Playback controls for Step 1 */}
          <div className="bg-onyx-950/70 border border-emerald-800/50 rounded px-2.5 py-1.5 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (!isPlaying && simStateRef.current.totalTimeSeconds >= activeProfile.durationSeconds) {
                  const fresh = createHydraulicState(liveHydraulicConfig);
                  setSimState(fresh);
                  simStateRef.current = fresh;
                  liveDepthRef.current = fresh.waterDepth;
                  syncHud(fresh, true);
                }
                setStageMode('live-playback');
                setIsPlaying((p) => !p);
              }}
              className={`px-3 py-1 rounded text-xs font-mono font-bold text-white ${isPlaying ? 'bg-amber-600 hover:bg-amber-500' : 'bg-emerald-700 hover:bg-emerald-600'}`}
            >
              {isPlaying ? '⏸ Pause' : '▶ Run Simulation'}
            </button>
            <div className="flex items-center gap-1" role="group" aria-label="Simulation speed">
              <button type="button" aria-pressed={playbackSpeed === 1} onClick={() => setPlaybackSpeed(1)} className={`px-2 py-1 rounded text-xs font-mono font-bold ${playbackSpeed === 1 ? 'bg-cyan-700 text-white' : 'bg-onyx-950 text-storm-300 border border-onyx-700'}`}>1×</button>
              <button type="button" aria-pressed={playbackSpeed === 5} onClick={() => setPlaybackSpeed(5)} className={`px-2 py-1 rounded text-xs font-mono font-bold ${playbackSpeed === 5 ? 'bg-cyan-700 text-white' : 'bg-onyx-950 text-storm-300 border border-onyx-700'}`}>5×</button>
              <button type="button" aria-pressed={playbackSpeed === 20} onClick={() => setPlaybackSpeed(20)} className={`px-2 py-1 rounded text-xs font-mono font-bold ${playbackSpeed === 20 ? 'bg-cyan-700 text-white' : 'bg-onyx-950 text-storm-300 border border-onyx-700'}`}>20×</button>
            </div>
            <button type="button" onClick={handleResetPlayback} className="inline-flex items-center gap-1 px-2 py-1 rounded bg-onyx-950 hover:bg-onyx-800 border border-onyx-600 text-xs font-mono font-bold text-storm-100"><RotateCcw className="w-3 h-3" />Reset</button>
            <div className="flex items-center gap-2 flex-1 min-w-[180px]">
              <div className="w-20 sm:w-28 h-1.5 bg-onyx-950 border border-onyx-700 rounded-full overflow-hidden shrink-0" aria-hidden="true">
                <div
                  className="h-full bg-cyan-400 transition-all duration-150"
                  style={{ width: `${Math.min(100, (hud.elapsed / Math.max(1, activeProfile.durationSeconds)) * 100)}%` }}
                />
              </div>
              <span className="text-[10px] font-mono text-cyan-300">
                T+{Math.round(hud.elapsed / 60)}m / {Math.round(activeProfile.durationSeconds / 60)}m · {currentLiveRate.toFixed(1)} mm/h · Peak {(livePeakDepthM * 100).toFixed(1)} cm
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <CanvasLayerDock
              activeLayers={canvasLayers}
              onToggleLayer={toggleCanvasLayer}
              compact
            />

            {stageMode === 'disruption-analysis' ? (
              <div className="inline-flex bg-onyx-950 border border-onyx-800 rounded p-0.5 text-[10px] font-mono">
                <button
                  type="button"
                  onClick={() => setMapDisplayMode('standard')}
                  className={`px-2 py-0.5 rounded ${
                    mapDisplayMode === 'standard'
                      ? 'bg-cyan-950/90 text-cyan-200 font-bold border border-cyan-700/60'
                      : 'text-storm-300 hover:text-storm-200'
                  }`}
                >
                  Flood Depth
                </button>
                <button
                  type="button"
                  onClick={() => setMapDisplayMode('delta')}
                  className={`px-2 py-0.5 rounded ${
                    mapDisplayMode === 'delta'
                      ? 'bg-amber-950/90 text-amber-200 font-bold border border-amber-700/60'
                      : 'text-storm-300 hover:text-storm-200'
                  }`}
                >
                  Nominal vs Disrupted Δh
                </button>
              </div>
            ) : (
              /* Compact Live Playback Status & Step Control */
              <div className="flex items-center gap-2 bg-onyx-950 border border-onyx-800 rounded px-2.5 py-1 text-[10px] font-mono">
                <button
                  type="button"
                  onClick={() => { advanceSimulation(1); syncHud(simStateRef.current, true); }}
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-onyx-800 hover:bg-onyx-700 text-storm-200"
                  title="Step +60s"
                >
                  <StepForward className="w-3 h-3" />
                  <span>+1m</span>
                </button>
                <span className="text-cyan-300">T+{Math.round(hud.elapsed / 60)}m / {Math.round(activeProfile.durationSeconds / 60)}m</span>
                <span className="text-storm-300">· {currentLiveRate.toFixed(1)} mm/h</span>
              </div>
            )}
          </div>

          {/* Non-overlapping Placement Mode & Sandbox Status Bar above map */}
          {(sandboxEnabled && !customPreset && !customPresetError) || (hasCustomActions && !customPreset) ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              {hasCustomActions && !customPreset && (
                <div
                  data-testid="sandbox-active-chip"
                  className="inline-flex items-center gap-2 bg-onyx-950 border border-cyan-700/70 rounded px-2.5 py-1 text-[10px] font-mono text-cyan-200"
                >
                  <span>What-If Sandbox ({customActions.length})</span>
                  <button
                    type="button"
                    onClick={() => {
                      clearCustomActions();
                      setAutoSuggestNotice(null);
                    }}
                    className="text-amber-300 hover:text-white font-bold underline"
                  >
                    Clear
                  </button>
                </div>
              )}
              {sandboxEnabled && !customPreset && !customPresetError && (
                <div
                  data-testid="placement-mode-banner"
                  className="inline-flex items-center gap-2.5 bg-cyan-950 border border-cyan-400 rounded-full px-3 py-1 text-[11px] font-mono text-white shadow-sm"
                >
                  <span className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse" />
                  <span>PLACEMENT MODE ON · Click map to place {sandboxTool}</span>
                  <button
                    type="button"
                    onClick={() => setSandboxEnabled(false)}
                    className="px-2 py-0.5 rounded-full bg-cyan-600 hover:bg-cyan-500 text-white font-bold text-[10px]"
                  >
                    Done Placing
                  </button>
                </div>
              )}
            </div>
          ) : null}

          {/* Crisp 1-line Scenario Baseline/Disruption Banner */}
          <div
            data-testid="step1-scenario-banner"
            className={`px-2.5 py-1 rounded border text-[10px] font-mono font-bold tracking-wider uppercase flex flex-wrap items-center justify-between gap-2 ${
              activeDisruptionIds.length > 0
                ? 'bg-safety-orange/15 border-safety-orange/50 text-orange-200'
                : 'bg-cyan-950/50 border-cyan-800/60 text-cyan-200'
            }`}
          >
            <span>
              SIMULATED {plainStormLabel(activeProfile).toUpperCase()} ·{' '}
              {activeDisruptionIds.length === 0
                ? 'ALL DRAINS OPEN (BASELINE)'
                : `${activeDisruptionIds.length} BLOCKED DRAIN${activeDisruptionIds.length === 1 ? '' : 'S'}`}
            </span>
            <span className="text-[10px] font-mono text-cyan-200 shrink-0">
              {stageMode === 'live-playback' || nx < 64
                ? `25m native · ${nx}×${ny}`
                : `50m solve · ${nx}×${ny} display`}
            </span>
          </div>

          {/* 1-Click Auto-Suggest Strip directly above the map canvas */}
          <div className="bg-onyx-950/80 border border-cyan-800/50 rounded px-2.5 py-1.5 space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-[11px] text-storm-200 leading-snug">
                <span className="font-mono font-bold text-cyan-300 uppercase">Combined Plan: </span>
                Builds a Pump + Barrier mix for Step 2 comparison.
              </div>
              <button
                type="button"
                onClick={handleAutoSuggest}
                disabled={isAutoSuggesting || isComputingDisruption || !disruptionComparison || Boolean(customPreset || customPresetError)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-mono font-bold transition-colors disabled:opacity-50 shrink-0 ${
                  isAutoSuggesting
                    ? 'bg-onyx-800 text-storm-200 cursor-not-allowed'
                    : 'bg-cyan-700 hover:bg-cyan-600 text-white'
                }`}
              >
                <RefreshCw className={`w-3 h-3 ${isAutoSuggesting ? 'animate-spin' : ''}`} />
                <span>{isAutoSuggesting ? 'Computing...' : 'Auto-Suggest Optimal Placement'}</span>
              </button>
            </div>
            {hasCustomActions && !customPreset && sandboxResult && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-onyx-800/80 text-[11px] font-mono">
                <span className="text-emerald-300 font-bold">
                  Before → After: {sandboxResult.baseline.currentStorageM3.toLocaleString()} m³ → {sandboxResult.custom.currentStorageM3.toLocaleString()} m³ ({sandboxResult.delta.avoidedVolumeM3 >= 0 ? '-' : '+'}{Math.abs(sandboxResult.delta.avoidedVolumeM3).toLocaleString()} m³ avoided)
                </span>
                <div className="inline-flex bg-onyx-900 border border-onyx-700 rounded p-0.5 text-[10px]">
                  <button
                    type="button"
                    onClick={() => setSandboxPreviewMode('unmitigated')}
                    className={`px-2 py-0.5 rounded transition-colors ${
                      sandboxPreviewMode === 'unmitigated'
                        ? 'bg-amber-900/70 text-amber-200 font-bold'
                        : 'text-storm-300 hover:text-white'
                    }`}
                  >
                    Unmitigated
                  </button>
                  <button
                    type="button"
                    onClick={() => setSandboxPreviewMode('with-placements')}
                    className={`px-2 py-0.5 rounded transition-colors ${
                      sandboxPreviewMode === 'with-placements'
                        ? 'bg-cyan-800 text-white font-bold'
                        : 'text-storm-300 hover:text-white'
                    }`}
                  >
                    With Placements
                  </button>
                </div>
                {sandboxPreviewMode === 'with-placements' && (
                  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-emerald-950/70 border border-emerald-500/60 text-[10px] text-emerald-200 font-semibold">
                    <span className="w-2 h-2 rounded-sm bg-emerald-400 inline-block" />
                    Green/Cyan = Floodwater Removed by Placements
                  </span>
                )}
              </div>
            )}
          </div>
          {autoSuggestNotice && (
            <div className="text-[11px] font-mono text-cyan-200 bg-cyan-950/40 border border-cyan-800/60 rounded px-2.5 py-1.5" role="status">
              {autoSuggestNotice}
              {sandboxResult ? ` · ${sandboxResult.summary}` : ''}
            </div>
          )}

          {/* Aspect-Matched Square Geospatial Canvas (no wide black side gutters) */}
          <div className="relative w-full aspect-square max-h-[600px] mx-auto bg-onyx-950 rounded border border-onyx-800 overflow-hidden">
            {stageMode === 'disruption-analysis' && isComputingDisruption && (
              <div className="absolute inset-0 z-20 bg-onyx-950/75 flex items-center justify-center">
                <div className="bg-onyx-900 border border-onyx-700 rounded px-4 py-3 flex items-center gap-2.5 text-xs font-mono text-cyan-300">
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Recalculating 2D hydraulic solver…</span>
                </div>
              </div>
            )}

            <GeographicSimulationCanvas
              dataset={dataset}
              waterDepth={canvasWaterDepth}
              baselineWaterDepth={canvasBaselineDepth}
              highlightDrawdown={isSandboxWithPlacements}
              hospitalScreeningOverrides={hospitalScreeningById}
              viewMode={effectiveCanvasViewMode}
              activeLayers={canvasLayers}
              blockedInletIds={blockedInletIds}
              selectedCell={selectedCell}
              selectedRoadId={selectedRoadId}
              selectedFacilityId={selectedFacilityId}
              stagedWorkOrders={hasCustomActions ? [] : workOrders}
              customActions={customActions}
              waterDepthRef={stageMode === 'live-playback' ? liveDepthRef : undefined}
              onCellHover={handleHoverThrottled}
              onHoverFeature={setHoveredFeature}
              clickAnywhere={sandboxEnabled}
              onCellClick={(info) => {
                setClickedCell(info);
                setSelectedCell({ row: info.row, col: info.col });
                if (sandboxEnabled && !customPreset && !customPresetError) addCustomAction({ id: `custom-${sandboxTool.toLowerCase()}-${info.row}-${info.col}`, row: info.row, col: info.col, type: sandboxTool, strength: sandboxStrength });
              }}
              onSelectFacility={(fac) => setSelectedFacilityId(fac ? fac.facilityId : null)}
              onSelectRoad={(road) => setSelectedRoadId(road ? road.roadId : null)}
            />
          </div>

          {/* Dedicated Cell Telemetry Bar below Map (never overlaps zoom hint) */}
          <div className="bg-onyx-950 border border-onyx-800 rounded px-2.5 py-1.5 text-[10px] font-mono text-storm-200">
            {inspectorCell ? (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
                <span className="text-safety-orange font-bold">
                  [{inspectorCell.row}, {inspectorCell.col}]
                </span>
                <span>Elev: {inspectorCell.elevationM.toFixed(2)}m</span>
                <span className="text-cyan-300 font-semibold">
                  Depth: {(inspectorCell.waterDepthM * 100).toFixed(1)} cm
                </span>
                {stageMode === 'disruption-analysis' && inspectorCell.deltaWaterDepthM !== undefined && (
                  <span
                    className={
                      inspectorCell.deltaWaterDepthM < -0.005
                        ? 'text-amber-300 font-bold'
                        : inspectorCell.deltaWaterDepthM > 0.005
                        ? 'text-emerald-300 font-bold'
                        : 'text-storm-300'
                    }
                  >
                    {inspectorCell.deltaWaterDepthM < -0.005
                      ? `Disruption Rise: +${(Math.abs(inspectorCell.deltaWaterDepthM) * 100).toFixed(1)} cm`
                      : inspectorCell.deltaWaterDepthM > 0.005
                      ? `Drawdown: -${(inspectorCell.deltaWaterDepthM * 100).toFixed(1)} cm`
                      : 'Δ 0.0 cm'}
                  </span>
                )}
                {inspectorCell.roadName && <span className="text-white">{inspectorCell.roadName}</span>}
                {inspectorCell.facility && <span className="text-cyan-200">{inspectorCell.facility.name}</span>}
                {inspectorCell.drainageInlet && (
                  <span className="text-safety-orange">{inspectorCell.drainageInlet.inletId}</span>
                )}
              </div>
            ) : (
              <span className="text-storm-300">
                Inspect any grid cell, drainage inlet, road corridor, or medical campus on the map.
              </span>
            )}
          </div>
          {canvasLayers.legend !== false && <MapLegend viewMode={effectiveCanvasViewMode} />}
        </div>

        {/* Right: Active Incident Setup + Live Telemetry + Asset Inspector */}
        <div className="xl:col-span-5 flex flex-col gap-3 overflow-y-auto pr-0.5">
          {(() => {
            const catchmentInletIds = new Set(
              (dataset.modelledDrainageInlets || []).map((inlet: { inletId: string }) => inlet.inletId)
            );
            const availableDisruptions = AUTHORITATIVE_DISRUPTIONS.filter((d) =>
              catchmentInletIds.has(d.targetInletId)
            );
            return (
              <div className="bg-onyx-900 border border-onyx-800 rounded p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-safety-orange block">
                      Active Incident Setup
                    </span>
                    <span className="text-[10px] text-storm-300">
                      Commander / 311 field input (zero-egress Jira app)
                    </span>
                  </div>
                  <div className="inline-flex bg-onyx-950 border border-onyx-800 rounded p-0.5 text-[10px] font-mono">
                    <button
                      type="button"
                      onClick={() => {
                        setIsPlaying(false);
                        setStageMode('disruption-analysis');
                      }}
                      className={`px-2 py-1 rounded transition-colors ${
                        stageMode === 'disruption-analysis'
                          ? 'bg-onyx-800 text-white font-bold'
                          : 'text-storm-300 hover:text-storm-200'
                      }`}
                    >
                      Peak Surface
                    </button>
                    <button
                      type="button"
                      onClick={() => setStageMode('live-playback')}
                      className={`px-2 py-1 rounded transition-colors ${
                        stageMode === 'live-playback'
                          ? 'bg-onyx-800 text-white font-bold'
                          : 'text-storm-300 hover:text-storm-200'
                      }`}
                    >
                      Live Playback
                    </button>
                  </div>
                </div>

                {/* Storm Severity Selector */}
                <div className="flex items-center gap-2">
                  <CloudRain className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                  <select
                    aria-label="Active storm profile"
                    title={activeProfile.name}
                    value={activeProfileId}
                    onChange={(e) => {
                      setIsPlaying(false);
                      setStageMode('disruption-analysis');
                      setActiveProfileId(e.target.value);
                    }}
                    className="flex-1 bg-onyx-950 border border-onyx-700 rounded px-2 py-1.5 text-[11px] font-mono text-storm-100 focus:outline-none focus:border-safety-orange"
                  >
                    {Object.values(AUTHORITATIVE_STRESS_PROFILES).map((p) => (
                      <option key={p.id} value={p.id}>
                        {plainStormLabel(p)}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Field-Reported Drain Blockages */}
                <div className="space-y-1.5 pt-1.5 border-t border-onyx-800">
                  <div className="flex items-center justify-between text-[10px] font-mono">
                    <span className="font-bold uppercase tracking-wider text-storm-200 flex items-center gap-1.5">
                      <AlertOctagon className="w-3.5 h-3.5 text-safety-orange" />
                      Field-Reported Drain Blockages ({activeDisruptionIds.length})
                    </span>
                    {activeDisruptionIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsPlaying(false);
                          setStageMode('disruption-analysis');
                          clearAllDisruptions();
                        }}
                        className="text-storm-300 hover:text-white underline"
                      >
                        Clear to Nominal
                      </button>
                    )}
                  </div>
                  {availableDisruptions.length === 0 ? (
                    <span className="text-[11px] text-storm-300">No preset drains mapped for this grid.</span>
                  ) : (
                    <div className="flex flex-col gap-1.5">
                      {availableDisruptions.map((d) => {
                        const isActive = activeDisruptionIds.includes(d.id);
                        const inletDelta = disruptionComparison?.affectedInletMetrics.find(
                          (m) => m.disruptionId === d.id
                        );
                        return (
                          <button
                            key={d.id}
                            type="button"
                            onClick={() => {
                              setIsPlaying(false);
                              setStageMode('disruption-analysis');
                              toggleDisruption(d.id);
                            }}
                            aria-pressed={isActive}
                            title={d.plainConsequence || d.name}
                            className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded border text-[11px] font-mono text-left transition-colors ${
                              isActive
                                ? 'bg-safety-orange/15 border-safety-orange text-white font-bold'
                                : 'bg-onyx-950 border-onyx-700 text-storm-200 hover:border-onyx-600'
                            }`}
                          >
                            <span className="flex items-center gap-1.5 truncate">
                              <span className={`w-2 h-2 rounded-full shrink-0 ${isActive ? 'bg-safety-orange' : 'bg-storm-500'}`} />
                              <span className="truncate">{d.name}</span>
                            </span>
                            <span className="flex items-center gap-1.5 shrink-0">
                              {inletDelta && (
                                <span className="text-[10px] text-amber-300">
                                  {inletDelta.depthChangeM >= 0 ? '+' : ''}
                                  {(inletDelta.depthChangeM * 100).toFixed(1)}cm
                                </span>
                              )}
                              <span className={`text-[9px] px-1 rounded ${isActive ? 'bg-safety-orange/30 text-orange-200' : 'bg-onyx-900 text-storm-300'}`}>
                                {isActive ? `${Math.round(d.blockageRatio * 100)}% BLOCKED` : 'NOMINAL'}
                              </span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Primary Flow CTA: Carried into Step 2 */}
                <div className="pt-2 border-t border-onyx-800 space-y-2">
                  <div
                    data-testid="step2-baseline-badge"
                    className="flex flex-wrap items-center justify-between gap-1.5 px-2.5 py-1 rounded bg-onyx-950 border border-onyx-800 text-[10px] font-mono text-storm-200"
                  >
                    <span className="text-storm-400">Step 2 Baseline:</span>
                    <span className="text-cyan-300 font-semibold">
                      {plainStormLabel(activeProfile)} · {activeDisruptionIds.length} blocked drain{activeDisruptionIds.length === 1 ? '' : 's'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setActiveStage('interventions')}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded bg-safety-orange hover:bg-orange-600 text-white text-xs font-mono font-bold transition-colors whitespace-nowrap shrink-0"
                    >
                      <span>Compare Plans (Step 2)</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveSnapshot}
                      className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded bg-onyx-950 hover:bg-onyx-800 border border-onyx-700 text-[11px] font-mono text-storm-200 transition-colors shrink-0"
                    >
                      <Save className="w-3.5 h-3.5 text-storm-300" />
                      <span>{saveTelemetryStatus || 'Save Snapshot'}</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })()}
          {/* 1. Computed Solver Impact Summary */}
          {stageMode === 'disruption-analysis' && disruptionComparison ? (
            <div className="bg-onyx-900 border border-onyx-800 rounded p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-storm-200 flex items-center gap-1.5">
                  <Droplets className="w-3.5 h-3.5 text-cyan-400" />
                  Solver Impact vs. Nominal
                </span>
                <span className="text-[10px] font-mono text-storm-300">
                  Δt={disruptionComparison.dtMacroSeconds}s
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 text-[11px] font-mono">
                <div className="bg-onyx-950 border border-onyx-800 rounded p-2">
                  <span className="text-[9px] text-storm-300 uppercase block">Surface Flood Volume Δ</span>
                  <span
                    className={`text-sm font-bold ${
                      disruptionComparison.delta.retainedWaterVolumeDeltaM3 > 0
                        ? 'text-amber-300'
                        : 'text-emerald-300'
                    }`}
                  >
                    {disruptionComparison.delta.retainedWaterVolumeDeltaM3 >= 0 ? '+' : ''}
                    {disruptionComparison.delta.retainedWaterVolumeDeltaM3.toLocaleString()} m³
                  </span>
                </div>
                <div className="bg-onyx-950 border border-onyx-800 rounded p-2">
                  <span className="text-[9px] text-storm-300 uppercase block">Lost Inlet Drainage</span>
                  <span className="text-sm font-bold text-safety-orange">
                    {disruptionComparison.delta.lostDrainageVolumeM3.toLocaleString()} m³
                  </span>
                </div>
                <div className="bg-onyx-950 border border-onyx-800 rounded p-2">
                  <span className="text-[9px] text-storm-300 uppercase block">Adverse Rise (≥1cm)</span>
                  <span className="text-sm font-bold text-amber-300">
                    {disruptionComparison.delta.adverseCellCount} cells (+{(disruptionComparison.delta.peakAdverseDepthRiseM * 100).toFixed(1)}cm)
                  </span>
                </div>
                <div className="bg-onyx-950 border border-onyx-800 rounded p-2">
                  <span className="text-[9px] text-storm-300 uppercase block">Beneficial Drop (≥1cm)</span>
                  <span className="text-sm font-bold text-emerald-300">
                    {disruptionComparison.delta.beneficialCellCount} cells (-{(disruptionComparison.delta.peakBeneficialDrawdownM * 100).toFixed(1)}cm)
                  </span>
                </div>
              </div>

              {/* Road & Hospital Screening Changes */}
              <div className="space-y-1.5 pt-2 border-t border-onyx-800 text-[11px]">
                <div className="flex items-center justify-between font-mono">
                  <span className="text-storm-300 flex items-center gap-1">
                    <Route className="w-3 h-3" />
                    Roads ≥30cm (Screening):
                  </span>
                  <span className="text-white font-bold">
                    {disruptionComparison.nominal.impassableRoadCount} → {disruptionComparison.disrupted.impassableRoadCount}
                    {disruptionComparison.delta.newlyImpassableRoads.length > 0 && (
                      <span className="text-red-400 ml-1">
                        (+{disruptionComparison.delta.newlyImpassableRoads.length} newly ≥30cm segment{disruptionComparison.delta.newlyImpassableRoads.length === 1 ? '' : 's'})
                      </span>
                    )}
                  </span>
                </div>

                {disruptionComparison.delta.newlyImpassableRoads.length > 0 && (
                  <div className="text-[10px] font-mono text-red-300 bg-red-950/30 border border-red-900/50 rounded px-2 py-1">
                    Newly ≥30cm: {Array.from(new Set(disruptionComparison.delta.newlyImpassableRoads.map((r) => r.name))).join(', ')}
                  </div>
                )}

                <div className="flex items-center justify-between font-mono">
                  <span className="text-storm-300 flex items-center gap-1">
                    <Hospital className="w-3 h-3" />
                    Hospitals Screened At-Risk:
                  </span>
                  <span className="text-white font-bold">
                    {disruptionComparison.nominal.atRiskHospitalCount} → {disruptionComparison.disrupted.atRiskHospitalCount} / 5
                  </span>
                </div>
              </div>

              <p className="text-[11px] text-storm-300 leading-relaxed pt-1 border-t border-onyx-800">
                {disruptionComparison.causalSummary}
              </p>
            </div>
          ) : stageMode === 'live-playback' ? (
            <div className="bg-onyx-900 border border-onyx-800 rounded p-3.5 space-y-2 text-[11px] font-mono">
              <div className="flex items-center justify-between text-storm-200 font-bold uppercase">
                <span className="flex items-center gap-1.5">
                  <Activity className="w-3.5 h-3.5 text-cyan-400" />
                  Live Progression Telemetry
                </span>
                <span className="text-cyan-300">T+{Math.round(hud.elapsed)}s</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="bg-onyx-950 border border-onyx-800 rounded p-2">
                  <span className="text-[9px] text-storm-300 uppercase block">Surface Flood Volume (retained on grid)</span>
                  <span className="text-white font-bold">
                    {Math.round(hud.storage).toLocaleString()} m³
                  </span>
                </div>
                <div className="bg-onyx-950 border border-onyx-800 rounded p-2">
                  <span className="text-[9px] text-storm-300 uppercase block">Peak Depth</span>
                  <span className="text-cyan-300 font-bold">{(livePeakDepthM * 100).toFixed(1)} cm</span>
                  {peakCellInfo && (
                    <span className="text-[9px] text-storm-400 block mt-0.5">
                      cell [{peakCellInfo.row}, {peakCellInfo.col}] · {typeof peakCellInfo.elevM === 'number' ? `${peakCellInfo.elevM.toFixed(1)}m ${peakCellInfo.elevM < 1.5 ? 'channel cell' : 'elev'}` : ''}
                    </span>
                  )}
                </div>
                <div className="bg-onyx-950 border border-onyx-800 rounded p-2">
                  <span className="text-[9px] text-storm-300 uppercase block">Total Rainfall Input</span>
                  <span className="text-storm-200 font-bold">
                    {Math.round(hud.rain).toLocaleString()} m³
                  </span>
                </div>
                <div className="bg-onyx-950 border border-onyx-800 rounded p-2">
                  <span className="text-[9px] text-storm-300 uppercase block">Inlet Drainage</span>
                  <span className="text-emerald-300 font-bold">
                    {Math.round(hud.drainage).toLocaleString()} m³
                  </span>
                </div>
                <div className="bg-onyx-950 border border-onyx-800 rounded p-2">
                  <span className="text-[9px] text-storm-300 uppercase block">Boundary Outflow</span>
                  <span className="text-cyan-300 font-bold">{Math.round(hud.outflow).toLocaleString()} m³</span>
                </div>
                <div className="bg-onyx-950 border border-onyx-800 rounded p-2">
                  <span className="text-[9px] text-storm-300 uppercase block">Infiltration</span>
                  <span className="text-storm-200 font-bold">{Math.round(hud.infiltration).toLocaleString()} m³</span>
                </div>
              </div>
              <p className="text-[9px] text-storm-300">Water balance: Initial Storage + Rainfall = Surface Storage + Inlets Drained + Boundary Outflow + Infiltration (error {(hud.relError * 100).toFixed(2)}%). {domainSummaryLabel}.</p>
            </div>
          ) : null}

          {/* 3. Fixed Live Map Inspector (zero map popups, zero vertical sidebar jump) */}
          <div
            data-testid="live-map-inspector"
            className={`bg-onyx-900 border rounded p-3.5 space-y-1.5 text-[11px] min-h-[96px] ${
              hoveredFeature ? hoveredFeature.accentClass.split(' ')[0] : 'border-onyx-800'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-safety-orange">
                LIVE MAP INSPECTOR
              </span>
              {inspectorCell && (
                <span className="font-mono text-[10px] text-cyan-300">
                  [{inspectorCell.row}, {inspectorCell.col}] · Elev {inspectorCell.elevationM.toFixed(1)}m · {(inspectorCell.waterDepthM * 100).toFixed(1)} cm
                </span>
              )}
            </div>
            {hoveredFeature ? (
              <div className="space-y-1">
                <div className={`font-bold text-xs ${hoveredFeature.accentClass.split(' ')[1] || 'text-white'}`}>
                  {hoveredFeature.title}
                </div>
                <div className="text-storm-200 leading-snug">{hoveredFeature.detail}</div>
              </div>
            ) : inspectorCell?.hospitalExposure ? (
              <div className="space-y-1">
                <div className="font-bold text-white">{inspectorCell.hospitalExposure.facility.name}</div>
                <div className="text-storm-300">{inspectorCell.hospitalExposure.summaryText}</div>
              </div>
            ) : inspectorCell?.roadCorridor ? (
              <div className="space-y-1">
                <div className="font-bold text-white">{inspectorCell.roadCorridor.road.name}</div>
                <div className="font-mono text-[10px] text-storm-300">
                  Max Depth: {(inspectorCell.roadCorridor.maxDepthM * 100).toFixed(1)} cm · Screening Tier:{' '}
                  <span className="font-bold text-amber-300">{inspectorCell.roadCorridor.passability}</span>
                </div>
              </div>
            ) : (
              <div className="text-storm-300 leading-snug pt-0.5">
                Hover any hospital (H), open/blocked drain, pump (P), barrier, adverse rise cell, or flooded area on the map to inspect live details here.
              </div>
            )}
          </div>

          {/* 4. Collapsible Mass Balance & Disclosures Drawer */}
          <div className="bg-onyx-900 border border-onyx-800 rounded">
            <button
              type="button"
              onClick={() => setShowEngineeringDrawer((v) => !v)}
              className="w-full px-3.5 py-2.5 flex items-center justify-between text-[11px] font-mono text-storm-300 hover:text-white"
            >
              <span className="flex items-center gap-1.5 uppercase tracking-wider font-bold">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                Mass Balance &amp; Solver Disclosures
              </span>
              {showEngineeringDrawer ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
            {showEngineeringDrawer && (
              <div className="px-3.5 pb-3 pt-1 border-t border-onyx-800 space-y-1.5 text-[11px] text-storm-300">
                <div className="font-mono text-[10px] text-emerald-300">
                  Mass Conservation Relative Error:{' '}
                  {(
                    (stageMode === 'disruption-analysis' && disruptionComparison
                      ? disruptionComparison.disrupted.relativeConservationError
                      : hud.relError) * 100
                  ).toExponential(2)}
                  %
                </div>
                <p>
                  64×64 dataset at 25 m; Compare Plans &amp; Peak Surface use a coarsened 50 m solve (32×32, upsampled to 64×64) for speed; Live Playback uses native 25 m ({dataset.metadata.grid.dx.toFixed(1)} m × {dataset.metadata.grid.dy.toFixed(1)} m, EPSG:26986).
                </p>
                <p>
                  CULVERT-01-BROOKLINE is represented as an unrouted road-deck point sink on cell [17, 26] (12.5 m³/s heuristic); results are screening outputs, not field-verified conveyance curves.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Advanced: Custom What-If Placement & Grid Import (Collapsed by default below the map) */}
      <div className="bg-onyx-900 border border-cyan-800/60 rounded">
        <button
          type="button"
          onClick={() => setAdvancedSandboxOpen((v) => !v)}
          aria-expanded={advancedSandboxOpen}
          className="w-full px-3.5 py-2.5 flex items-center justify-between text-[11px] font-mono text-storm-200 hover:text-white transition-colors"
        >
          <span className="uppercase tracking-wider font-bold">
            Advanced: Custom What-If Placement &amp; Grid Import
            {customActions.length ? ` (${customActions.length} active)` : ''}
          </span>
          <span className="inline-flex items-center gap-1 text-[10px] text-cyan-300 font-semibold shrink-0">
            <span>{advancedSandboxOpen ? 'Collapse' : 'Expand'}</span>
            {advancedSandboxOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </span>
        </button>

        {advancedSandboxOpen && (
          <div className="px-3.5 pb-3.5 pt-2 border-t border-onyx-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-white">Click-Anywhere Sandbox</span>
              <button
                type="button"
                disabled={Boolean(customPreset || customPresetError)}
                onClick={() => setSandboxEnabled((v) => !v)}
                aria-pressed={sandboxEnabled}
                className={`px-2.5 py-1 rounded text-[10px] font-mono font-bold disabled:opacity-50 ${
                  sandboxEnabled ? 'bg-cyan-600 text-white' : 'bg-onyx-800 text-storm-300'
                }`}
              >
                {customPreset ? 'Custom grid active' : customPresetError ? 'Import blocked' : sandboxEnabled ? 'ON: click map' : 'OFF'}
              </button>
            </div>
            <p className="text-[11px] text-storm-300 leading-snug">
              Optional What-If Sandbox: test ad-hoc pumps, barriers, or blockages here without overwriting Step 2&apos;s 3 standard plans. Turn sandbox ON only when you want map clicks to place items.
            </p>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
              <div className="space-y-2 border border-onyx-800 rounded p-2.5 bg-onyx-950/60">
                <div className="flex gap-1.5" role="group" aria-label="Sandbox tool">
                  {(['PUMP', 'BARRIER', 'BLOCKAGE'] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => {
                        setSandboxTool(t);
                        setSandboxStrength(t === 'PUMP' ? 2 : t === 'BARRIER' ? 0.5 : 0.4);
                      }}
                      className={`px-2 py-1 rounded text-[10px] font-mono ${
                        sandboxTool === t ? 'bg-safety-orange text-white font-bold' : 'bg-onyx-950 text-storm-300 border border-onyx-700'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
                <label className="block text-[10px] font-mono text-storm-300">
                  Strength: {sandboxStrength}{' '}
                  <input
                    type="range"
                    min={sandboxTool === 'PUMP' ? 0.5 : 0.2}
                    max={sandboxTool === 'PUMP' ? 4 : sandboxTool === 'BARRIER' ? 1 : 0.6}
                    step={0.1}
                    value={sandboxStrength}
                    onChange={(e) => setSandboxStrength(Number(e.target.value))}
                    className="w-full"
                    aria-label="Sandbox strength"
                  />
                </label>
                <label className="block text-[10px] font-mono text-storm-300">
                  Rainfall ×{sandboxRainfallScale.toFixed(1)}{' '}
                  <input
                    type="range"
                    min={0.5}
                    max={1.5}
                    step={0.1}
                    value={sandboxRainfallScale}
                    onChange={(e) => setSandboxRainfallScale(Number(e.target.value))}
                    className="w-full"
                    aria-label="Sandbox rainfall scale"
                  />
                </label>
                <div className="text-[11px] font-mono text-cyan-200 bg-onyx-950 border border-cyan-800/50 rounded px-2 py-1.5" role={sandboxError ? 'alert' : 'status'}>
                  {isComputingSandbox ? 'Sandbox recalculating on the 2D solver…' : sandboxError ? `Sandbox calculation failed: ${sandboxError}` : sandboxResult ? sandboxResult.summary : 'No sandbox result yet.'}
                </div>
                {customActions.length > 0 && (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[10px] font-mono">
                      <span className="text-storm-200 font-bold">
                        {customActions.length} sandbox action{customActions.length === 1 ? '' : 's'} · showing {showAllSandboxActions ? 'all' : `latest ${Math.min(3, customActions.length)}`}
                      </span>
                      <button type="button" onClick={clearCustomActions} className="px-2 py-0.5 rounded bg-red-900/60 border border-red-700 text-red-100 font-bold">
                        Clear all
                      </button>
                    </div>
                    {(showAllSandboxActions ? customActions : customActions.slice(-3)).map((a) => (
                      <div key={a.id} className="flex justify-between text-[10px] font-mono bg-onyx-950 rounded px-2 py-1">
                        <span>{a.type} [{a.row},{a.col}] · {a.strength}</span>
                        <button type="button" onClick={() => removeCustomAction(a.id)} className="text-red-300">Remove</button>
                      </div>
                    ))}
                    {customActions.length > 3 && (
                      <button type="button" onClick={() => setShowAllSandboxActions((v) => !v)} className="text-[10px] font-mono underline text-cyan-300">
                        {showAllSandboxActions ? 'Show latest 3 only' : `Show all ${customActions.length} actions`}
                      </button>
                    )}
                  </div>
                )}
                <div className="flex gap-2 text-[10px] font-mono">
                  <button type="button" onClick={undoCustomAction} className="underline text-storm-300">Undo</button>
                  <button type="button" onClick={clearCustomActions} className="underline text-storm-300">Clear sandbox</button>
                  <button type="button" onClick={resetGoldenJourney} className="underline text-cyan-300">Reset Golden Journey</button>
                </div>
              </div>

              <div className="space-y-2 border border-onyx-800 rounded p-2.5 bg-onyx-950/60">
                <div className="text-[10px] font-mono font-bold uppercase text-cyan-200">Custom catchment grid preset</div>
                <label className="block text-[10px] text-storm-300">
                  Import JSON or GeoJSON
                  <input
                    ref={customPresetInputRef}
                    type="file"
                    accept=".json,.geojson,application/json,application/geo+json"
                    onChange={handleCustomPresetFile}
                    disabled={isRunningCustomPreset}
                    className="mt-1 block w-full text-[10px] disabled:opacity-50"
                    aria-label="Import custom catchment preset"
                  />
                </label>
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={loadSamplePreset} disabled={isRunningCustomPreset} className="px-2 py-1 rounded bg-onyx-800 border border-onyx-600 text-[10px] text-storm-100 disabled:opacity-50">
                    Load non-Boston sample
                  </button>
                  <button type="button" onClick={resetCustomPreset} disabled={isRunningCustomPreset} className="px-2 py-1 rounded bg-onyx-800 border border-onyx-600 text-[10px] text-storm-100 disabled:opacity-50">
                    Use Boston catchment
                  </button>
                </div>
                {customPreset && (
                  <div className="text-[10px] text-storm-200" role="status">
                    Loaded {customPreset.name}: {customPreset.nx} × {customPreset.ny}, {customPreset.dx} × {customPreset.dy} m/cell, {customPreset.crs}. Custom grid output is not plotted on the Boston map.
                    <button type="button" disabled={isRunningCustomPreset} onClick={runCustomPreset} className="ml-2 px-2 py-1 rounded bg-cyan-800 text-white disabled:opacity-50">
                      {isRunningCustomPreset ? 'Running…' : 'Run custom grid'}
                    </button>
                  </div>
                )}
                {customPresetResult && (
                  <div className="text-[10px] text-cyan-200" role="status">
                    {customPresetResult.summary} · {customPresetResult.custom.waterDepth.length} cells solved.
                  </div>
                )}
                {customPresetError && (
                  <div className="text-[10px] text-red-200" role="alert">
                    {customPresetError} Select “Use Boston catchment” to return to the default.
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
