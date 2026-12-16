/**
 * DELTA Step 2: Intervention comparison and decision approval
 *
 * Map-first comparative decision lab evaluating Plan Alpha (Francis St Barrier),
 * Plan Beta (Mobile Pump #1), and Plan Gamma (Brookline Culvert Jetting) against
 * an identical baseline under the shared active rainfall profile and active disruptions.
 *
 * Features:
 * - Synchronized Side-by-Side, Comparison Curtain, and Δh overlay canvas modes
 * - Shared cell inspector displaying Baseline depth, Plan depth, and signed Δh = h_baseline - h_plan
 * - Honest adverse local ponding warnings (e.g., Plan Alpha surcharge)
 * - Discrete solver-derived temporal threshold screening (with explicit Δt resolution disclosure)
 * - Human Commander Decision Authorization bound strictly to the active scenario
 */

import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  ShieldCheck,
  ArrowRight,
  RefreshCw,
  AlertTriangle,
  X,
  Lock,
  CloudRain,
  AlertOctagon,
  ChevronDown,
  ChevronUp,
  Clock,
  CheckCircle2,
  Droplets,
  Trophy
} from 'lucide-react';
import {
  AUTHORITATIVE_INTERVENTIONS,
  AUTHORITATIVE_STRESS_PROFILES,
  EffectivenessClassification,
  InterventionDefinition,
  evaluateCustomPlanOnExactGridAsync,
  type PlanDifferential,
  type ScenarioRunMetrics,
  plainStormHint,
  plainStormLabel
} from '../../../simulation/interventionEngine';
import { StageIntro } from '../../common/StageIntro';
import { HydraulicPayoffCard } from '../../common/HydraulicPayoffCard';
import { useIncidentWorkspace, PlanId } from '../../../context/IncidentWorkspaceContext';
import { invokeSafe } from '../../../services/forgeBridge';
import {
  SplitComparisonCanvas,
  ComparisonViewMode
} from '../../simulation/SplitComparisonCanvas';
import { CanvasLayerDock } from '../../simulation/CanvasLayerDock';
import { prepareWorkOrderFromDecision, saveStoredWorkOrder } from '../../../simulation/workOrderEngine';
import { formatPeakDepthDeltaCm } from '../../../simulation/phase2Ux';
import { evaluateHospitalAccess, evaluateRoadPassability } from '../../../simulation/disruptionEngine';
import { countImpassableCorridors, getImpassableCorridors, getUniqueRoadCorridors } from '../../../simulation/impassableCorridors';

interface InterventionsViewProps {
  onNavigateToDecisions?: () => void;
}

function formatSecondsCompact(seconds: number | null): string {
  if (seconds === null) return 'Never';
  const mins = Math.floor(seconds / 60);
  const secs = Math.round(seconds % 60);
  if (mins >= 60) {
    const hrs = Math.floor(mins / 60);
    const remMins = mins % 60;
    return `${hrs}h ${remMins}m`;
  }
  return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
}

function toDecisionSnapshotMetrics(metrics: ScenarioRunMetrics) {
  return {
    totalWaterVolumeM3: metrics.totalWaterVolumeM3,
    cumulativeDrainageM3: metrics.cumulativeDrainageM3,
    currentStorageM3: metrics.currentStorageM3,
    cumulativeInfiltrationM3: metrics.cumulativeInfiltrationM3,
    cumulativeBoundaryOutflowM3: metrics.cumulativeBoundaryOutflowM3,
    initialStorageM3: metrics.initialStorageM3,
    massBalanceErrorM3: metrics.massBalanceErrorM3,
    maxWaterDepthM: metrics.maxWaterDepthM,
    impassableRoadCount: metrics.impassableRoadCount
  };
}

function toDecisionSnapshotDifferential(metrics: PlanDifferential) {
  return {
    avoidedSurfaceVolumeM3: metrics.avoidedSurfaceVolumeM3,
    peakDepthReductionM: metrics.peakDepthReductionM,
    protectedRoadCount: metrics.protectedRoadCount,
    protectedRoadNames: metrics.protectedRoadNames
  };
}

export function formatAdverseArea(adverseCellCount: number, cellAreaM2: number): string {
  const areaM2 = Math.round(adverseCellCount * cellAreaM2);
  const hectares = (areaM2 / 10000).toFixed(2);
  return `~${hectares} ha (~${areaM2.toLocaleString()} m² · ${adverseCellCount} grid cell${adverseCellCount === 1 ? '' : 's'})`;
}

export function rankCandidatePlans(
  differentials: Record<string, PlanDifferential | null | undefined>
): { recommendedPlanId: PlanId; orderedPlanIds: PlanId[] } {
  const candidates = (Object.entries(differentials) as [PlanId, PlanDifferential | null | undefined][])
    .filter((entry): entry is [PlanId, PlanDifferential] => Boolean(entry[1]));

  if (candidates.length === 0) {
    return { recommendedPlanId: 'plan-beta', orderedPlanIds: ['plan-alpha', 'plan-beta', 'plan-gamma'] };
  }

  const tierScore = (diff: PlanDifferential): number => {
    if (diff.classification === 'MEASURABLE_BENEFIT' || diff.classification === 'CAPACITY_CONSTRAINED') return 2;
    if (
      diff.classification === 'ADVERSE_LOCAL_DEFLECTION' &&
      (diff.roadTransitions.netProtectedRoadCount > 0 || diff.improvedHospitalCount > 0)
    ) {
      return 1;
    }
    return 0;
  };

  candidates.sort(([, a], [, b]) => {
    const tierDiff = tierScore(b) - tierScore(a);
    if (tierDiff !== 0) return tierDiff;
    const hospDiff = b.improvedHospitalCount - a.improvedHospitalCount;
    if (hospDiff !== 0) return hospDiff;
    const roadDiff = b.roadTransitions.netProtectedRoadCount - a.roadTransitions.netProtectedRoadCount;
    if (roadDiff !== 0) return roadDiff;
    const volDiff = b.avoidedSurfaceVolumeM3 - a.avoidedSurfaceVolumeM3;
    if (volDiff !== 0) return volDiff;
    return (a.spatialDeflection?.adverseCellCount ?? 0) - (b.spatialDeflection?.adverseCellCount ?? 0);
  });

  return {
    recommendedPlanId: candidates[0][0],
    orderedPlanIds: candidates.map(([id]) => id)
  };
}

