import { describe, it, expect, beforeEach } from 'vitest';
import { executeWhatIfSimulation } from '../../src/resolvers/simulationHelper.js';
import { validateTransition, GATE_ERROR_MESSAGES } from '../../src/resolvers/workflowValidator.js';
import { __resetInMemoryStore } from '../../src/resolvers/decisionStorage.js';
import { DEFAULT_WORKFLOW_VALIDATOR_CONFIG } from '../../src/resolvers/governanceSettings.js';
import { computeCanonicalScenarioHash } from '../../src/resolvers/simulationValidation.js';

describe('Judge Audit Hardening — Pass 1', () => {
  it('simulate-what-if maps drainage inlets so 0% vs 100% blockage produces non-zero, strictly different drainage & storage', () => {
    const openCulvert = executeWhatIfSimulation(1.5, 0);
    const blockedCulvert = executeWhatIfSimulation(1.5, 100);

    expect(openCulvert.success).toBe(true);
    expect(blockedCulvert.success).toBe(true);

    expect(openCulvert.results.cumulativeDrainageM3).toBeGreaterThan(0);
    expect(blockedCulvert.results.cumulativeDrainageM3).toBeGreaterThan(0);
    expect(openCulvert.results.cumulativeDrainageM3).toBeGreaterThan(blockedCulvert.results.cumulativeDrainageM3);
    expect(openCulvert.results.currentStorageM3).toBeLessThan(blockedCulvert.results.currentStorageM3);
  });

  it('workflowValidator rejects a Decision Record whose canonicalScenario hash does not verify', async () => {
    __resetInMemoryStore();
    const { canonicalScenario, scenarioHash } = computeCanonicalScenarioHash({
      stormId: '50-year',
      stormDepthMm: 104.2
    });

    const tamperedDecision = {
      decisionId: 'DEC-TAMPER-1',
      status: 'APPROVED',
      linkedIssueKey: 'PLAT-555',
      projectKey: 'PLAT',
      scenarioHash: 'sha256:0000000000000000000000000000000000000000000000000000000000000000',
      scenarioHashVersion: 'v2',
      canonicalScenario,
      humanApprover: {
        accountId: 'qm:commander-1',
        displayName: 'Commander One',
        role: 'Incident Commander',
        approvalTimestamp: '2026-12-06T00:00:00.000Z'
      }
    };

    const storageOverride = {
      get: async (key: string) => {
        if (key === 'issue-decision:PLAT-555') return 'DEC-TAMPER-1';
        if (key === 'decision:DEC-TAMPER-1') return tamperedDecision;
        return null;
      },
      set: async () => {}
    };

    const res = await validateTransition(
      {
        issue: { key: 'PLAT-555' },
        configuration: { ...DEFAULT_WORKFLOW_VALIDATOR_CONFIG, projectKey: 'PLAT' }
      },
      storageOverride
    );

    expect(res.result).toBe(false);
    expect(res.errorMessage).toBe(GATE_ERROR_MESSAGES.SCENARIO_HASH_MISMATCH('PLAT-555'));

    // Control: valid hash passes
    const validDecision = { ...tamperedDecision, scenarioHash };
    const validStorage = {
      get: async (key: string) => {
        if (key === 'issue-decision:PLAT-555') return 'DEC-TAMPER-1';
        if (key === 'decision:DEC-TAMPER-1') return validDecision;
        return null;
      },
      set: async () => {}
    };
    const validRes = await validateTransition(
      {
        issue: { key: 'PLAT-555' },
        configuration: { ...DEFAULT_WORKFLOW_VALIDATOR_CONFIG, projectKey: 'PLAT' }
      },
      validStorage
    );
    expect(validRes.result).toBe(true);
  });
});
