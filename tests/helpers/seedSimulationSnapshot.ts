import { getStorageClient } from '../../src/resolvers/decisionStorage.js';
import {
  interventionEvaluationKey,
  simulationSnapshotKey,
  verifyCanonicalScenarioHash
} from '../../src/resolvers/simulationValidation.js';

export async function seedSimulationSnapshots(...scenarioHashes: string[]): Promise<void> {
  await seedSimulationSnapshotsIn(getStorageClient(), ...scenarioHashes);
}

export async function seedSimulationSnapshotsIn(
  storage: { set(key: string, value: unknown): Promise<void> },
  ...scenarioHashes: string[]
): Promise<void> {
  for (const scenarioHash of scenarioHashes) {
    await storage.set(simulationSnapshotKey(scenarioHash), {
      sector: 'Test catchment',
      stormId: 'test-run',
      stormLabel: 'Test run',
      elapsedSimulationSeconds: 60,
      cumulativeRainfallMm: 10,
      currentRainfallMmPerHour: 10,
      totalWaterVolumeM3: 10,
      totalDrainedM3: 3,
      currentStorageM3: 7,
      maxWaterDepthM: 0.1,
      impassableRoadsCount: 0,
      atRiskFacilities: [],
      scenarioHash,
      savedAt: new Date().toISOString(),
      schemaVersion: '1.1.0',
      snapshotValidation: 'bounds-v1'
    });
  }
}

export async function seedDecisionEvaluation(decision: {
  scenarioHash: string;
  canonicalScenario: Record<string, unknown>;
  chosenPlan: { planId: string };
  baselineMetrics?: Record<string, unknown>;
  interventionMetrics?: Record<string, unknown>;
  differentialMetrics?: Record<string, unknown>;
}): Promise<void> {
  const planMetricsKeys: Record<string, string> = {
    'plan-alpha': 'planAlpha',
    'plan-beta': 'planBeta',
    'plan-gamma': 'planGamma'
  };
  const planMetricsKey = planMetricsKeys[decision.chosenPlan.planId];
  if (!planMetricsKey) throw new Error(`Unknown intervention plan '${decision.chosenPlan.planId}'`);
  const scenarioHashVersion = verifyCanonicalScenarioHash({
    canonicalScenario: decision.canonicalScenario,
    scenarioHash: decision.scenarioHash,
    scenarioHashVersion: 'v1'
  }) ? 'v1' : 'v2';
  const storage = getStorageClient();
  await storage.set(interventionEvaluationKey(decision.scenarioHash), {
    scenarioHash: decision.scenarioHash,
    scenarioHashVersion,
    canonicalScenario: decision.canonicalScenario,
    snapshotValidation: 'bounds-v1',
    savedAt: new Date().toISOString(),
    baseline: decision.baselineMetrics,
    [planMetricsKey]: decision.interventionMetrics,
    differentials: {
      [decision.chosenPlan.planId]: decision.differentialMetrics
    }
  });
}