export const InterventionsView: React.FC<InterventionsViewProps> = ({
  onNavigateToDecisions
}) => {
  const {
    dataset,
    setActiveStage,
    activeProfileId,
    activeProfile,
    setActiveProfileId,
    activeDisruptionIds,
    activeDisruptions,
    selectedPlanId,
    setSelectedPlanId,
    evaluationResult,
    isComputingEvaluation,
    evaluationError,
    evaluationProgress,
    evaluationCancelled,
    cancelEvaluation,
    activeScenarioHash,
    recomputeActiveScenario,
    workOrders,
    canvasLayers,
    toggleCanvasLayer,
    selectedCell,
    setSelectedCell,
    selectedRoadId,
    setSelectedRoadId,
    selectedFacilityId,
    setSelectedFacilityId,
    registerNewDecision,
    refreshGovernanceRecords,
    customActions
  } = useIncidentWorkspace();

  const [comparisonMode, setComparisonMode] = useState<ComparisonViewMode>('delta');
  const [showFullComparisonDrawer, setShowFullComparisonDrawer] = useState<boolean>(false);
  const [showTemporalSection, setShowTemporalSection] = useState<boolean>(false);

  // Commander Approval Modal State
  const [isApprovalModalOpen, setIsApprovalModalOpen] = useState<boolean>(false);
  const [engineeringRationale, setEngineeringRationale] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [approvalError, setApprovalError] = useState<string | null>(null);
  const [approvedRecord, setApprovedRecord] = useState<any | null>(null);
  const [rovoSnapshotSavedAt, setRovoSnapshotSavedAt] = useState<string | null>(null);
  const [elapsedEvalSeconds, setElapsedEvalSeconds] = useState<number>(0);
  const [publishToConfluence, setPublishToConfluence] = useState<boolean>(false);
  const confluenceUserToggledRef = React.useRef<boolean>(false);
  const [maxAdverseRiseCm, setMaxAdverseRiseCm] = useState<0 | 3 | 5>(0);
  const [confluenceNotice, setConfluenceNotice] = useState<string | null>(null);
  const [confluenceSpaceKey, setConfluenceSpaceKey] = useState<string>('');
  const [confluencePageUrl, setConfluencePageUrl] = useState<string | null>(null);

  const [step2CustomEval, setStep2CustomEval] = useState<{
    metrics: ScenarioRunMetrics;
    differential: PlanDifferential;
  } | null>(null);

  useEffect(() => {
    if (evaluationResult) {
      setComparisonMode('delta');
    }
  }, [evaluationResult]);

  useEffect(() => {
    let active = true;
    invokeSafe('getGovernanceSettings')
      .then((res: any) => {
        if (!active || confluenceUserToggledRef.current) return;
        const savedKey = typeof res?.data?.confluenceSpaceKey === 'string' ? res.data.confluenceSpaceKey.trim() : '';
        if (savedKey) {
          setConfluenceSpaceKey(savedKey);
          setPublishToConfluence(true);
        }
      })
      .catch(() => { /* non-fatal outside Forge */ });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (customActions.length === 0 || !evaluationResult) {
      setStep2CustomEval(null);
      return;
    }
    let cancelled = false;
    const dtMacro = activeProfile.durationSeconds > 7200 ? 60.0 : 20.0;
    evaluateCustomPlanOnExactGridAsync(
      dataset,
      activeProfile,
      activeDisruptionIds,
      customActions,
      evaluationResult.baseline,
      dtMacro,
      { maxSubStepSeconds: 5.0, coarsenFactor: 2 }
    )
      .then((res) => {
        if (!cancelled) setStep2CustomEval(res);
      })
      .catch(() => {
        if (!cancelled) setStep2CustomEval(null);
      });
    return () => {
      cancelled = true;
    };
  }, [dataset, activeProfile, activeDisruptionIds, customActions, evaluationResult]);

  useEffect(() => {
    if (!isComputingEvaluation) return;
    setElapsedEvalSeconds(0);
    const id = setInterval(() => {
      setElapsedEvalSeconds((s) => s + 1);
    }, 1000);
    return () => clearInterval(id);
  }, [isComputingEvaluation]);

  const hasPlanCustom = Boolean(customActions.length > 0 && step2CustomEval);

  // Auto-save baseline simulation snapshot for Rovo whenever Compare Plans finishes
  useEffect(() => {
    if (!evaluationResult) return;
    let cancelled = false;
    const base = evaluationResult.baseline;
    const atRiskFacilities = base.hospitals
      .filter((h) => h.status !== 'ACCESSIBLE')
      .map((h) => h.name);
    const payload = {
      status: 'COMPLETED_RUN',
      stormId: activeProfile.id,
      activeDisruptionIds,
      elapsedSeconds: activeProfile.durationSeconds,
      peakDepthM: Math.round(base.maxWaterDepthM * 1000) / 1000,
      atRiskFacilities,
      impassableRoadsCount: base.impassableRoadCount,
      currentStorageM3: Math.round(base.currentStorageM3),
      totalDrainedM3: Math.round(base.cumulativeDrainageM3),
      totalWaterVolumeM3: Math.round(base.currentStorageM3 + base.cumulativeDrainageM3),
      sector: 'Boston Longwood Medical Area & Muddy River Catchment (EPSG:26986)',
      stormDepthMm: activeProfile.totalRainfallMm,
      durationHours: activeProfile.durationHours,
      cellResolutionM: dataset.metadata.grid.dx,
      cellSpacingXM: dataset.metadata.grid.dx,
      cellSpacingYM: dataset.metadata.grid.dy,
      gridDimensions: `${dataset.metadata.grid.nx}x${dataset.metadata.grid.ny}`,
      infiltrationRateMmPerHour: 2,
      manningN: 0.025,
      timestamp: new Date().toISOString()
    };
    invokeSafe('saveSimulationRun', payload)
      .then((res: any) => {
        if (!cancelled && res?.success) {
          setRovoSnapshotSavedAt(
            new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
          );
        }
      })
      .catch(() => { /* non-fatal on local preview */ });
    return () => {
      cancelled = true;
    };
  }, [evaluationResult, activeProfile, activeDisruptionIds, dataset]);

  useEffect(() => {
    if (selectedPlanId === 'plan-custom' && !hasPlanCustom) {
      setSelectedPlanId('plan-beta');
    }
  }, [selectedPlanId, hasPlanCustom, setSelectedPlanId]);

  const customPlanDef: InterventionDefinition | null = hasPlanCustom
    ? {
        id: 'plan-beta',
        name: 'Plan Custom: Commander / Auto-Suggested Mix',
        type: customActions.some((a) => a.type === 'PUMP') ? 'MOBILE_PUMP' : 'BARRIER_DEFLECTION',
        resourceCost: `${customActions.length} Custom Unit(s)`,
        targetInfrastructure: `${customActions.length} Custom / Auto-Suggested Placement(s)`,
        description: customActions
          .map((a) => `${a.type === 'PUMP' ? 'Mobile Pump' : a.type === 'BARRIER' ? 'Flood Barrier' : 'Blockage'} [${a.row}, ${a.col}]`)
          .join(' + '),
        physicalParameters: {},
      }
    : null;

  const customPlanDiff: PlanDifferential | null =
    hasPlanCustom && step2CustomEval ? step2CustomEval.differential : null;

  const customPlanMetrics: ScenarioRunMetrics | null =
    hasPlanCustom && step2CustomEval ? step2CustomEval.metrics : null;

  const effectiveRanking = React.useMemo(() => {
    if (!evaluationResult) {
      return { recommendedPlanId: 'plan-beta' as PlanId, orderedPlanIds: ['plan-alpha', 'plan-beta', 'plan-gamma'] as PlanId[] };
    }
    return rankCandidatePlans({
      'plan-alpha': evaluationResult.differentials['plan-alpha'],
      'plan-beta': evaluationResult.differentials['plan-beta'],
      'plan-gamma': evaluationResult.differentials['plan-gamma'],
      ...(hasPlanCustom && customPlanDiff ? { 'plan-custom': customPlanDiff } : {})
    });
  }, [evaluationResult, hasPlanCustom, customPlanDiff]);

  const selectedPlanDef: InterventionDefinition =
    selectedPlanId === 'plan-custom' && customPlanDef
      ? customPlanDef
      : AUTHORITATIVE_INTERVENTIONS[selectedPlanId === 'plan-custom' ? 'plan-beta' : selectedPlanId];
  const selectedDiff =
    selectedPlanId === 'plan-custom' && customPlanDiff
      ? customPlanDiff
      : evaluationResult?.differentials[selectedPlanId === 'plan-custom' ? 'plan-beta' : selectedPlanId] || null;
  const selectedPlanMetrics = evaluationResult
    ? selectedPlanId === 'plan-custom' && customPlanMetrics
      ? customPlanMetrics
      : selectedPlanId === 'plan-alpha'
      ? evaluationResult.planAlpha
      : selectedPlanId === 'plan-beta'
      ? evaluationResult.planBeta
      : evaluationResult.planGamma
    : null;

  // Keep default engineering rationale synchronized with selected plan + active profile + disruptions
  useEffect(() => {
    const evaluatedProfileLabel = evaluationResult?.simulationMetadata.profileLabel || activeProfile.name;
    const disruptionLabel =
      activeDisruptions.length === 0
        ? 'nominal unobstructed drainage'
        : activeDisruptions.map((d) => d.targetInletId).join(', ') + ' disruption(s)';

    if (selectedPlanId === 'plan-custom' && customPlanDef) {
      setEngineeringRationale(
        `Plan Custom (Commander / Auto-Suggested Mix: ${customPlanDef.description}) evaluated under ${evaluatedProfileLabel} with ${disruptionLabel}. ` +
        `2D physics estimate: verify site access and equipment clearance before field rollout.`
      );
    } else if (selectedPlanId === 'plan-gamma') {
      setEngineeringRationale(
        `Plan Gamma (Emergency Culvert Jetting) evaluated under ${evaluatedProfileLabel} with ${disruptionLabel}. ` +
        `Models clearing CULVERT-01-BROOKLINE to 12.5 m³/s nominal heuristic capacity. ` +
        `Disclosed limitation: culvert is represented as a road-deck point sink at cell [17, 26] (7.51m NAVD88), not a coupled 1D barrel.`
      );
    } else if (selectedPlanId === 'plan-beta') {
      setEngineeringRationale(
        `Plan Beta (Mobile Pump #1) evaluated under ${evaluatedProfileLabel} with ${disruptionLabel}. ` +
        `Models a 2.0 m³/s mass-conserving point suction sink at retention channel [17, 25], subject to physical inflow capacity limits.`
      );
    } else {
      setEngineeringRationale(
        `Plan Alpha (Francis St Barrier) evaluated under ${evaluatedProfileLabel} with ${disruptionLabel}. ` +
        `Models +0.50m surface crest barriers along Francis St cells. Evaluation explicitly acknowledges localized adverse deflection ponding on adjacent cells without reducing catchment-wide storage.`
      );
    }
  }, [selectedPlanId, activeProfile.name, activeDisruptions, evaluationResult?.simulationMetadata.profileLabel]);

  const renderClassificationBadge = (classification: EffectivenessClassification) => {
    switch (classification) {
      case 'ADVERSE_LOCAL_DEFLECTION':
        return (
          <span className="px-1.5 py-0.5 rounded bg-amber-950/80 text-amber-300 border border-amber-600/70 text-[9px] font-mono font-bold">
            ADVERSE DEFLECTION
          </span>
        );
      case 'CAPACITY_CONSTRAINED':
        return (
          <span className="px-1.5 py-0.5 rounded bg-cyan-950/80 text-cyan-300 border border-cyan-700/70 text-[9px] font-mono font-bold">
            CAPACITY CONSTRAINED
          </span>
        );
      case 'MEASURABLE_BENEFIT':
        return (
          <span className="px-1.5 py-0.5 rounded bg-emerald-950/80 text-emerald-300 border border-emerald-700/70 text-[9px] font-mono font-bold">
            MEASURABLE BENEFIT
          </span>
        );
      case 'NEGLIGIBLE_IMPACT':
        return (
          <span className="px-1.5 py-0.5 rounded bg-onyx-800 text-storm-300 border border-onyx-700 text-[9px] font-mono font-bold">
            NEGLIGIBLE IMPACT
          </span>
        );
      default:
        return (
          <span className="px-1.5 py-0.5 rounded bg-onyx-800 text-storm-300 border border-onyx-700 text-[9px] font-mono font-bold">
            INCONCLUSIVE
          </span>
        );
    }
  };

  const placementExcludedCells = React.useMemo(() => {
    const nx = dataset.metadata.grid.nx;
    const cells = new Set<number>();
    if (selectedPlanId === 'plan-custom') {
      for (const action of customActions) {
        if (action.type === 'BARRIER' || action.type === 'PUMP') {
          cells.add(action.row * nx + action.col);
        }
      }
    } else if (selectedPlanId === 'plan-alpha') {
      const barrierCells = AUTHORITATIVE_INTERVENTIONS['plan-alpha'].physicalParameters.barrierCells || [];
      for (const [r, c] of barrierCells) cells.add(r * nx + c);
    } else if (selectedPlanId === 'plan-beta') {
      const pumpCell = AUTHORITATIVE_INTERVENTIONS['plan-beta'].physicalParameters.pumpCell;
      if (pumpCell) cells.add(pumpCell[0] * nx + pumpCell[1]);
    }
    return cells;
  }, [selectedPlanId, customActions, dataset.metadata.grid.nx]);

  const screenedComparison = React.useMemo(() => {
    if (!evaluationResult || !selectedPlanMetrics) return null;
    const baseHospitals = evaluateHospitalAccess(dataset, evaluationResult.baseline.waterDepth, placementExcludedCells);
    const planHospitals = evaluateHospitalAccess(dataset, selectedPlanMetrics.waterDepth, placementExcludedCells);
    const baseRoads = evaluateRoadPassability(dataset, evaluationResult.baseline.waterDepth, undefined, placementExcludedCells);
    const planRoads = evaluateRoadPassability(dataset, selectedPlanMetrics.waterDepth, undefined, placementExcludedCells);
    const baseImpassableCount = countImpassableCorridors(baseRoads);
    const planImpassableCount = countImpassableCorridors(planRoads);
    const baseImpassableNames = new Set(getImpassableCorridors(baseRoads).map((r) => String(r.name || r.roadId || '')));
    const planImpassableNames = new Set(getImpassableCorridors(planRoads).map((r) => String(r.name || r.roadId || '')));
    const improvedRoadNames = Array.from(baseImpassableNames).filter((name) => !planImpassableNames.has(name));
    const worsenedRoadNames = Array.from(planImpassableNames).filter((name) => !baseImpassableNames.has(name));
    const clearedHospitals = baseHospitals
      .filter((bh, idx) => bh.status !== 'ACCESSIBLE' && planHospitals[idx]?.status === 'ACCESSIBLE')
      .map((h) => h.name);
    const totalCorridors = getUniqueRoadCorridors(baseRoads).length || 5;
    return {
      baseHospitals,
      planHospitals,
      baseRoads,
      planRoads,
      baseImpassableCount,
      planImpassableCount,
      improvedRoadNames,
      worsenedRoadNames,
      clearedHospitals,
      totalCorridors,
      netProtectedRoadCount: baseImpassableCount - planImpassableCount
    };
  }, [dataset, evaluationResult, selectedPlanMetrics, placementExcludedCells]);

  const planShortLabel =
    selectedPlanId === 'plan-custom'
      ? 'PLAN CUSTOM'
      : selectedPlanId === 'plan-alpha'
      ? 'PLAN ALPHA'
      : selectedPlanId === 'plan-beta'
      ? 'PLAN BETA'
      : 'PLAN GAMMA';

  const handleProceedToBriefing = () => {
    if (onNavigateToDecisions) onNavigateToDecisions();
    else setActiveStage('briefing');
  };

  const handleConfirmDecision = async () => {
    if (!evaluationResult || !selectedDiff || !selectedPlanMetrics || !activeScenarioHash) return;
    setIsSubmitting(true);
    setApprovalError(null);

    const canonicalScenario = {
      stormId: evaluationResult.simulationMetadata.profileId,
      stormLabel: evaluationResult.simulationMetadata.profileLabel,
      stormDepthMm: evaluationResult.simulationMetadata.totalRainfallMm,
      durationHours: evaluationResult.simulationMetadata.simulatedDurationSeconds / 3600,
      disruptionId: evaluationResult.simulationMetadata.disruptionId,
      activeDisruptionIds: evaluationResult.simulationMetadata.activeDisruptionIds,
      briefingScenarioHash: activeScenarioHash,
      cellResolutionM: dataset.metadata.grid.dx,
      gridDimensions: `${dataset.metadata.grid.nx}x${dataset.metadata.grid.ny}`,
      infiltrationRateMmPerHour: 2.0,
      manningN: 0.025,
      sector: `${dataset.catchmentName} (${dataset.metadata.spatialReference.authoritativeProjectedCRS})`,
      provenance: evaluationResult.simulationMetadata.provenance
    };
    const screenedProtectedRoadNames = screenedComparison
      ? screenedComparison.improvedRoadNames
      : selectedDiff.protectedRoadNames;
    const screenedProtectedRoadCount = screenedProtectedRoadNames.length;
    const screenedBaseImpassable =
      screenedComparison?.baseImpassableCount ?? evaluationResult.baseline.impassableRoadCount;
    const screenedPlanImpassable =
      screenedComparison?.planImpassableCount ?? selectedPlanMetrics.impassableRoadCount;

    const baselineSnap = {
      ...toDecisionSnapshotMetrics(evaluationResult.baseline),
      impassableRoadCount: screenedBaseImpassable
    };
    const customDiffSnap = customPlanDiff
      ? {
          ...toDecisionSnapshotDifferential(customPlanDiff),
          ...(selectedPlanId === 'plan-custom'
            ? {
                protectedRoadCount: screenedProtectedRoadCount,
                protectedRoadNames: screenedProtectedRoadNames
              }
            : {})
        }
      : null;
    const customMetricsSnap = customPlanMetrics
      ? {
          ...toDecisionSnapshotMetrics(customPlanMetrics),
          ...(selectedPlanId === 'plan-custom' ? { impassableRoadCount: screenedPlanImpassable } : {})
        }
      : null;

    const evaluationSnapshot = {
      canonicalScenario,
      baseline: baselineSnap,
      planAlpha: toDecisionSnapshotMetrics(evaluationResult.planAlpha),
      planBeta: toDecisionSnapshotMetrics(evaluationResult.planBeta),
      planGamma: toDecisionSnapshotMetrics(evaluationResult.planGamma),
      differentials: {
        'plan-alpha': toDecisionSnapshotDifferential(evaluationResult.differentials['plan-alpha']),
        'plan-beta': toDecisionSnapshotDifferential(evaluationResult.differentials['plan-beta']),
        'plan-gamma': toDecisionSnapshotDifferential(evaluationResult.differentials['plan-gamma']),
        ...(customDiffSnap ? { 'plan-custom': customDiffSnap } : {})
      },
      ...(customMetricsSnap ? { planCustom: customMetricsSnap } : {})
    };
    const payload = {
      chosenPlan: {
        planId: selectedPlanId,
        name: selectedPlanDef.name,
        type: selectedPlanId === 'plan-custom' ? 'COMBINED_MIX' : selectedPlanDef.type
      },
      canonicalScenario,
      baselineMetrics: {
        ...baselineSnap,
        totalDrainedM3: evaluationResult.baseline.cumulativeDrainageM3,
      },
      interventionMetrics: {
        ...toDecisionSnapshotMetrics(selectedPlanMetrics),
        impassableRoadCount: screenedPlanImpassable,
        totalDrainedM3: selectedPlanMetrics.cumulativeDrainageM3,
      },
      differentialMetrics: {
        avoidedSurfaceVolumeM3: selectedDiff.avoidedSurfaceVolumeM3,
        peakDepthReductionM: selectedDiff.peakDepthReductionM,
        protectedRoadCount: screenedProtectedRoadCount,
        protectedRoadNames: screenedProtectedRoadNames
      },
      engineeringRationale: engineeringRationale.trim(),
      schemaVersion: '2.0.0',
      humanApprover: {
        displayName: 'Duty Incident Commander',
        role: 'Incident Commander'
      }
    };

    try {
      const evaluationSave: any = await invokeSafe('saveInterventionsEvaluation', evaluationSnapshot);
      if (!evaluationSave?.success) {
        throw new Error(
          evaluationSave?.error?.message ||
          evaluationSave?.message ||
          'Server rejected the scenario evaluation snapshot.'
        );
      }
      const res: any = await invokeSafe('recordDecision', payload);
      if (res && res.success) {
        let saved = res.data || res.record || {
          ...payload,
          decisionId: `DEC-${activeScenarioHash.replace('0X', '').slice(0, 8)}`,
          scenarioHash: activeScenarioHash,
          status: 'APPROVED',
          createdAt: new Date().toISOString()
        };
        setApprovedRecord(saved);
        if (publishToConfluence && confluenceSpaceKey.trim()) {
          try {
            const pub: any = await invokeSafe('publishAuditToConfluence', { decisionId: saved.decisionId, spaceKey: confluenceSpaceKey.trim() });
            if (pub?.success) {
              setConfluencePageUrl(pub.pageUrl || null);
              if (pub.pageUrl) {
                saved = { ...saved, confluenceUrl: pub.pageUrl, confluencePageUrl: pub.pageUrl };
                setApprovedRecord(saved);
                try { localStorage.setItem('delta_confluence_audit_url', pub.pageUrl); } catch { /* non-fatal */ }
              }
              setConfluenceNotice(`Audit page published to Confluence space ${pub.spaceKey || confluenceSpaceKey.trim()}${pub.pageId ? ` (page ${pub.pageId})` : ''}.`);
            } else setConfluenceNotice(pub?.error?.message || pub?.message || 'Confluence audit export was not completed (requires Forge Confluence access).');
          } catch { setConfluenceNotice('Confluence audit export was not completed (requires Forge Confluence access).'); }
        } else if (publishToConfluence) {
          setConfluenceNotice('Confluence audit skipped: enter an explicit space key or save one in Governance Settings.');
        }
        registerNewDecision(saved);
        // Stage a real work order bound to the server-saved decision so Step 3
        // dispatch operates on a decisionId that actually exists in KVS.
        try {
          const staged = { ...prepareWorkOrderFromDecision(saved, 'COMMANDER_STAGED'), stage: 'COMMANDER_STAGED' as const, updatedAt: new Date().toISOString() };
          saveStoredWorkOrder(staged);
          await invokeSafe('saveWorkOrder', staged);
        } catch { /* decision is saved; work order can still be staged from Decision Records */ }
        await refreshGovernanceRecords();
        setIsApprovalModalOpen(false);
      } else {
        setApprovalError(res?.error?.message || res?.message || 'Server rejected decision record approval.');
      }
    } catch (err: any) {
      setApprovalError(err?.message || String(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  const policyRecommendedPlanId = React.useMemo<PlanId | null>(() => {
    if (!evaluationResult || isComputingEvaluation) return null;
    const pids: PlanId[] = hasPlanCustom
      ? ['plan-alpha', 'plan-beta', 'plan-gamma', 'plan-custom']
      : ['plan-alpha', 'plan-beta', 'plan-gamma'];
    const eligible = pids
      .map((id) => ({
        id,
        d: id === 'plan-custom' ? customPlanDiff : evaluationResult.differentials[id]
      }))
      .filter(({ d }) => {
        if (!d) return false;
        const riseCm = (d.spatialDeflection?.maxAdverseDepthIncreaseM || 0) * 100;
        const withinTolerance = maxAdverseRiseCm === 0
          ? (d.spatialDeflection?.adverseCellCount || 0) === 0
          : riseCm <= maxAdverseRiseCm + 0.05;
        return withinTolerance && (d.avoidedSurfaceVolumeM3 >= 50 || d.protectedRoadCount > 0);
      })
      .sort((a, b) => (b.d?.avoidedSurfaceVolumeM3 || 0) - (a.d?.avoidedSurfaceVolumeM3 || 0));
    return (eligible[0]?.id ?? evaluationResult.ranking.recommendedPlanId ?? null) as PlanId | null;
  }, [customPlanDiff, evaluationResult, hasPlanCustom, isComputingEvaluation, maxAdverseRiseCm]);

  return (
    <div className="flex flex-col gap-2 h-full">
      <StageIntro
        subtitle={
          hasPlanCustom
            ? 'Compare Plans Alpha, Beta, Gamma, and your Plan Custom mix against the full active storm and reported drain blockages.'
            : 'Compare all candidate plans against the full active storm and reported drain blockages, then approve your chosen plan for Jira dispatch.'
        }
      />
      {/* Compact Top Scenario & Plan Selection Strip */}
      <div className="bg-onyx-900 border border-onyx-800 rounded px-3.5 py-2 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Synchronized Rainfall Profile */}
          <div className="flex items-center gap-1.5">
            <CloudRain className="w-3.5 h-3.5 text-cyan-400" />
            <select
              aria-label="Intervention evaluation rainfall profile"
              title={activeProfile.name}
              value={activeProfileId}
              onChange={(e) => setActiveProfileId(e.target.value)}
              disabled={isComputingEvaluation}
              className="bg-onyx-950 border border-onyx-700 rounded px-2 py-1 text-[11px] font-mono text-storm-100 focus:outline-none focus:border-safety-orange"
            >
              {Object.values(AUTHORITATIVE_STRESS_PROFILES).map((p) => (
                <option key={p.id} value={p.id}>
                  {plainStormLabel(p)}
                </option>
              ))}
            </select>
            <span className="hidden 2xl:inline text-[10px] text-cyan-200 max-w-[200px]">{plainStormHint(activeProfile)}</span>
          </div>

          {/* Active Disruption State Pill (Linked to Step 1) */}
          <button
            type="button"
            onClick={() => setActiveStage('simulation')}
            className={`inline-flex items-center gap-1.5 px-2 py-1 rounded border text-[10px] font-mono transition-colors ${
              activeDisruptionIds.length > 0
                ? 'bg-safety-orange/15 border-safety-orange/40 text-safety-orange hover:border-safety-orange'
                : 'bg-emerald-950/40 border-emerald-800/50 text-emerald-300 hover:border-emerald-600'
            }`}
            title="Edit drainage disruption configuration in Step 1"
          >
            <AlertOctagon className="w-3 h-3" />
            <span>
              {activeDisruptionIds.length > 0
                ? `${activeDisruptionIds.length} Disruption(s) Applied`
                : 'Nominal Drainage (0 Disruptions)'}
            </span>
          </button>

          <button
            type="button"
            onClick={recomputeActiveScenario}
            disabled={isComputingEvaluation}
            className="p-1.5 rounded bg-onyx-950 hover:bg-onyx-800 border border-onyx-700 text-storm-300 disabled:opacity-50"
            title="Recompute baseline and all 3 plans"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isComputingEvaluation ? 'animate-spin text-cyan-400' : ''}`} />
          </button>

          <span className="px-2 py-1 rounded bg-onyx-950 border border-onyx-800 text-[10px] font-mono text-cyan-200">
            {dataset.metadata.grid.nx >= 64
              ? `Solver grid: coarsened ${(dataset.metadata.grid.dx * 2).toFixed(1)} m × ${(dataset.metadata.grid.dy * 2).toFixed(1)} m (${dataset.metadata.grid.nx / 2}×${dataset.metadata.grid.ny / 2} → ${dataset.metadata.grid.nx}×${dataset.metadata.grid.ny} display)`
              : `Solver grid: native ${dataset.metadata.grid.dx.toFixed(1)} m × ${dataset.metadata.grid.dy.toFixed(1)} m (${dataset.metadata.grid.nx}×${dataset.metadata.grid.ny})`}
          </span>

          {rovoSnapshotSavedAt && (
            <span className="px-2 py-1 rounded bg-emerald-950/60 border border-emerald-700/60 text-[10px] font-mono text-emerald-300">
              Snapshot saved for Rovo · {rovoSnapshotSavedAt}
            </span>
          )}
        </div>

        {/* Right Actions */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!evaluationResult || isComputingEvaluation}
            onClick={() => {
              setApprovalError(null);
              try {
                const canvasEl = document.querySelector('[data-testid="step2-comparison-map"] canvas') as HTMLCanvasElement | null;
                if (canvasEl && typeof canvasEl.toDataURL === 'function') {
                  const dataUrl = canvasEl.toDataURL('image/png');
                  if (dataUrl && dataUrl.startsWith('data:image/png;base64,')) {
                    sessionStorage.setItem('delta_latest_map_png', dataUrl);
                  }
                }
              } catch { /* non-fatal canvas export */ }
              setIsApprovalModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-safety-orange hover:bg-orange-600 text-white text-[11px] font-mono font-bold transition-colors disabled:opacity-50"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Approve Decision: {selectedPlanId.replace('plan-', 'Plan ').toUpperCase()}</span>
          </button>

          <button
            type="button"
            onClick={handleProceedToBriefing}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-onyx-800 hover:bg-onyx-700 border border-onyx-700 text-white text-xs font-mono font-bold transition-colors"
          >
            <span>Decision records &amp; audit</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Candidate Plan Selector Tabs */}
      <div className={`grid grid-cols-1 md:grid-cols-2 ${hasPlanCustom ? 'xl:grid-cols-4' : 'xl:grid-cols-3'} gap-2`}>
        {((hasPlanCustom ? ['plan-alpha', 'plan-beta', 'plan-gamma', 'plan-custom'] : ['plan-alpha', 'plan-beta', 'plan-gamma']) as PlanId[]).map((pid) => {
          const def = pid === 'plan-custom' && customPlanDef ? customPlanDef : AUTHORITATIVE_INTERVENTIONS[pid === 'plan-custom' ? 'plan-beta' : pid];
          const diff = pid === 'plan-custom' ? customPlanDiff : evaluationResult?.differentials[pid];
          const isSelected = selectedPlanId === pid;
          const isRecommended = !isComputingEvaluation && !!evaluationResult && policyRecommendedPlanId === pid;

          return (
            <button
              key={pid}
              type="button"
              onClick={() => setSelectedPlanId(pid)}
              className={`text-left px-3 py-2 rounded border transition-colors ${
                isSelected
                  ? 'bg-onyx-850 border-safety-orange ring-1 ring-safety-orange/40'
                  : 'bg-onyx-900 border-onyx-800 hover:border-onyx-700'
              }`}
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="font-mono text-xs font-bold text-white whitespace-nowrap shrink-0">
                  {def.name.split(':')[0]}
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  {isRecommended && (
                    <span className="px-1.5 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-700/60 text-[9px] font-mono font-bold whitespace-nowrap">
                      RANK #1
                    </span>
                  )}
                  {diff && renderClassificationBadge(diff.classification)}
                </div>
              </div>
              <div className="text-[11px] text-storm-300 truncate mt-0.5">
                {def.name.split(':')[1]?.trim() || def.targetInfrastructure}
              </div>
              <div className="text-[10px] font-mono text-cyan-300/90 truncate mt-1">
                {pid === 'plan-alpha'
                  ? 'Pump: None · Barrier: Yes ([43, 29])'
                  : pid === 'plan-beta'
                  ? 'Pump: 2.0 m³/s at [17, 25] · Barrier: No'
                  : pid === 'plan-gamma'
                  ? 'Pump: None (culvert jetting) · Barrier: No'
                  : (() => {
                      const pumps = customActions.filter((a) => a.type === 'PUMP');
                      const barriers = customActions.filter((a) => a.type === 'BARRIER');
                      const pStr = pumps.length > 0
                        ? pumps.map((p) => `${p.strength.toFixed(1)} m³/s at [${p.row}, ${p.col}]`).join(', ')
                        : 'None';
                      const bStr = barriers.length > 0
                        ? `Yes (${barriers.map((b) => `[${b.row}, ${b.col}]`).join(', ')})`
                        : 'No';
                      return `Pump: ${pStr} · Barrier: ${bStr}`;
                    })()}
              </div>
              {diff ? (
                <div className="space-y-1 mt-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[10px] font-mono">
                    <span className={`whitespace-nowrap ${diff.avoidedSurfaceVolumeM3 > 0 ? 'text-emerald-400 font-bold' : 'text-storm-300'}`}>
                      {diff.avoidedSurfaceVolumeM3 >= 0 ? '+' : ''}
                      {diff.avoidedSurfaceVolumeM3.toLocaleString()} m³ avoided
                    </span>
                    <span className={`whitespace-nowrap ${diff.spatialDeflection.adverseCellCount > 0 ? 'text-amber-300 font-bold' : 'text-storm-300'}`}>
                      {diff.spatialDeflection.adverseCellCount > 0
                        ? `⚠ +${(diff.spatialDeflection.maxAdverseDepthIncreaseM * 100).toFixed(1)}cm on ~${((diff.spatialDeflection.adverseCellCount * dataset.metadata.grid.dx * (dataset.metadata.grid.dy ?? dataset.metadata.grid.dx)) / 10000).toFixed(2)} ha`
                        : '0 adverse cells'}
                    </span>
                  </div>
                  {(pid === 'plan-beta' || pid === 'plan-custom') && (
                    <div className="text-[9px] font-sans text-storm-400 leading-tight">
                      Pump array assumed running at rated flow from T+0 for the full storm.
                    </div>
                  )}
                </div>
              ) : (
                <div className="text-[10px] font-mono text-storm-200 mt-1.5">
                  {isComputingEvaluation
                    ? `Computing ${evaluationProgress?.scenarioLabel || 'scenarios'}…`
                    : evaluationCancelled
                      ? 'Evaluation cancelled'
                      : evaluationError
                        ? 'Evaluation unavailable'
                        : 'Waiting for evaluation'}
                </div>
              )}
            </button>
          );
        })}
      </div>

      {/* Compact 1-Row Outcome Scoreboard + Policy Tolerance Toggle */}
      {evaluationResult && selectedPlanMetrics && screenedComparison && (
        <div className="bg-onyx-900 border border-onyx-800 rounded px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
          {(() => {
            const baseAtRiskHosp = screenedComparison.baseHospitals.filter((h) => h.status !== 'ACCESSIBLE');
            const planAtRiskHosp = screenedComparison.planHospitals.filter((h) => h.status !== 'ACCESSIBLE');
            const baseReachable = 5 - baseAtRiskHosp.length;
            const planReachable = 5 - planAtRiskHosp.length;
            const clearedHosp = screenedComparison.clearedHospitals;

            const basePassable = Math.max(0, screenedComparison.totalCorridors - screenedComparison.baseImpassableCount);
            const planPassable = Math.max(0, screenedComparison.totalCorridors - screenedComparison.planImpassableCount);
            const clearedCorr = screenedComparison.improvedRoadNames;
            const noPlacementScreeningChange = clearedHosp.length === 0 && clearedCorr.length === 0;

            return (
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-1.5">
                  <span className="text-storm-300">Hospitals screened accessible:</span>
                  <span className={`font-bold ${planReachable > baseReachable ? 'text-emerald-300' : 'text-white'}`}>
                    {baseReachable}/5 → {planReachable}/5
                  </span>
                  {clearedHosp.length > 0 && (
                    <span className="px-1.5 py-0.5 rounded bg-emerald-950/80 border border-emerald-700/70 text-[10px] text-emerald-300 font-bold">
                      +{clearedHosp.join(', ')}
                    </span>
                  )}
                </div>
                <span className="text-onyx-700">|</span>
                <div className="flex items-center gap-1.5">
                  <span className="text-storm-300">Corridors under 30 cm:</span>
                  <span className={`font-bold ${planPassable > basePassable ? 'text-emerald-300' : 'text-white'}`}>
                    {basePassable}/{screenedComparison.totalCorridors} → {planPassable}/{screenedComparison.totalCorridors}
                  </span>
                  {clearedCorr.length > 0 && (
                    <span className="px-1.5 py-0.5 rounded bg-emerald-950/80 border border-emerald-700/70 text-[10px] text-emerald-300 font-bold">
                      +{clearedCorr.join(', ')}
                    </span>
                  )}
                </div>
                {noPlacementScreeningChange && (
                  <span className="text-[10px] text-storm-300 italic">
                    No road or hospital change attributable to placement
                  </span>
                )}
              </div>
            );
          })()}

          <div className="flex items-center gap-1.5">
            <span className="text-[10px] text-storm-300 uppercase">Policy Tolerance:</span>
            <div className="inline-flex bg-onyx-950 border border-onyx-700 rounded p-0.5 text-[10px]" role="group" aria-label="Max adverse rise policy tolerance">
              {([0, 3, 5] as const).map((cm) => (
                <button
                  key={cm}
                  type="button"
                  onClick={() => setMaxAdverseRiseCm(cm)}
                  className={`px-2 py-0.5 rounded transition-colors ${
                    maxAdverseRiseCm === cm
                      ? 'bg-safety-orange text-white font-bold'
                      : 'text-storm-300 hover:text-white'
                  }`}
                >
                  {cm === 0 ? '0 cm Zero-Harm' : `${cm} cm`}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      <HydraulicPayoffCard
        compact
        planName={selectedPlanDef.name}
        planLabel="Selected intervention"
        baselineVolumeM3={evaluationResult?.baseline.currentStorageM3}
        baselinePeakDepthM={evaluationResult?.baseline.maxWaterDepthM}
        avoidedVolumeM3={selectedDiff?.avoidedSurfaceVolumeM3}
        peakDepthReductionM={selectedDiff?.peakDepthReductionM}
        protectedRoadNames={screenedComparison?.improvedRoadNames ?? selectedDiff?.protectedRoadNames}
        improvedHospitalNames={screenedComparison?.clearedHospitals ?? selectedDiff?.hospitalImprovements
          .filter((hospital) => hospital.transition !== 'UNCHANGED')
          .map((hospital) => hospital.hospitalName)}
      />
      {evaluationResult && (
        <div className="text-[10px] font-mono text-storm-300 -mt-1 px-1">
          50 m solve; ranking unchanged at 25 m; magnitudes are lower at 25 m.
        </div>
      )}

      {/* Confirmation Card after Approval */}
      {approvedRecord && (
        <div className="bg-emerald-950/40 border border-emerald-600/70 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs font-mono text-emerald-100 shadow-sm">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-emerald-400 flex-shrink-0" />
            <div>
              <div className="font-bold text-white">
                Decision {approvedRecord.decisionId} Approved &amp; Recorded
              </div>
              <div className="text-[11px] text-emerald-200/90 font-sans">
                {approvedRecord.chosenPlan?.name} · Ready for Jira Component &amp; crew dispatch
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleProceedToBriefing}
              className="px-3 py-1.5 rounded bg-onyx-900 hover:bg-onyx-800 border border-emerald-700/70 text-emerald-300 hover:text-white font-bold transition-colors"
            >
              View Audit Record
            </button>
            <button
              type="button"
              onClick={() => setActiveStage('operations')}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-bold transition-colors"
            >
              <span>Dispatch in Jira (Step 3)</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {confluenceNotice && (
        <div className="bg-cyan-950/40 border border-cyan-700/60 rounded px-3.5 py-2 text-xs font-mono text-cyan-200">
          {confluenceNotice}{' '}
          {confluencePageUrl && <button type="button" onClick={async () => { const { router } = await import('@forge/bridge'); await router.open(confluencePageUrl); }} className="underline font-bold text-cyan-300">Open audit page</button>}
        </div>
      )}

      {evaluationError && (
        <div className="bg-red-950/50 border border-red-700 rounded px-3.5 py-2 text-xs font-mono text-red-200">
          Solver Error: {evaluationError}
        </div>
      )}
      {evaluationCancelled && (
        <div className="bg-amber-950/40 border border-amber-800 rounded px-3.5 py-2 text-xs text-amber-100" role="status">
          Evaluation cancelled. {evaluationResult ? 'Showing the last completed result.' : 'Run the comparison again when ready.'}
        </div>
      )}

      {/* Main Map-First Comparison Grid (8 / 12 Dominant Side-by-Side Map + 4 / 12 Contextual Evidence Rail) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3 flex-1 min-h-0">
        {/* Dominant Side-by-Side / Curtain Comparison Viewport */}
        <div className="xl:col-span-8 flex flex-col gap-2 bg-onyx-900 border border-onyx-800 rounded p-2.5 min-h-[540px]">
          <CanvasLayerDock
            activeLayers={canvasLayers}
            onToggleLayer={toggleCanvasLayer}
            compact
          />

          {isComputingEvaluation ? (
            <div className="flex-1 min-h-[430px] bg-onyx-950 rounded border border-onyx-800 flex items-center justify-center">
              <div className="w-full max-w-lg space-y-3 px-5" role="status" aria-live="polite">
                <div className="flex items-center justify-between gap-3 text-xs text-storm-100">
                  <span className="font-medium">
                    Scenario {evaluationProgress?.scenarioIndex ?? 1}/4 · {evaluationProgress?.scenarioLabel ?? 'Baseline'} · {Math.round(evaluationProgress?.overallPercent ?? 0)}% · {elapsedEvalSeconds}s elapsed
                  </span>
                  <button
                    type="button"
                    onClick={cancelEvaluation}
                    className="rounded border border-onyx-700 px-2.5 py-1 text-[11px] text-storm-200 hover:border-amber-500 hover:text-amber-200 focus:outline-none focus:ring-2 focus:ring-safety-orange/50"
                  >
                    Cancel
                  </button>
                </div>
                <div
                  className="h-2 overflow-hidden rounded-full bg-onyx-800"
                  role="progressbar"
                  aria-label="Four-scenario evaluation progress"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(evaluationProgress?.overallPercent ?? 0)}
                >
                  <div
                    className="h-full rounded-full bg-safety-orange transition-[width] duration-200"
                    style={{ width: `${Math.min(100, Math.max(0, evaluationProgress?.overallPercent ?? 0))}%` }}
                  />
                </div>
                <p className="text-[11px] text-storm-300">
                  Running all four hydraulic scenarios with shared rainfall and drainage conditions.
                </p>
              </div>
            </div>
          ) : !evaluationResult || !selectedPlanMetrics ? (
            <div className="flex-1 min-h-[430px] bg-onyx-950 rounded border border-onyx-800 flex items-center justify-center p-5">
              <div className="text-center text-xs text-storm-300">
                <p>{evaluationError ? 'The comparison could not be completed.' : evaluationCancelled ? 'No completed comparison is available.' : 'Preparing the four-scenario comparison.'}</p>
                {(evaluationError || evaluationCancelled) && (
                  <button
                    type="button"
                    onClick={recomputeActiveScenario}
                    className="mt-3 rounded bg-safety-orange px-3 py-1.5 font-semibold text-white hover:bg-orange-600 focus:outline-none focus:ring-2 focus:ring-safety-orange/50"
                  >
                    Run comparison
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div data-testid="step2-comparison-map" className="flex-1 flex flex-col min-h-0">
              <SplitComparisonCanvas
                dataset={dataset}
                baselineWaterDepth={evaluationResult.baseline.waterDepth}
                planWaterDepth={selectedPlanMetrics.waterDepth}
                planShortLabel={planShortLabel}
                baselineLabel="CURRENT SITUATION (NO ACTION)"
                activeLayers={canvasLayers}
                comparisonMode={comparisonMode}
                onChangeComparisonMode={setComparisonMode}
                selectedCell={selectedCell}
                selectedRoadId={selectedRoadId}
                selectedFacilityId={selectedFacilityId}
                stagedWorkOrders={
                  selectedPlanId === 'plan-custom' && customActions.length > 0
                    ? []
                    : workOrders.filter((w) => w.planId === selectedPlanId)
                }
                customActions={selectedPlanId === 'plan-custom' ? customActions : []}
                activePlanId={selectedPlanId}
                onSelectCell={setSelectedCell}
                onSelectRoad={(road) => setSelectedRoadId(road ? road.roadId : null)}
                onSelectFacility={(fac) => setSelectedFacilityId(fac ? fac.facilityId : null)}
              />
            </div>
          )}
        </div>

        {/* Right Contextual Differential & Temporal Threshold Rail */}
        <div className="xl:col-span-4 flex flex-col gap-3 overflow-y-auto pr-0.5">
          {/* 1. Selected Plan Differential Telemetry */}
          {selectedDiff && (
            <div className="bg-onyx-900 border border-onyx-800 rounded p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-white flex items-center gap-1.5">
                  <Droplets className="w-3.5 h-3.5 text-cyan-400" />
                  {planShortLabel} Differentials
                </span>
                {renderClassificationBadge(selectedDiff.classification)}
              </div>

              <div className="grid grid-cols-2 gap-2 text-[11px] font-mono">
                <div className="bg-onyx-950 border border-onyx-800 rounded p-2">
                  <span className="text-[9px] text-storm-300 uppercase block">Avoided Storage</span>
                  <span className="text-sm font-bold text-emerald-400">
                    {selectedDiff.avoidedSurfaceVolumeM3 >= 0 ? '+' : ''}
                    {selectedDiff.avoidedSurfaceVolumeM3.toLocaleString()} m³
                  </span>
                  <span className="text-[9px] text-storm-300 block mt-0.5 leading-tight">
                    50 m solve; ranking unchanged at 25 m; magnitudes are lower at 25 m
                  </span>
                </div>
                <div className="bg-onyx-950 border border-onyx-800 rounded p-2">
                  <span className="text-[9px] text-storm-300 uppercase block">Peak Δ (river channel cell)</span>
                  <span className="text-sm font-bold text-white">
                    {formatPeakDepthDeltaCm(selectedDiff.peakDepthReductionM)}
                  </span>
                </div>
                <div className="bg-onyx-950 border border-onyx-800 rounded p-2">
                  <span className="text-[9px] text-storm-300 uppercase block">Intervention Sink</span>
                  <span className="text-sm font-bold text-cyan-300">
                    {(selectedPlanId === 'plan-gamma' && !activeDisruptions.some((d) => d.targetInletId === 'CULVERT-01-BROOKLINE')
                      ? 0
                      : selectedDiff.inletDrainageAccounting.interventionSinkExtractionM3
                    ).toLocaleString()} m³
                  </span>
                </div>
                <div className="bg-onyx-950 border border-onyx-800 rounded p-2">
                  <span className="text-[9px] text-storm-300 uppercase block">Net Road Screening Δ</span>
                  <span className="text-sm font-bold text-storm-100">
                    {(screenedComparison?.netProtectedRoadCount ?? selectedDiff.roadTransitions.netProtectedRoadCount) >= 0 ? '+' : ''}
                    {screenedComparison?.netProtectedRoadCount ?? selectedDiff.roadTransitions.netProtectedRoadCount} corridors
                  </span>
                </div>
              </div>

              {/* Drainage Attribution Breakdown */}
              <div className="text-[10px] font-mono text-storm-300 bg-onyx-950 border border-onyx-800 rounded px-2.5 py-1.5 space-y-0.5">
                <div>
                  Background Inlets: <span className="text-storm-200">{selectedDiff.inletDrainageAccounting.backgroundInletDrainageM3.toLocaleString()} m³</span>
                </div>
                <div>
                  Incremental Drainage vs Baseline:{' '}
                  <span className="text-cyan-300">
                    {selectedDiff.inletDrainageAccounting.incrementalDrainageM3 >= 0 ? '+' : ''}
                    {selectedDiff.inletDrainageAccounting.incrementalDrainageM3.toLocaleString()} m³
                  </span>
                </div>
              </div>

              {/* Explicit Improved & Worsened Road Transitions */}
              {((screenedComparison?.improvedRoadNames ?? selectedDiff.roadTransitions.improvedRoadNames).length > 0 ||
                (screenedComparison?.worsenedRoadNames ?? selectedDiff.roadTransitions.worsenedRoadNames).length > 0) && (
                <div className="space-y-1 text-[10px] font-mono">
                  {(screenedComparison?.improvedRoadNames ?? selectedDiff.roadTransitions.improvedRoadNames).length > 0 && (
                    <div className="text-emerald-300 bg-emerald-950/30 border border-emerald-800/50 rounded px-2 py-1">
                      Below 30cm screening tier: {(screenedComparison?.improvedRoadNames ?? selectedDiff.roadTransitions.improvedRoadNames).join(', ')}
                    </div>
                  )}
                  {(screenedComparison?.worsenedRoadNames ?? selectedDiff.roadTransitions.worsenedRoadNames).length > 0 && (
                    <div className="text-red-300 bg-red-950/30 border border-red-800/50 rounded px-2 py-1">
                      Worsened to ≥30cm: {(screenedComparison?.worsenedRoadNames ?? selectedDiff.roadTransitions.worsenedRoadNames).join(', ')}
                    </div>
                  )}
                </div>
              )}

              {/* Prominent Adverse Local Ponding Disclosure */}
              {selectedDiff.spatialDeflection.adverseCellCount > 0 && (
                <div className="bg-amber-950/40 border border-amber-600/70 rounded p-2.5 text-[11px] text-amber-200 space-y-1">
                  <div className="flex items-center gap-1.5 font-mono font-bold text-amber-300 text-[10px] uppercase">
                    <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" />
                    Adverse Local Ponding Trade-Off
                  </div>
                  <p className="leading-snug">
                    Produces <strong>+{(selectedDiff.spatialDeflection.maxAdverseDepthIncreaseM * 100).toFixed(1)} cm</strong> additional water across{' '}
                    <strong>{formatAdverseArea(selectedDiff.spatialDeflection.adverseCellCount, dataset.metadata.grid.dx * (dataset.metadata.grid.dy ?? dataset.metadata.grid.dx))}</strong> (deflected volume{' '}
                    {selectedDiff.spatialDeflection.deflectedVolumeM3.toLocaleString()} m³) · sampled from the 50 m solve (upsampled to 64×64).
                  </p>
                </div>
              )}

              {selectedPlanId === 'plan-gamma' && !activeDisruptions.some((d) => d.targetInletId === 'CULVERT-01-BROOKLINE') && (
                <div className="bg-onyx-950 border border-cyan-800/60 rounded px-2.5 py-1.5 text-[11px] text-cyan-200 leading-snug">
                  Brookline Avenue Culvert is currently open (nominal): high-pressure jetting yields +0 m³ incremental drainage until a culvert blockage is reported.
                </div>
              )}

              <p className="text-[11px] text-storm-300 leading-relaxed">
                {selectedDiff.classificationRationale}
              </p>
            </div>
          )}

          {/* Why #1 Won / Why Others Lost Card */}
          {evaluationResult && (
            <div className="bg-onyx-900 border border-onyx-800 rounded-lg p-3.5">
              <div className="flex items-center gap-2 mb-2.5">
                <Trophy className="w-4 h-4 text-amber-400" />
                <span className="font-bold text-sm text-white">
                  Plan Ranking Breakdown · Rank #1:{' '}
                  {(policyRecommendedPlanId || effectiveRanking.recommendedPlanId) === 'plan-alpha'
                    ? 'Plan Alpha'
                    : (policyRecommendedPlanId || effectiveRanking.recommendedPlanId) === 'plan-beta'
                    ? 'Plan Beta'
                    : (policyRecommendedPlanId || effectiveRanking.recommendedPlanId) === 'plan-gamma'
                    ? 'Plan Gamma'
                    : 'Plan Custom'}
                  {maxAdverseRiseCm > 0 ? ` (${maxAdverseRiseCm} cm policy)` : ''}
                </span>
              </div>
              
              <div className="space-y-2 text-[11px]">
                {/* Leading Plan Explanation */}
                {(() => {
                  const recommendedPlanId = policyRecommendedPlanId || effectiveRanking.recommendedPlanId;
                  const recommendedPlan =
                    recommendedPlanId === 'plan-custom' && customPlanDef
                      ? customPlanDef
                      : AUTHORITATIVE_INTERVENTIONS[recommendedPlanId as 'plan-alpha' | 'plan-beta' | 'plan-gamma'];
                  const recommendedDiff =
                    recommendedPlanId === 'plan-custom'
                      ? customPlanDiff
                      : evaluationResult.differentials[recommendedPlanId as 'plan-alpha' | 'plan-beta' | 'plan-gamma'];

                  if (!recommendedPlan || !recommendedDiff) {
                    return (
                      <div className="text-storm-300">
                        No conclusive ranking available for the current scenario.
                      </div>
                    );
                  }

                  const cellAreaM2 = dataset.metadata.grid.dx * (dataset.metadata.grid.dy ?? dataset.metadata.grid.dx);
                  const customOutperformsZeroHarm =
                    recommendedPlanId !== 'plan-custom' &&
                    customPlanDef &&
                    customPlanDiff &&
                    customPlanDiff.classification === 'ADVERSE_LOCAL_DEFLECTION' &&
                    (customPlanDiff.avoidedSurfaceVolumeM3 > recommendedDiff.avoidedSurfaceVolumeM3 ||
                      customPlanDiff.protectedRoadCount > recommendedDiff.protectedRoadCount ||
                      customPlanDiff.improvedHospitalCount > recommendedDiff.improvedHospitalCount);

                  let leadExplanation = '';
                  if (recommendedPlanId === 'plan-custom' && maxAdverseRiseCm > 0 && customPlanDiff && customPlanDef) {
                    leadExplanation = `${customPlanDef.name} ranks #1 under the active ${maxAdverseRiseCm} cm policy tolerance (+${customPlanDiff.avoidedSurfaceVolumeM3.toLocaleString()} m³ avoided, ${customPlanDiff.protectedRoadCount} corridor${customPlanDiff.protectedRoadCount === 1 ? '' : 's'} cleared, +${(customPlanDiff.spatialDeflection.maxAdverseDepthIncreaseM * 100).toFixed(1)} cm localized rise across ${formatAdverseArea(customPlanDiff.spatialDeflection.adverseCellCount, cellAreaM2)}).`;
                  } else if (customOutperformsZeroHarm && customPlanDiff && customPlanDef) {
                    const hospClause = customPlanDiff.improvedHospitalCount > 0
                      ? ` and improves ${customPlanDiff.improvedHospitalCount} hospital access screening${customPlanDiff.improvedHospitalCount === 1 ? '' : 's'}`
                      : '';
                    leadExplanation = `${recommendedPlan.name} (2.0 m³/s pump at [17, 25]) ranks #1 under DELTA's zero-harm rule (0 downstream rise, ${recommendedDiff.avoidedSurfaceVolumeM3.toLocaleString()} m³ avoided). ${customPlanDef.name} (4.0 m³/s pump at [38, 14] + barrier) avoids ${customPlanDiff.avoidedSurfaceVolumeM3.toLocaleString()} m³ and protects ${customPlanDiff.protectedRoadCount} road${customPlanDiff.protectedRoadCount === 1 ? '' : 's'}${hospClause}, but requires Commander Override because its barrier deflects +${(customPlanDiff.spatialDeflection.maxAdverseDepthIncreaseM * 100).toFixed(1)} cm onto ${formatAdverseArea(customPlanDiff.spatialDeflection.adverseCellCount, cellAreaM2)}.`;
                  } else if (recommendedDiff.classification === 'INCONCLUSIVE_NO_EFFECTIVE_PLAN' || recommendedDiff.classification === 'NEGLIGIBLE_IMPACT') {
                    leadExplanation = `${recommendedPlan.name} ranked #1 only relatively (${recommendedDiff.avoidedSurfaceVolumeM3.toLocaleString()} m³ avoided, ${(recommendedDiff.peakDepthReductionM * 100).toFixed(1)} cm peak-depth reduction, ${recommendedDiff.protectedRoadCount} road corridors improved in the 30 cm depth screen), with limited catchment-wide effect. These results do not verify field access.`;
                  } else if (recommendedDiff.improvedHospitalCount > 0 || recommendedDiff.protectedRoadCount > 0) {
                    leadExplanation = `${recommendedPlan.name} reduced modeled surface storage by ${recommendedDiff.avoidedSurfaceVolumeM3.toLocaleString()} m³, moved ${recommendedDiff.protectedRoadCount} critical road corridor${recommendedDiff.protectedRoadCount !== 1 ? 's' : ''} below the 30 cm threshold, and improved access screening at ${recommendedDiff.improvedHospitalCount} hospital site${recommendedDiff.improvedHospitalCount !== 1 ? 's' : ''}. This screening does not verify field access.`;
                  } else if (recommendedDiff.avoidedSurfaceVolumeM3 > 50) {
                    if (recommendedDiff.peakDepthReductionM > 0.05) {
                      leadExplanation = `${recommendedPlan.name} reduced modeled surface storage by ${recommendedDiff.avoidedSurfaceVolumeM3.toLocaleString()} m³ and peak depth by ${(recommendedDiff.peakDepthReductionM * 100).toFixed(1)} cm. This screening does not verify road or vehicle access.`;
                    } else {
                      leadExplanation = `${recommendedPlan.name} reduced modeled surface storage by ${recommendedDiff.avoidedSurfaceVolumeM3.toLocaleString()} m³. This screening does not verify road or vehicle access.`;
                    }
                  } else {
                    leadExplanation = `${recommendedPlan.name} delivered the strongest modeled hydraulic result in this scenario.`;
                  }

                  return (
                    <div className="text-storm-100">
                      {leadExplanation}
                    </div>
                  );
                })()}

                {/* Other Plans Explanation */}
                {((hasPlanCustom ? ['plan-alpha', 'plan-beta', 'plan-gamma', 'plan-custom'] : ['plan-alpha', 'plan-beta', 'plan-gamma']) as PlanId[]).map((planId) => {
                  if (planId === effectiveRanking.recommendedPlanId) return null;

                  const plan =
                    planId === 'plan-custom' && customPlanDef
                      ? customPlanDef
                      : AUTHORITATIVE_INTERVENTIONS[planId as 'plan-alpha' | 'plan-beta' | 'plan-gamma'];
                  const diff =
                    planId === 'plan-custom'
                      ? customPlanDiff
                      : evaluationResult.differentials[planId as 'plan-alpha' | 'plan-beta' | 'plan-gamma'];

                  if (!plan || !diff) return null;

                  const cellAreaM2 = dataset.metadata.grid.dx * (dataset.metadata.grid.dy ?? dataset.metadata.grid.dx);
                  let reason = '';
                  if (planId === 'plan-custom' && diff.classification === 'ADVERSE_LOCAL_DEFLECTION') {
                    reason = `ranked below Rank #1 under the zero-harm rule (requires Commander Override due to +${(diff.spatialDeflection.maxAdverseDepthIncreaseM * 100).toFixed(1)} cm rise across ${formatAdverseArea(diff.spatialDeflection.adverseCellCount, cellAreaM2)}), despite avoiding ${diff.avoidedSurfaceVolumeM3.toLocaleString()} m³ and protecting ${diff.protectedRoadCount} corridor${diff.protectedRoadCount === 1 ? '' : 's'}`;
                  } else if (planId === 'plan-alpha') {
                    reason = diff.spatialDeflection?.adverseCellCount > 0
                      ? `diverts flow along Francis St without removing total catchment volume and caused localized rise across ${formatAdverseArea(diff.spatialDeflection.adverseCellCount, cellAreaM2)}`
                      : 'diverts flow along Francis St without removing total catchment volume';
                  } else if (diff.avoidedSurfaceVolumeM3 < 50 && diff.protectedRoadCount < 1) {
                    reason = 'provided minimal flood reduction across this storm';
                  } else if (diff.spatialDeflection?.adverseCellCount > 0 && diff.avoidedSurfaceVolumeM3 <= 0) {
                    reason = `caused localized rise across ${formatAdverseArea(diff.spatialDeflection.adverseCellCount, cellAreaM2)}`;
                  } else {
                    reason = `avoided ${diff.avoidedSurfaceVolumeM3.toLocaleString()} m³ (${diff.protectedRoadCount} road${diff.protectedRoadCount === 1 ? '' : 's'} protected), behind Rank #1`;
                  }

                  return (
                    <div key={planId} className="text-storm-300 pl-2 border-l border-onyx-700">
                      <span className="text-storm-200">{plan.name}</span> {planId === 'plan-custom' && diff.classification === 'ADVERSE_LOCAL_DEFLECTION' ? reason : `ranked lower because it ${reason}`}.
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 2. Discrete Time-to-Threshold Screening Analysis (Strictly Solver-Derived) */}
          {selectedDiff?.temporalThresholds && (
            <div className="bg-onyx-900 border border-onyx-800 rounded">
              <button
                type="button"
                onClick={() => setShowTemporalSection((v) => !v)}
                aria-expanded={showTemporalSection}
                className="w-full px-3.5 py-2.5 flex items-center justify-between text-[11px] font-mono text-storm-200 hover:text-white"
              >
                <span className="flex items-center gap-1.5 font-bold uppercase tracking-wider">
                  <Clock className="w-3.5 h-3.5 text-cyan-400" />
                  Screening Threshold Timing (Δt={selectedDiff.temporalThresholds.dtMacroSeconds}s)
                </span>
                <span className="inline-flex items-center gap-1 text-[10px] text-cyan-300 font-semibold shrink-0">
                  <span>{showTemporalSection ? 'Collapse' : 'Expand'}</span>
                  {showTemporalSection ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </span>
              </button>

              {showTemporalSection && (
                <div className="px-3.5 pb-3 pt-1 border-t border-onyx-800 space-y-2 text-[11px]">
                  <div className="grid grid-cols-3 gap-1.5 font-mono text-[10px]">
                    <div className="bg-onyx-950 border border-onyx-800 rounded p-1.5 text-center">
                      <span className="text-storm-300 block">Avoided ≥30cm</span>
                      <span className="text-emerald-400 font-bold text-xs">
                        {selectedDiff.temporalThresholds.avoided30cmRoadCount}
                      </span>
                    </div>
                    <div className="bg-onyx-950 border border-onyx-800 rounded p-1.5 text-center">
                      <span className="text-storm-300 block">Delayed ≥30cm</span>
                      <span className="text-cyan-300 font-bold text-xs">
                        {selectedDiff.temporalThresholds.delayed30cmRoadCount}
                      </span>
                    </div>
                    <div className="bg-onyx-950 border border-onyx-800 rounded p-1.5 text-center">
                      <span className="text-storm-300 block">Earlier/New</span>
                      <span className="text-amber-300 font-bold text-xs">
                        {selectedDiff.temporalThresholds.acceleratedOrNewlyCrossed30cmRoadCount}
                      </span>
                    </div>
                  </div>

                  {selectedDiff.temporalThresholds.road30cmComparisons.length > 0 ? (
                    <div className="max-h-40 overflow-y-auto space-y-1 font-mono text-[10px]">
                      {selectedDiff.temporalThresholds.road30cmComparisons.slice(0, 8).map((c) => (
                        <div
                          key={c.assetId}
                          className="flex items-center justify-between gap-2 bg-onyx-950 border border-onyx-850 rounded px-2 py-1"
                        >
                          <span className="text-storm-200 truncate">{c.assetName}</span>
                          <span className="flex-shrink-0 text-right">
                            <span className="text-storm-300">
                              {formatSecondsCompact(c.baselineCrossingSeconds)} → {formatSecondsCompact(c.planCrossingSeconds)}
                            </span>{' '}
                            <span
                              className={`font-bold ${
                                c.outcome === 'AVOIDED'
                                  ? 'text-emerald-400'
                                  : c.outcome === 'DELAYED'
                                  ? 'text-cyan-300'
                                  : c.outcome === 'ACCELERATED' || c.outcome === 'NEWLY_CROSSED'
                                  ? 'text-amber-300'
                                  : 'text-storm-300'
                              }`}
                            >
                              [{c.outcome === 'DELAYED' && c.deltaSeconds ? `+${formatSecondsCompact(c.deltaSeconds)}` : c.outcome}]
                            </span>
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-[10px] font-mono text-storm-300 bg-onyx-950 border border-onyx-850 rounded px-2.5 py-2">
                      No critical road segments crossed the 30 cm screening tier during this simulated horizon.
                    </div>
                  )}

                  <p className="text-[10px] text-storm-300 leading-snug">
                    {selectedDiff.temporalThresholds.disclosure}
                  </p>
                </div>
              )}
            </div>
          )}

          {/* 3. Collapsible Full 3-Plan Evidence & Model Limitations Drawer */}
          <div className="bg-onyx-900 border border-onyx-800 rounded">
            <button
              type="button"
              onClick={() => setShowFullComparisonDrawer((v) => !v)}
              aria-expanded={showFullComparisonDrawer}
              className="w-full px-3.5 py-2.5 flex items-center justify-between text-[11px] font-mono text-storm-300 hover:text-white"
            >
              <span className="font-bold uppercase tracking-wider">
                Comparative Evidence &amp; Limitations
              </span>
              <span className="inline-flex items-center gap-1 text-[10px] text-cyan-300 font-semibold shrink-0">
                <span>{showFullComparisonDrawer ? 'Collapse' : 'Expand'}</span>
                {showFullComparisonDrawer ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </span>
            </button>
            {showFullComparisonDrawer && evaluationResult && (
              <div className="px-3.5 pb-3 pt-1 border-t border-onyx-800 space-y-2 text-[11px] text-storm-300">
                <div className="text-[10px] font-mono text-amber-300">
                  Screening Threshold Disclosure: DELTA uses a ≥50 m³ avoided-storage screening threshold (not an empirical statutory standard).
                </div>
                <div className="space-y-1">
                  {evaluationResult.comparison.keyFindings.map((f, idx) => (
                    <div key={idx} className="text-[11px] text-storm-300">
                      • {f}
                    </div>
                  ))}
                </div>
                <div className="text-[10px] text-storm-300 pt-1 border-t border-onyx-800">
                  Culvert CULVERT-01-BROOKLINE is modelled as a road-deck point sink on cell [17, 26] (12.5 m³/s screening heuristic).
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Always-Visible Hospital & Road Access Impact Summary Table */}
      {evaluationResult && selectedPlanMetrics && (
        <div className="bg-onyx-900 border border-onyx-800 rounded p-3.5 space-y-3" data-testid="hospital-road-impact-table">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-white">
              Hospital &amp; Road Access Impact ({planShortLabel} vs Current Situation)
            </span>
            <span className="text-[10px] font-mono text-storm-300">
              Screening thresholds: ≥15 cm Caution · ≥30 cm Impassable (verify field access) · sampled from the 50 m solve (upsampled to 64×64)
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 text-[11px] font-mono">
            {/* Hospitals */}
            <div className="bg-onyx-950 border border-onyx-800 rounded overflow-hidden">
              <div className="px-2.5 py-1.5 bg-onyx-900 border-b border-onyx-800 text-[10px] font-bold uppercase text-storm-200">
                Critical Healthcare Facilities ({(screenedComparison?.baseHospitals ?? evaluationResult.baseline.hospitals).filter((h) => h.status !== 'ACCESSIBLE').length} → {(screenedComparison?.planHospitals ?? selectedPlanMetrics.hospitals).filter((h) => h.status !== 'ACCESSIBLE').length} at risk)
              </div>
              <div className="divide-y divide-onyx-850">
                {(screenedComparison?.baseHospitals ?? evaluationResult.baseline.hospitals).map((baseH, idx) => {
                  const planH = (screenedComparison?.planHospitals ?? selectedPlanMetrics.hospitals)[idx];
                  const improved = baseH.status !== 'ACCESSIBLE' && planH && planH.status === 'ACCESSIBLE';
                  const statusTone = (status: string) =>
                    status === 'ACCESSIBLE'
                      ? 'text-emerald-400'
                      : status === 'CAUTION_PERIMETER_PONDING'
                      ? 'text-amber-300'
                      : 'text-red-400';
                  const statusLabel = (status: string) =>
                    status === 'ACCESSIBLE' ? 'ACCESSIBLE' : status === 'CAUTION_PERIMETER_PONDING' ? 'CAUTION' : 'AT RISK';
                  return (
                    <div key={baseH.name} className="px-2.5 py-1.5 flex items-center justify-between gap-2">
                      <span className="text-storm-100 truncate">{baseH.name}</span>
                      <span className="shrink-0 flex items-center gap-1.5 text-[10px]">
                        <span className={statusTone(baseH.status)}>{statusLabel(baseH.status)}</span>
                        <span className="text-storm-400">→</span>
                        <span className={`${statusTone(planH?.status || baseH.status)} font-bold`}>
                          {statusLabel(planH?.status || baseH.status)}
                        </span>
                        {improved && <span className="px-1 rounded bg-emerald-950 text-emerald-300 border border-emerald-700/60">CLEARED</span>}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Top Affected Roads */}
            <div className="bg-onyx-950 border border-onyx-800 rounded overflow-hidden">
              <div className="px-2.5 py-1.5 bg-onyx-900 border-b border-onyx-800 text-[10px] font-bold uppercase text-storm-200">
                Key Emergency Corridors ({screenedComparison?.baseImpassableCount ?? evaluationResult.baseline.impassableRoadCount} → {screenedComparison?.planImpassableCount ?? selectedPlanMetrics.impassableRoadCount} ≥30 cm)
              </div>
              <div className="divide-y divide-onyx-850">
                {(() => {
                  // Aggregate by unique corridor name (max depth across segments) so table rows match countImpassableCorridors 1-to-1
                  const byCorridor = new Map<string, { name: string; roadId: string; baseMaxM: number; planMaxM: number }>();
                  const baseRoadsList = screenedComparison?.baseRoads ?? evaluationResult.baseline.roads;
                  const planRoadsList = screenedComparison?.planRoads ?? selectedPlanMetrics.roads;
                  for (const baseR of baseRoadsList) {
                    const planR = planRoadsList.find((r) => r.roadId === baseR.roadId);
                    const planDepth = planR?.maxDepthM ?? baseR.maxDepthM;
                    const existing = byCorridor.get(baseR.name);
                    if (!existing) {
                      byCorridor.set(baseR.name, { name: baseR.name, roadId: baseR.roadId, baseMaxM: baseR.maxDepthM, planMaxM: planDepth });
                    } else {
                      if (baseR.maxDepthM > existing.baseMaxM) existing.baseMaxM = baseR.maxDepthM;
                      if (planDepth > existing.planMaxM) existing.planMaxM = planDepth;
                    }
                  }
                  const sortedCorridors = Array.from(byCorridor.values()).sort((a, b) => b.baseMaxM - a.baseMaxM);
                  const impassableRows = sortedCorridors.filter((c) => c.baseMaxM >= 0.30);
                  const displayCorridors = impassableRows.length >= 5 ? impassableRows : sortedCorridors.slice(0, 5);
                  return displayCorridors.map((c) => {
                    const baseCm = (c.baseMaxM * 100).toFixed(1);
                    const planCm = (c.planMaxM * 100).toFixed(1);
                    const clearedBelow30 = c.baseMaxM >= 0.30 && c.planMaxM < 0.30;
                    const dropped = c.planMaxM < c.baseMaxM - 0.005;
                    return (
                      <div key={c.name} className="px-2.5 py-1.5 flex items-center justify-between gap-2">
                        <span className="text-storm-100 truncate" title={`${c.name} (${c.roadId})`}>{c.name}</span>
                        <span className="shrink-0 flex items-center gap-1.5 text-[10px]">
                          <span className={c.baseMaxM >= 0.30 ? 'text-red-400' : c.baseMaxM >= 0.15 ? 'text-amber-300' : 'text-emerald-400'}>
                            {baseCm}cm
                          </span>
                          <span className="text-storm-400">→</span>
                          <span className={`font-bold ${clearedBelow30 ? 'text-emerald-300' : dropped ? 'text-cyan-300' : 'text-storm-200'}`}>
                            {planCm}cm
                          </span>
                        </span>
                      </div>
                    );
                  });
                })()}
              </div>
            </div>
          </div>
          <div className="text-[10px] font-mono text-storm-300 pt-1">
            Placement-occupied cells (barrier/pump footprint) are excluded from road and hospital screening statistics.
          </div>
        </div>
      )}

      {/* Human Commander Decision Authorization Modal (portaled to body so backdrop-blur ancestors never trap fixed positioning) */}
      {isApprovalModalOpen && evaluationResult && selectedDiff && (() => {
        const modalNode = (
          <div
            className="fixed inset-0 z-50 bg-onyx-950/85 backdrop-blur-sm flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="approve-decision-modal-title"
          >
            <div className="bg-onyx-900 border border-onyx-700 rounded-lg max-w-xl w-full max-h-[90vh] overflow-y-auto p-5 space-y-4 font-mono text-xs shadow-2xl">
              <div className="flex items-center justify-between border-b border-onyx-800 pb-3">
                <div id="approve-decision-modal-title" className="flex items-center gap-2 text-sm font-bold text-white">
                  <ShieldCheck className="w-5 h-5 text-safety-orange" />
                  <span>Approve Decision &amp; Record It</span>
                </div>
                <button
                  type="button"
                  aria-label="Close approval modal"
                  onClick={() => setIsApprovalModalOpen(false)}
                  className="text-storm-300 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

            {approvalError && (
              <div className="bg-red-950/60 border border-red-700 rounded p-2.5 text-red-200 text-[11px]">
                {approvalError}
              </div>
            )}

            {(policyRecommendedPlanId || effectiveRanking.recommendedPlanId) && selectedPlanId !== (policyRecommendedPlanId || effectiveRanking.recommendedPlanId) ? (
              <div className="bg-amber-950/50 border border-amber-600/80 rounded p-2.5 text-amber-200 text-[11px] space-y-1">
                <div className="font-bold text-amber-300 uppercase">
                  Commander Override: Non-#1 Plan Selected
                </div>
                <p className="font-sans leading-snug">
                  The solver ranked{' '}
                  <strong>
                    {(policyRecommendedPlanId || effectiveRanking.recommendedPlanId) === 'plan-custom' && customPlanDef
                      ? customPlanDef.name
                      : AUTHORITATIVE_INTERVENTIONS[(policyRecommendedPlanId || effectiveRanking.recommendedPlanId) as 'plan-alpha' | 'plan-beta' | 'plan-gamma']?.name}
                  </strong>{' '}
                  #1 for this scenario. Document your engineering rationale below before recording this override.
                </p>
              </div>
            ) : selectedPlanId === 'plan-custom' && maxAdverseRiseCm > 0 ? (
              <div className="bg-cyan-950/50 border border-cyan-600/80 rounded p-2.5 text-cyan-200 text-[11px] space-y-1">
                <div className="font-bold text-cyan-300 uppercase">
                  Policy Tolerance Active ({maxAdverseRiseCm} cm): Plan Custom Ranked #1
                </div>
                <p className="font-sans leading-snug">
                  Under the selected {maxAdverseRiseCm} cm policy tolerance, Plan Custom ranks #1. Confirm your engineering rationale for the localized deflection below before recording.
                </p>
              </div>
            ) : null}

            <div className="bg-onyx-950 border border-onyx-800 rounded-md p-3.5 space-y-3 text-[11px]">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pb-2.5 border-b border-onyx-800/80">
                <div className="space-y-1">
                  <span className="text-[9px] uppercase tracking-wider text-storm-400 block">Selected Plan &amp; Storm</span>
                  <div className="text-white font-bold leading-snug">{selectedPlanDef.name}</div>
                  <div className="text-storm-300 text-[10px]">{evaluationResult.simulationMetadata.profileLabel}</div>
                </div>
                <div className="space-y-1 sm:text-right">
                  <span className="text-[9px] uppercase tracking-wider text-storm-400 block">Scenario Integrity</span>
                  <div className="text-cyan-300 font-bold break-all">{activeScenarioHash}</div>
                  <div className="text-storm-300 text-[10px]">
                    Disruptions:{' '}
                    {activeDisruptions.length > 0
                      ? activeDisruptions.map((d) => d.name.replace(/\s*\(.*?\)/g, '')).join(', ')
                      : 'None (Nominal)'}
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2.5">
                <div className="bg-onyx-900/90 border border-onyx-800 rounded p-2">
                  <span className="text-[9px] uppercase text-storm-300 block">Avoided Volume</span>
                  <span className="text-emerald-400 font-bold text-xs">
                    {selectedDiff.avoidedSurfaceVolumeM3 >= 0 ? '+' : ''}{selectedDiff.avoidedSurfaceVolumeM3.toLocaleString()} m³
                  </span>
                </div>
                <div className="bg-onyx-900/90 border border-onyx-800 rounded p-2">
                  <span className="text-[9px] uppercase text-storm-300 block">Peak Drop (river channel cell)</span>
                  <span className="text-white font-bold text-xs">
                    {formatPeakDepthDeltaCm(selectedDiff.peakDepthReductionM)}
                  </span>
                </div>
                <div className="bg-onyx-900/90 border border-onyx-800 rounded p-2">
                  <span className="text-[9px] uppercase text-storm-300 block">Localized Diversion</span>
                  <span className="text-amber-300 font-bold text-xs">
                    {selectedDiff.spatialDeflection.adverseCellCount > 0
                      ? `~${((selectedDiff.spatialDeflection.adverseCellCount * dataset.metadata.grid.dx * (dataset.metadata.grid.dy ?? dataset.metadata.grid.dx)) / 10000).toFixed(2)} ha (${selectedDiff.spatialDeflection.adverseCellCount} grid cells)`
                      : 'None'}
                  </span>
                </div>
              </div>
              {(selectedPlanId === 'plan-beta' || selectedPlanId === 'plan-custom') && (
                <div className="text-[10px] font-sans text-cyan-200/90 pt-1 border-t border-onyx-800/70">
                  Pump array assumed running at rated flow from T+0 for the full storm.
                </div>
              )}
            </div>

            <div className="pt-1 space-y-2">
              <label className="flex items-center gap-2 text-[11px] text-storm-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={publishToConfluence}
                  onChange={(e) => {
                    confluenceUserToggledRef.current = true;
                    setPublishToConfluence(e.target.checked);
                  }}
                />
                <span>Publish audit playbook to Confluence</span>
              </label>
              {publishToConfluence && (
                <div className="space-y-1">
                  <div className="text-[10px] text-storm-300">
                    Target Confluence space:{' '}
                    <span className={confluenceSpaceKey.trim() ? 'text-cyan-300 font-bold' : 'text-amber-300'}>
                      {confluenceSpaceKey.trim() || 'Enter space key (required)'}
                    </span>
                  </div>
                  <input type="text" value={confluenceSpaceKey} onChange={(e) => setConfluenceSpaceKey(e.target.value)} placeholder="Enter Confluence space key (e.g. OPS) - required to publish" aria-label="Confluence space key (required)" className="w-full bg-onyx-950 border border-onyx-700 rounded px-2.5 py-1.5 text-[11px] text-storm-100 placeholder-storm-500 focus:outline-none focus:border-cyan-500" />
                </div>
              )}
              {confluenceNotice && <div className="text-[11px] text-cyan-300">{confluenceNotice}</div>}
            </div>

            <div className="space-y-1">
              <label className="block text-storm-300 font-bold text-[11px]">
                Engineering Rationale &amp; Justification <span className="text-red-400">*</span>
              </label>
              <textarea
                value={engineeringRationale}
                onChange={(e) => setEngineeringRationale(e.target.value)}
                rows={4}
                className="w-full bg-onyx-950 border border-onyx-700 rounded p-2.5 text-storm-100 text-xs font-sans focus:outline-none focus:border-safety-orange"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-onyx-800">
              <button
                type="button"
                onClick={() => setIsApprovalModalOpen(false)}
                disabled={isSubmitting}
                className="px-3.5 py-1.5 rounded bg-onyx-800 hover:bg-onyx-700 text-storm-300 font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isSubmitting || engineeringRationale.trim().length < 5}
                onClick={handleConfirmDecision}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded bg-safety-orange hover:bg-orange-600 disabled:opacity-50 text-white font-bold"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>{isSubmitting ? 'Recording...' : 'Confirm & Record Decision'}</span>
              </button>
            </div>
          </div>
        </div>
        );
        return typeof document !== 'undefined' ? createPortal(modalNode, document.body) : modalNode;
      })()}
    </div>
  );
};
