import { describe, expect, it } from 'vitest';
import { loadBostonCatchment } from '../../src/data/catchmentLoader';
import {
  evaluateHospitalAccess,
  evaluateRoadPassability,
  executeSpatialDisruptionComparison
} from '../../src/simulation/disruptionEngine';
import { countImpassableCorridors } from '../../src/simulation/impassableCorridors';
import {
  AUTHORITATIVE_STRESS_PROFILES,
  evaluateCustomPlanOnExactGridAsync,
  executeMultiScenarioEvaluationAsync,
  type PlanDifferential
} from '../../src/simulation/interventionEngine';
import { computeOptimalSandboxPlacements } from '../../src/simulation/customSandbox';
import { formatAdverseArea, rankCandidatePlans } from '../../src/components/shell/views/InterventionsView';

describe('Step 2 Full-Storm Consistency, Plan Custom 64x64 Parity & 4-Plan Ranking', () => {
  it('matches Step 1 baseline hazards under full 6-hour 50-year storm and produces substantial intervention impact', async () => {
    const dataset = loadBostonCatchment();
    const profile = AUTHORITATIVE_STRESS_PROFILES['reference-noaa-50yr'];
    const disruptions = ['disruption-brookline-culvert', 'disruption-fenway-choke'];

    const step1 = executeSpatialDisruptionComparison(dataset, disruptions, profile, 60.0);
    const step2 = await executeMultiScenarioEvaluationAsync(
      dataset,
      profile,
      profile.totalRainfallMm / profile.durationHours,
      60.0,
      disruptions,
      { maxSubStepSeconds: 5.0, coarsenFactor: 2 }
    );

    expect(step2.baseline.currentStorageM3).toBe(step1.disrupted.currentStorageM3);
    expect(step2.baseline.impassableRoadCount).toBe(step1.disrupted.impassableRoadCount);
    expect(step2.baseline.atRiskHospitalCount).toBe(step1.disrupted.atRiskHospitalCount);
    expect(step2.baseline.impassableRoadCount).toBeGreaterThan(0);
    expect(step2.baseline.atRiskHospitalCount).toBeGreaterThan(0);

    // Plan Beta & Plan Gamma operate on real ponded runoff on the 2.56 km² (25m x 25m) grid
    expect(step2.differentials['plan-beta'].avoidedSurfaceVolumeM3).toBeGreaterThan(400);
    expect(step2.differentials['plan-gamma'].avoidedSurfaceVolumeM3).toBeGreaterThan(400);

    // Exact 64x64 grid parity for Plan Custom
    const suggested = computeOptimalSandboxPlacements(dataset, step1.disrupted.waterDepth, step1.activeDisruptions);
    expect(suggested.length).toBeGreaterThan(0);

    const customEval = await evaluateCustomPlanOnExactGridAsync(
      dataset,
      profile,
      disruptions,
      suggested,
      step2.baseline,
      60.0,
      { maxSubStepSeconds: 5.0, coarsenFactor: 2 }
    );

    expect(customEval.metrics.waterDepth.length).toBe(step2.baseline.waterDepth.length);
    expect(customEval.differential.planId).toBe('plan-custom');
    expect(customEval.differential.avoidedSurfaceVolumeM3).toBeLessThanOrEqual(step2.baseline.currentStorageM3);
    expect(customEval.differential.avoidedSurfaceVolumeM3).toBeGreaterThan(0);
    expect(customEval.differential.inletDrainageAccounting.interventionSinkExtractionM3).toBeGreaterThan(0);
  }, 120000);

  it('formats adverse area into hectares, square meters, and grid cells', () => {
    expect(formatAdverseArea(4, 25.0 * 25.0)).toBe('~0.25 ha (~2,500 m² · 4 grid cells)');
    expect(formatAdverseArea(1, 25.0 * 25.0)).toBe('~0.06 ha (~625 m² · 1 grid cell)');
  });

  it('ranks Plan Custom #1 when it outperforms Alpha, Beta, and Gamma', () => {
    const baseDiff = (planId: PlanDifferential['planId'], avoided: number, roads: number, hospitals: number, adverse: number): PlanDifferential => ({
      planId,
      name: planId,
      avoidedSurfaceVolumeM3: avoided,
      peakDepthReductionM: 0.05,
      protectedRoadCount: roads,
      protectedRoadNames: [],
      roadTransitions: { improvedRoadNames: [], worsenedRoadNames: [], netProtectedRoadCount: roads },
      hospitalImprovements: [],
      improvedHospitalCount: hospitals,
      spatialDeflection: { adverseCellCount: adverse, adverseAreaM2: adverse * 625, maxAdverseDepthIncreaseM: 0.02, deflectedVolumeM3: 0 },
      inletDrainageAccounting: {
        totalCatchmentDrainageM3: 1000,
        backgroundInletDrainageM3: 500,
        interventionSinkExtractionM3: avoided,
        incrementalDrainageM3: avoided,
        avoidedSurfaceStorageM3: avoided
      },
      temporalThresholds: {
        dtMacroSeconds: 60,
        road30cmComparisons: [],
        road15cmComparisons: [],
        hospital30cmComparisons: [],
        avoided30cmRoadCount: 0,
        delayed30cmRoadCount: 0,
        acceleratedOrNewlyCrossed30cmRoadCount: 0,
        disclosure: ''
      },
      classification: avoided >= 50 ? 'MEASURABLE_BENEFIT' : 'NEGLIGIBLE_IMPACT',
      classificationRationale: ''
    });

    const ranked = rankCandidatePlans({
      'plan-alpha': baseDiff('plan-alpha', -10, 0, 0, 12),
      'plan-beta': baseDiff('plan-beta', 1500, 1, 0, 0),
      'plan-gamma': baseDiff('plan-gamma', 2200, 1, 0, 0),
      'plan-custom': baseDiff('plan-custom', 3800, 2, 1, 0)
    });

    expect(ranked.recommendedPlanId).toBe('plan-custom');
    expect(ranked.orderedPlanIds[0]).toBe('plan-custom');
  });

  it('excludes placement-occupied cells from road/hospital screening stats, removing the BCH/Longwood CLEARED artefact on Plan Custom', async () => {
    const dataset = loadBostonCatchment();
    const profile = AUTHORITATIVE_STRESS_PROFILES['reference-noaa-50yr'];
    const disruptions = ['disruption-brookline-culvert', 'disruption-fenway-choke', 'disruption-sump-loss'];
    const step1 = executeSpatialDisruptionComparison(dataset, disruptions, profile, 60.0);
    const suggested = computeOptimalSandboxPlacements(dataset, step1.disrupted.waterDepth, step1.activeDisruptions);
    const step2 = await executeMultiScenarioEvaluationAsync(
      dataset,
      profile,
      profile.totalRainfallMm / profile.durationHours,
      60.0,
      disruptions,
      { maxSubStepSeconds: 5.0, coarsenFactor: 2 }
    );
    const custom = await evaluateCustomPlanOnExactGridAsync(
      dataset,
      profile,
      disruptions,
      suggested,
      step2.baseline,
      60.0,
      { maxSubStepSeconds: 5.0, coarsenFactor: 2 }
    );

    const nx = dataset.metadata.grid.nx;
    const excludedCells = new Set(
      suggested
        .filter((a) => a.type === 'BARRIER' || a.type === 'PUMP')
        .map((a) => a.row * nx + a.col)
    );

    const baseHosp = evaluateHospitalAccess(dataset, step2.baseline.waterDepth, excludedCells);
    const planHosp = evaluateHospitalAccess(dataset, custom.metrics.waterDepth, excludedCells);
    const baseRoads = evaluateRoadPassability(dataset, step2.baseline.waterDepth, undefined, excludedCells);
    const planRoads = evaluateRoadPassability(dataset, custom.metrics.waterDepth, undefined, excludedCells);

    expect(baseHosp.filter((h) => h.status !== 'ACCESSIBLE').length).toBe(
      planHosp.filter((h) => h.status !== 'ACCESSIBLE').length
    );
    expect(countImpassableCorridors(baseRoads)).toBe(countImpassableCorridors(planRoads));
  }, 120000);
});
