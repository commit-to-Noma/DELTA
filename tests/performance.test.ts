import { describe, expect, it } from 'vitest';
import { loadBostonCatchment } from '../src/data/catchmentLoader';
import {
  AUTHORITATIVE_STRESS_PROFILES,
  executeMultiScenarioEvaluationAsync
} from '../src/simulation/interventionEngine';

const runFullBenchmark = process.env.RUN_FULL_NOAA_PERF === '1';
const fullBenchmarkTest = runFullBenchmark ? it : it.skip;

describe('Full NOAA evaluation performance', () => {
  fullBenchmarkTest('evaluates Baseline and all three plans within eight seconds and preserves mass balance', async () => {
    const dataset = loadBostonCatchment();
    const profile = AUTHORITATIVE_STRESS_PROFILES['reference-noaa-50yr'];
    const progress: number[] = [];
    const start = performance.now();

    const result = await executeMultiScenarioEvaluationAsync(
      dataset,
      profile,
      profile.rainfallIntensityMmPerHour ?? profile.totalRainfallMm / profile.durationHours,
      60,
      ['disruption-brookline-culvert'],
      { maxSubStepSeconds: 4.0 },
      { onProgress: (event) => progress.push(event.overallPercent) }
    );

    const durationMs = performance.now() - start;
    const scenarios = [result.baseline, result.planAlpha, result.planBeta, result.planGamma];

    expect(durationMs, `Full NOAA four-scenario evaluation took ${durationMs.toFixed(1)} ms`).toBeLessThan(8000);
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
    expect(progress.length).toBeGreaterThan(0);
    expect(progress[progress.length - 1]).toBe(100);
    expect(progress.every((value, index) => index === 0 || value >= progress[index - 1])).toBe(true);

    console.info(`Full NOAA four-scenario evaluation: ${durationMs.toFixed(1)} ms`);
  }, 600000);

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
  }, 10000);
});
