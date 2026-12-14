import { beforeEach, describe, expect, it } from 'vitest';
import { 
  recordDecision,
  getDecision,
  saveWorkOrder,
  __resetInMemoryStore
} from '../../src/resolvers/decisionStorage.js';
import { 
  saveSimulationRun,
  saveInterventionsEvaluation,
  getSimulationStatus,
  evaluateInterventions
} from '../../src/resolvers/index.js';
import { computeCanonicalScenarioHash } from '../../src/resolvers/simulationValidation.js';
import { seedSimulationSnapshots } from '../helpers/seedSimulationSnapshot.js';

describe('Pass 3: Decision Storage & Strict Gate Fixes', () => {
  const PROJECT_A_SESSION = {
    accountId: 'qm:test-incident-commander',
    principal: { accountId: 'qm:test-incident-commander' },
    extension: {
      project: { key: 'PROJA' }
    }
  };

  const PROJECT_B_SESSION = {
    accountId: 'qm:test-incident-commander',
    principal: { accountId: 'qm:test-incident-commander' },
    extension: {
      project: { key: 'PROJB' }
    }
  };

  beforeEach(() => {
    __resetInMemoryStore();
  });

  it('TEST-PASS3-01: Project-scoped functions save to correct keys', async () => {
    // Test that saveSimulationRun works with project keys
    const mockRun = {
      stormId: 'test-storm',
      sector: 'test-sector',
      elapsedSimulationSeconds: 3600,
      cumulativeRainfallMm: 50,
      currentRainfallMmPerHour: 0,
      totalWaterVolumeM3: 1000,
      totalDrainedM3: 500,
      currentStorageM3: 500,
      maxWaterDepthM: 0.5,
      impassableRoadsCount: 2,
      atRiskFacilities: []
    };

    const runResult = await saveSimulationRun(mockRun, null, PROJECT_A_SESSION, 'PROJA');
    expect(runResult.success).toBe(true);
    expect(runResult.data.projectKey).toBe('PROJA');

    // Test that saveInterventionsEvaluation works with project keys
    const mockEvaluation = {
      stormId: 'test-storm',
      canonicalScenario: {},
      baseline: {
        totalWaterVolumeM3: 1000,
        totalDrainedM3: 500,
        currentStorageM3: 500,
        maxWaterDepthM: 0.5,
        impassableRoadCount: 2,
        atRiskFacilities: []
      },
      planGamma: {
        totalWaterVolumeM3: 800,
        totalDrainedM3: 600,
        currentStorageM3: 200,
        maxWaterDepthM: 0.3,
        impassableRoadCount: 1,
        atRiskFacilities: []
      },
      differentials: {
        'plan-gamma': {
          avoidedSurfaceVolumeM3: 300,
          protectedRoadCount: 1,
          improvedHospitalCount: 0,
          maxWaterDepthReductionM: 0.2,
          classification: 'POSITIVE',
          classificationRationale: 'Test rationale'
        }
      }
    };

    const evalResult = await saveInterventionsEvaluation(mockEvaluation, null, PROJECT_A_SESSION, 'PROJA');
    expect(evalResult.success).toBe(true);
    expect(evalResult.data.projectKey).toBe('PROJA');
  });

  it('TEST-PASS3-02: No cross-project leakage in getSimulationStatus', async () => {
    // Save data for project A with trusted context
    const mockRun = {
      stormId: 'test-storm',
      sector: 'test-sector',
      elapsedSimulationSeconds: 3600,
      cumulativeRainfallMm: 50,
      currentRainfallMmPerHour: 0,
      totalWaterVolumeM3: 1000,
      totalDrainedM3: 500,
      currentStorageM3: 500,
      maxWaterDepthM: 0.5,
      impassableRoadsCount: 2,
      atRiskFacilities: []
    };

    await saveSimulationRun(mockRun, null, PROJECT_A_SESSION, 'PROJA');
    
    // Check status for project B with trusted context - should be NO_RUN
    const statusB = await getSimulationStatus(null, 60000, 'PROJB', 'trusted');
    expect(statusB.status).toBe('NO_RUN');
    
    // Check status for project A with trusted context - should be COMPLETED_RUN
    const statusA = await getSimulationStatus(null, 60000, 'PROJA', 'trusted');
    expect(statusA.status).toBe('COMPLETED_RUN');
  });

  it('TEST-PASS3-03: saveWorkOrder() validates decisionId', async () => {
    // Test with missing decisionId
    const invalidWorkOrder = {
      workOrderId: 'wo-002',
      // missing decisionId
      stage: 'PREPARED_DRAFT',
      jiraIntegration: {
        linkedIssueKey: 'DELTA-123'
      }
    };

    // Should throw because decisionId is required
    await expect(saveWorkOrder(invalidWorkOrder, null, null))
      .rejects.toThrow(/decisionId is required/);
  });
});