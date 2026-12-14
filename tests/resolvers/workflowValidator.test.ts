/**
 * Jira Workflow Validator Gate Test Suite
 * 
 * Verifies proactive gating logic: transitions are blocked when no approved
 * Decision Record exists in KVS, and allowed when an Incident Commander has
 * approved a deterministic hydraulic plan.
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { validateTransition, handler, GATE_ERROR_MESSAGES } from '../../src/resolvers/workflowValidator.js';
import { recordDecision, __resetInMemoryStore } from '../../src/resolvers/decisionStorage.js';
import { DEFAULT_WORKFLOW_VALIDATOR_CONFIG, parseWorkflowValidatorConfig, validateWorkflowValidatorConfig } from '../../src/resolvers/governanceSettings.js';
import { seedSimulationSnapshots } from '../helpers/seedSimulationSnapshot';
import { computeCanonicalScenarioHash } from '../../src/resolvers/simulationValidation.js';

describe('Jira Workflow Validator Gate Suite', () => {
  const VALID_SCENARIO = computeCanonicalScenarioHash({
    stormId: '50-year',
    stormDepthMm: 104.2,
    durationHours: 6,
    cellSpacingXM: 25.2,
    cellSpacingYM: 34
  });

  beforeEach(async () => {
    __resetInMemoryStore();
    await seedSimulationSnapshots(VALID_SCENARIO.scenarioHash);
  });

  const SAMPLE_APPROVED_DECISION = {
    decisionId: 'DEC-2026-0088',
    scenarioHash: VALID_SCENARIO.scenarioHash,
    scenarioHashVersion: VALID_SCENARIO.scenarioHashVersion,
    canonicalScenario: VALID_SCENARIO.canonicalScenario,
    baselineStorm: 'NOAA Atlas 14 100-Year Event',
    chosenPlan: {
      planId: 'plan-beta',
      name: 'Plan Beta: Clear Brookline Culvert'
    },
    humanApprover: {
      accountId: 'qm:commander-ramos',
      displayName: 'Battalion Chief M. Ramos',
      role: 'Incident Commander',
      approvalTimestamp: '2026-11-25T08:30:00.000Z'
    },
    physicalMetrics: {
      peakInundationDepthCm: 14.2
    },
    status: 'APPROVED',
    linkedIssueKey: 'EMERG-200'
  };
  const WORKFLOW_CONFIGURATION = { ...DEFAULT_WORKFLOW_VALIDATOR_CONFIG };

  it('TEST-VAL-01: Blocks transition when issue has no linked Decision Record in KVS', async () => {
    const event = {
      issue: {
        id: '10020',
        key: 'EMERG-999'
      },
      transition: {
        id: '31',
        name: 'Dispatch Teams',
        to: 'Dispatched'
      }
    };

    const res = await validateTransition({ ...event, configuration: WORKFLOW_CONFIGURATION });
    expect(res.result).toBe(false);
    expect(res.errorMessage).toBe(GATE_ERROR_MESSAGES.NO_DECISION_RECORD('EMERG-999'));
    expect(res.errorMessage).toContain('cannot transition without an approved mitigation plan');
  });

  it('TEST-VAL-02: Allows transition when issue has a verified APPROVED Decision Record', async () => {
    await recordDecision(SAMPLE_APPROVED_DECISION, null, { accountId: 'qm:commander-ramos' });

    const event = {
      issue: {
        id: '10020',
        key: 'EMERG-200'
      },
      transition: {
        id: '31',
        name: 'Dispatch Teams',
        to: 'Dispatched'
      }
    };

    const res = await validateTransition({ ...event, configuration: WORKFLOW_CONFIGURATION });
    expect(res.result).toBe(true);
    expect(res.errorMessage).toBeUndefined();
  });

  it('TEST-VAL-03: Blocks transition if Decision Record status is not APPROVED', async () => {
    await recordDecision({
      ...SAMPLE_APPROVED_DECISION,
      decisionId: 'DEC-2026-0089',
      status: 'SUPERSEDED',
      linkedIssueKey: 'EMERG-201'
    }, null, { accountId: 'qm:commander-ramos' });

    const event = {
      issue: { key: 'EMERG-201' },
      configuration: WORKFLOW_CONFIGURATION,
      transition: { to: 'Dispatched' }
    };

    const res = await validateTransition(event);
    expect(res.result).toBe(false);
    expect(res.errorMessage).toContain("has status 'SUPERSEDED'");
  });

  it('TEST-VAL-04: Blocks transition if Decision Record lacks human approver signature', async () => {
    // Malformed/bypassed record with empty approver
    const storageMock = {
      store: new Map([
        ['issue-decision:EMERG-202', 'DEC-ANON'],
        ['decision:DEC-ANON', {
          decisionId: 'DEC-ANON',
          status: 'APPROVED',
          scenarioHash: VALID_SCENARIO.scenarioHash,
          scenarioHashVersion: VALID_SCENARIO.scenarioHashVersion,
          canonicalScenario: VALID_SCENARIO.canonicalScenario,
          projectKey: 'EMERG',
          humanApprover: {} // missing displayName and role
        }]
      ]),
      async get(key: string) { return this.store.get(key); },
      async set(key: string, val: any) { this.store.set(key, val); },
      async delete(key: string) { this.store.delete(key); }
    };

    const event = {
      issue: { key: 'EMERG-202' },
      configuration: WORKFLOW_CONFIGURATION,
      transition: { to: 'Dispatched' }
    };

    const res = await validateTransition(event, storageMock);
    expect(res.result).toBe(false);
    expect(res.errorMessage).toBe(GATE_ERROR_MESSAGES.MISSING_APPROVER('EMERG-202'));
  });

  it('TEST-VAL-05: Blocks transition cleanly when event is malformed without issue key', async () => {
    const res = await validateTransition({});
    expect(res.result).toBe(false);
    expect(res.errorMessage).toContain('missing valid Jira issue key');
  });

  it('TEST-VAL-07: Fails closed when workflow validator configuration is missing', async () => {
    await recordDecision(SAMPLE_APPROVED_DECISION, null, { accountId: 'qm:commander-ramos' });
    const res = await validateTransition({ issue: { key: 'EMERG-200' } });
    expect(res.result).toBe(false);
    expect(res.errorMessage).toBe(GATE_ERROR_MESSAGES.CONFIGURATION_REQUIRED);
  });

  it('TEST-VAL-08: Round-trips workflow configuration and enforces the configured role', async () => {
    const savedConfig = validateWorkflowValidatorConfig({
      commanderRole: 'Incident Commanders',
      allowAdminFallback: true,
      strictnessPolicy: 'strict',
      projectKey: 'td'
    });
    const loadedConfig = parseWorkflowValidatorConfig(JSON.stringify(savedConfig));
    expect(loadedConfig).toEqual(savedConfig);
    expect(loadedConfig?.projectKey).toBe('TD');

    await recordDecision(SAMPLE_APPROVED_DECISION, null, { accountId: 'qm:commander-ramos' });
    const roleOnlyConfig = { ...loadedConfig, projectKey: '' };
    const accepted = await validateTransition({
      issue: { key: 'EMERG-200' },
      configuration: roleOnlyConfig
    });
    expect(accepted.result).toBe(true);

    const denied = await validateTransition({
      issue: { key: 'EMERG-200' },
      configuration: { ...roleOnlyConfig, commanderRole: 'Security Officers' }
    });
    expect(denied.result).toBe(false);
    expect(denied.errorMessage).toContain('not permitted');
  });

  it('rejects invalid project keys rather than silently making a scoped rule global', () => {
    expect(parseWorkflowValidatorConfig({
      ...WORKFLOW_CONFIGURATION,
      projectKey: 'TD / MOBL'
    })).toBeNull();
    expect(() => validateWorkflowValidatorConfig({
      ...WORKFLOW_CONFIGURATION,
      projectKey: 'TD / MOBL'
    })).toThrow('valid Jira project key');
  });

  it('enables administrator fallback by default when no custom role policy is supplied', () => {
    expect(DEFAULT_WORKFLOW_VALIDATOR_CONFIG.allowAdminFallback).toBe(true);
    expect(validateWorkflowValidatorConfig({}).allowAdminFallback).toBe(true);
  });

  it('allows a newly dispatched Administrators-fallback ticket (PLAT-33522 pattern) while blocking unlinked PLAT-33525', async () => {
    const storage = {
      store: new Map<string, any>([
        ['issue-decision:PLAT-33522', 'DEC-MXM09PLX-JUHE'],
        ['decision:DEC-MXM09PLX-JUHE', {
          decisionId: 'DEC-MXM09PLX-JUHE',
          status: 'DISPATCHED',
          projectKey: 'PLAT',
          linkedIssueKey: 'PLAT-33522',
          scenarioHash: VALID_SCENARIO.scenarioHash,
          scenarioHashVersion: VALID_SCENARIO.scenarioHashVersion,
          canonicalScenario: VALID_SCENARIO.canonicalScenario,
          humanApprover: {
            displayName: 'Duty Incident Commander',
            role: 'Administrators',
            authorizedVia: 'administrators-fallback',
            fallback: true
          }
        }]
      ]),
      async get(key: string) { return this.store.get(key); },
      async set(key: string, value: any) { this.store.set(key, value); },
      async delete(key: string) { this.store.delete(key); }
    };

    const defaultConfig = validateWorkflowValidatorConfig({ projectKey: 'PLAT' });
    const passResult = await validateTransition({
      issue: { key: 'PLAT-33522' },
      configuration: defaultConfig
    }, storage);
    expect(passResult).toEqual({ result: true });

    const blockResult = await validateTransition({
      issue: { key: 'PLAT-33525' },
      configuration: defaultConfig
    }, storage);
    expect(blockResult.result).toBe(false);
    expect(blockResult.errorMessage).toBe(GATE_ERROR_MESSAGES.NO_DECISION_RECORD('PLAT-33525'));
  });

  it('bypasses a shared-workflow transition outside its configured project without reading KVS', async () => {
    const storage = {
      async get() { throw new Error('KVS should not be read for a non-target project'); }
    };
    const result = await validateTransition({
      issue: { key: 'MOBL-12' },
      configuration: { ...WORKFLOW_CONFIGURATION, projectKey: 'TD' }
    }, storage);

    expect(result).toEqual({ result: true });
  });

  it('fails closed when a scoped workflow event has no parseable project key', async () => {
    const result = await validateTransition({
      issue: { key: 'not-an-issue-key' },
      configuration: { ...WORKFLOW_CONFIGURATION, projectKey: 'TD' }
    });

    expect(result.result).toBe(false);
    expect(result.errorMessage).toBe(GATE_ERROR_MESSAGES.PROJECT_SCOPE_UNRESOLVED('not-an-issue-key', 'TD'));
  });

  it.each(['Administrator', 'Administrators'])('accepts a verified %s fallback when enabled', async (role) => {
    const storage = {
      store: new Map([
        ['issue-decision:TD-10', 'DEC-ADMIN'],
        ['decision:DEC-ADMIN', {
          decisionId: 'DEC-ADMIN',
          status: 'APPROVED',
          projectKey: 'TD',
          scenarioHash: VALID_SCENARIO.scenarioHash,
          scenarioHashVersion: VALID_SCENARIO.scenarioHashVersion,
          canonicalScenario: VALID_SCENARIO.canonicalScenario,
          humanApprover: {
            displayName: 'Project Admin',
            role,
            authorizedVia: 'administrators-fallback',
            fallback: true
          }
        }]
      ]),
      async get(key: string) { return this.store.get(key); },
      async set(key: string, value: any) { this.store.set(key, value); },
      async delete(key: string) { this.store.delete(key); }
    };
    const result = await validateTransition({
      issue: { key: 'TD-10' },
      configuration: { ...WORKFLOW_CONFIGURATION, allowAdminFallback: true }
    }, storage);
    expect(result.result).toBe(true);
  });

  it('does not trust an Administrator label without verified fallback provenance', async () => {
    const storage = {
      async get(key: string) {
        if (key === 'issue-decision:TD-10') return 'DEC-UNVERIFIED-ADMIN';
        if (key === 'decision:DEC-UNVERIFIED-ADMIN') {
          return {
            decisionId: 'DEC-UNVERIFIED-ADMIN',
            status: 'APPROVED',
            projectKey: 'TD',
            scenarioHash: VALID_SCENARIO.scenarioHash,
            scenarioHashVersion: VALID_SCENARIO.scenarioHashVersion,
            canonicalScenario: VALID_SCENARIO.canonicalScenario,
            humanApprover: { displayName: 'Project Admin', role: 'Administrators' }
          };
        }
        return null;
      }
    };
    const result = await validateTransition({
      issue: { key: 'TD-10' },
      configuration: { ...WORKFLOW_CONFIGURATION, allowAdminFallback: true }
    }, storage);
    expect(result.result).toBe(false);
    expect(result.errorMessage).toContain('not permitted');
  });

  it('TEST-VAL-06: Forge handler entrypoint catches unexpected exceptions safely', async () => {
    const errorStorage = {
      async get() { throw new Error('KVS Connection Failure'); }
    };

    const res = await handler({ issue: { key: 'EMERG-ERR' }, configuration: WORKFLOW_CONFIGURATION }, {});
    expect(res.result).toBe(false);
    expect(res.errorMessage).toContain('DELTA Gate');
  });
});
