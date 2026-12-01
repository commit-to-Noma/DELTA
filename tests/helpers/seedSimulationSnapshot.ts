import { getStorageClient } from '../../src/resolvers/decisionStorage.js';
import { simulationSnapshotKey } from '../../src/resolvers/simulationValidation.js';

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
