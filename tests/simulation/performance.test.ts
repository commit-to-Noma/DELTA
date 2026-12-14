import { describe, expect, it } from 'vitest';
import { loadBostonCatchment } from '../../src/data/catchmentLoader';
import {
  AUTHORITATIVE_STRESS_PROFILES,
  createPeakBurstScreeningProfile,
  executeMultiScenarioEvaluationAsync
} from '../../src/simulation/interventionEngine';

describe('30-minute peak-burst evaluation performance', () => {
  it('evaluates Baseline and all three plans within eight seconds and preserves mass balance', async () => {
    const dataset = loadBostonCatchment();
    const profile = createPeakBurstScreeningProfile(AUTHORITATIVE_STRESS_PROFILES['reference-noaa-50yr']);
    const progress: { scenarioIndex: number; overallPercent: number }[] = [];
    const start = performance.now();

    const result = await executeMultiScenarioEvaluationAsync(
      dataset,
      profile,
      profile.rainfallIntensityMmPerHour ?? profile.totalRainfallMm / profile.durationHours,
      60,
      ['disruption-brookline-culvert'],
      { maxSubStepSeconds: 4.0 },
      { onProgress: (event) => progress.push(event) }
    );

    const durationMs = performance.now() - start;
    const scenarios = [result.baseline, result.planAlpha, result.planBeta, result.planGamma];

    expect(result.simulationMetadata.simulatedDurationSeconds).toBe(1800);
    expect(result.simulationMetadata.totalRainfallMm).toBeCloseTo(17.4696, 4);
    expect(result.simulationMetadata.profileLabel).toContain('30-min peak-storm screening window (1,800 s)');
    expect(durationMs, `Full four-scenario peak-burst evaluation took ${durationMs.toFixed(1)} ms`).toBeLessThan(8000);
    expect(scenarios.map((scenario) => scenario.scenarioId)).toEqual([
      'baseline-emergency',
      'plan-alpha',
      'plan-beta',
      'plan-gamma'
    ]);
    expect(scenarios.every((scenario) => scenario.waterDepth.length === dataset.metadata.grid.nx * dataset.metadata.grid.ny)).toBe(true);
    expect(scenarios.every((scenario) => scenario.relativeConservationError < 1e-10)).toBe(true);
    expect(Object.keys(result.differentials)).toEqual([
      'plan-alpha',
      'plan-beta',
      'plan-gamma',
      'planAlpha',
      'planBeta',
      'planGamma'
    ]);
    expect(Array.from(new Set(progress.map((event) => event.scenarioIndex))).sort()).toEqual([1, 2, 3, 4]);
    expect(progress[progress.length - 1].overallPercent).toBe(100);
    expect(progress.every((event, index) => index === 0 || event.overallPercent >= progress[index - 1].overallPercent)).toBe(true);

    console.info(`Full four-scenario peak-burst evaluation: ${durationMs.toFixed(1)} ms`);
  }, 30000);

  it('aborts an in-progress evaluation when its signal is cancelled', async () => {
    const controller = new AbortController();
    const profile = AUTHORITATIVE_STRESS_PROFILES['reference-noaa-50yr'];
    const onProgress = () => controller.abort();

    await expect(
      executeMultiScenarioEvaluationAsync(
        loadBostonCatchment(),
        profile,
        profile.rainfallIntensityMmPerHour ?? profile.totalRainfallMm / profile.durationHours,
        60,
        ['disruption-brookline-culvert'],
        { maxSubStepSeconds: 4.0 },
        { signal: controller.signal, onProgress }
      )
    ).rejects.toMatchObject({ name: 'AbortError' });
  }, 30000);
});
