/**
 * Jira Service Management (JSM) & Field Dispatch Integration Test Suite
 * 
 * TASK 0.7.1.3 VERIFICATION SUITE (MOCKED INTEGRATION TESTS):
 * All tests in this file execute against local in-memory storage mocks and
 * injected mock Jira REST API clients. No live Jira Cloud API calls are performed.
 * 
 * Verifications:
 * - Server-controlled active-project scope enforcement
 * - Strict server session identity verification (rejection of forged client account IDs)
 * - Incident Commander role enforcement & group-based actor fail-closed policy
 * - Expired in-flight lease transition to UNCERTAIN (prevention of search lag duplicate POSTs)
 * - UNCERTAIN state blocking on zero JQL results
 * - Ambiguous transport/gateway (HTTP 502/503) error classification vs deterministic HTTP 400
 * - JQL Search-Before-Create single ticket adoption and multiple ticket conflict detection
 * - Modelled staging point provenance for Plan Alpha (derived from OSM Way 1377084984 midpoint)
 * - Preserved Plan Beta verified culvert coordinates
 */

import { describe, it, expect, beforeEach } from 'vitest';
import * as jsmDispatcherModule from '../../src/resolvers/jsmDispatcher.js';
import {
  createDispatchTicket,
  buildDispatchAdfDescription
} from '../../src/resolvers/jsmDispatcher.js';
import { handler } from '../../src/resolvers/index.js';
import { createTestDispatchTicket } from '../helpers/testDispatchEngine.js';
import {
  resolveDispatchLocation,
  validateAndReconcileLocation,
  latLonToProjected,
  projectedToLatLon,
  AUTHORITATIVE_INTERVENTION_LOCATIONS,
  CATCHMENT_BOUNDS
} from '../../src/resolvers/coordinates.js';
import { recordDecision, getDecision, getDecisionForIssue, __resetInMemoryStore } from '../../src/resolvers/decisionStorage.js';
import { validateTransition } from '../../src/resolvers/workflowValidator.js';
import { DEFAULT_WORKFLOW_VALIDATOR_CONFIG } from '../../src/resolvers/governanceSettings.js';
import { computeCanonicalScenarioHash } from '../../src/resolvers/simulationValidation.js';
import { SOURCED_ROAD_FEATURE_1377084984 } from '../../src/data/interventionSites.js';
import { seedSimulationSnapshots, seedSimulationSnapshotsIn } from '../helpers/seedSimulationSnapshot';

describe('Task 0.7.1.3: Hardened Authorization, Uncertainty & Provenance Suite (Mocked)', () => {
  const BETA_SCENARIO = computeCanonicalScenarioHash({
    stormId: '50-year',
    stormDepthMm: 104.2,
    durationHours: 6,
    cellSpacingXM: 25.2,
    cellSpacingYM: 34
  });
  const ALPHA_SCENARIO = computeCanonicalScenarioHash({
    stormId: '100-year',
    stormDepthMm: 122,
    durationHours: 6,
    cellSpacingXM: 25.2,
    cellSpacingYM: 34
  });

  beforeEach(async () => {
    __resetInMemoryStore();
    await seedSimulationSnapshots(BETA_SCENARIO.scenarioHash, ALPHA_SCENARIO.scenarioHash);
  });

  const COMMANDER_AUTH = {
    accountId: 'qm:839b15ba-58cd-4b57-b8aa-f9b9e6ce67cd:user-commander-1'
  };

  const SAMPLE_APPROVED_DECISION_BETA = {
    decisionId: 'DEC-2026-0050',
    scenarioHash: BETA_SCENARIO.scenarioHash,
    scenarioHashVersion: BETA_SCENARIO.scenarioHashVersion,
    canonicalScenario: BETA_SCENARIO.canonicalScenario,
    baselineStorm: 'NOAA Atlas 14 100-Year 6-Hour Event (122.0 mm total depth)',
    chosenPlan: {
      planId: 'plan-beta',
      name: 'Plan Beta: Clear Brookline Avenue Culvert & Deploy High-Capacity Pump #1',
      inundationReduction: '-46.2%',
      hospitalDelayMinutes: 2.1,
      confidence: 0.948,
      tradeOffSummary: 'Restores culvert conveyance to 12.5 m³/s.'
    },
    humanApprover: {
      accountId: 'qm:839b15ba-58cd-4b57-b8aa-f9b9e6ce67cd:user-commander-1',
      displayName: 'Captain Sarah Connor',
      role: 'Incident Commander',
      approvalTimestamp: '2026-11-25T08:45:00.000Z'
    },
    physicalMetrics: {
      peakInundationDepthCm: 11.4
    },
    status: 'APPROVED',
    linkedIssueKey: 'EMERG-300'
  };

  const SAMPLE_APPROVED_DECISION_ALPHA = {
    decisionId: 'DEC-2026-0051',
    scenarioHash: ALPHA_SCENARIO.scenarioHash,
    scenarioHashVersion: ALPHA_SCENARIO.scenarioHashVersion,
    canonicalScenario: ALPHA_SCENARIO.canonicalScenario,
    baselineStorm: 'NOAA Atlas 14 100-Year 6-Hour Event',
    chosenPlan: {
      planId: 'plan-alpha',
      name: 'Plan Alpha: Rapid Deployable Barrier along Francis St Ambulance Route',
      inundationReduction: '-22.5%',
      hospitalDelayMinutes: 8.4,
      confidence: 0.821,
      tradeOffSummary: 'Deflects overland flow from BWH entrance.'
    },
    humanApprover: {
      accountId: 'qm:user-chief-martinez',
      displayName: 'Chief R. Martinez',
      role: 'Incident Commander',
      approvalTimestamp: '2026-11-25T08:50:00.000Z'
    },
    physicalMetrics: {
      peakInundationDepthCm: 14.8
    },
    status: 'APPROVED',
    linkedIssueKey: 'EMERG-301'
  };

  const AUTH_OPTIONS = {
    caller: 'qm:839b15ba-58cd-4b57-b8aa-f9b9e6ce67cd:user-commander-1'
  };

  // -------------------------------------------------------------
  // Part A: Coordinate Integrity, Dataset Derivation & Provenance
  // -------------------------------------------------------------
  it('TEST-COORD-01: [Mocked] Derives exact retention pump coordinates for Plan Beta and Brookline Culvert coordinates for Plan Gamma', () => {
    const locBeta = resolveDispatchLocation(SAMPLE_APPROVED_DECISION_BETA.chosenPlan);
    expect(locBeta.name).toBe('Muddy River Channel Retention Invert Depression (Planning Staging Location)');
    expect(locBeta.epsg26986.x).toBe(232277.11);
    expect(locBeta.epsg26986.y).toBe(899074.88);
    expect(locBeta.wgs84.lat).toBe(42.34150);
    expect(locBeta.wgs84.lon).toBe(-71.10830);
    expect(locBeta.gridCell).toEqual([17, 25]);
    expect(locBeta.epsg26986Formatted).toContain('232,277.11 m');
    expect(locBeta.epsg26986Formatted).toContain('899,074.88 m');
    expect(locBeta.wgs84Formatted).toBe('42.34150° N, 71.10830° W');
    expect(locBeta.gridCellFormatted).toBe('[Row 17, Col 25]');

    const locGamma = resolveDispatchLocation({ planId: 'plan-gamma', name: 'Plan Gamma' });
    expect(locGamma.name).toBe('Brookline Avenue Muddy River Culvert Inflow');
    expect(locGamma.epsg26986.x).toBe(232302.11);
    expect(locGamma.epsg26986.y).toBe(899074.88);
    expect(locGamma.gridCell).toEqual([17, 26]);
    expect(locGamma.gridCellFormatted).toBe('[Row 17, Col 26]');
  });

  it('TEST-COORD-02: [Mocked] Derives Plan Alpha location from intermediate centerline vertex (Node 1) of OSM Way 1377084984', () => {
    const loc = resolveDispatchLocation(SAMPLE_APPROVED_DECISION_ALPHA.chosenPlan);
    expect(loc.name).toContain('Modelled Staging Point: Francis Street');
    expect(loc.featureType).toBe('road_segment');
    expect(loc.featureId).toBe('ROAD-1377084984');
    expect(loc.isModelledStagingPoint).toBe(true);
    expect(loc.provenanceNotice).toContain('intermediate centerline vertex (Node 1)');
    expect(loc.provenanceNotice).toContain('Does not constitute a surveyed physical barrier foundation');
    expect(loc.epsg26986.x).toBe(232384.06);
    expect(loc.epsg26986.y).toBe(898414.94);
    expect(loc.wgs84.lat).toBe(42.33556);
    expect(loc.wgs84.lon).toBe(-71.10704);
    expect(loc.gridCell).toEqual([43, 29]);
    // Verify agreement with lightweight sourced road feature geometry
    expect(loc.epsg26986.x).toBe(SOURCED_ROAD_FEATURE_1377084984.projectedCoordinates[1].x);
    expect(loc.epsg26986.y).toBe(SOURCED_ROAD_FEATURE_1377084984.projectedCoordinates[1].y);
  });

  it('TEST-COORD-03: [Mocked] Rejects unrecognized plan without explicit location with UNRESOLVED_INTERVENTION_LOCATION', () => {
    const unknownPlan = { planId: 'plan-custom-unknown', name: 'Plan Custom' };
    expect(() => resolveDispatchLocation(unknownPlan)).toThrow(/Unresolved intervention location/);
  });

  it('TEST-COORD-04: [Mocked] Rejects out-of-domain coordinates', () => {
    const defectiveLoc = {
      name: 'Audited Defect Location',
      epsg26986: { x: 233400.0, y: 894200.0 }
    };
    expect(() => validateAndReconcileLocation(defectiveLoc)).toThrow(/Out of bounds coordinates/);
  });

  it('TEST-COORD-05: [Mocked] Rejects mathematically inconsistent WGS84 and EPSG:26986 coordinates (> 25m drift)', () => {
    const inconsistentLoc = {
      name: 'Mismatched Location',
      wgs84: { lat: 42.34150, lon: -71.10800 },
      epsg26986: { x: 232800.0, y: 898500.0 }
    };
    expect(() => validateAndReconcileLocation(inconsistentLoc)).toThrow(/Coordinate inconsistency/);
  });

  it('TEST-COORD-06: [Mocked] Forward projects WGS84 to EPSG:26986 when only WGS84 is provided', () => {
    const geoOnly = {
      name: 'GPS Field Marker',
      wgs84: { lat: 42.34150, lon: -71.10800 }
    };
    const reconciled = validateAndReconcileLocation(geoOnly);
    expect(reconciled.epsg26986.x).toBeCloseTo(232302.11, 0);
    expect(reconciled.epsg26986.y).toBeCloseTo(899074.88, 0);
    expect(reconciled.gridCell).toEqual([17, 26]);
  });

  it('TEST-COORD-07: [Mocked] Inverse projects EPSG:26986 to WGS84 when only projected is provided', () => {
    const projOnly = {
      name: 'Grid Staging Station',
      epsg26986: { x: 232302.11, y: 899074.88 }
    };
    const reconciled = validateAndReconcileLocation(projOnly);
    expect(reconciled.wgs84.lat).toBeCloseTo(42.34150, 4);
    expect(reconciled.wgs84.lon).toBeCloseTo(-71.10800, 4);
  });

  it('TEST-COORD-08: [Mocked] Embeds modelled staging provenance notice in generated ADF document', () => {
    const loc = resolveDispatchLocation(SAMPLE_APPROVED_DECISION_ALPHA.chosenPlan);
    const adf = buildDispatchAdfDescription(
      { decisionId: 'DEC-2026-0051', priority: 'Highest' },
      SAMPLE_APPROVED_DECISION_ALPHA,
      loc,
      'delta-disp-dec-2026-0051-plan-alpha'
    );
    const jsonStr = JSON.stringify(adf);

    expect(jsonStr).toContain('Modelled Staging Point: Francis Street');
    expect(jsonStr).toContain('Staging Provenance:');
    expect(jsonStr).toContain('Does not constitute a surveyed physical barrier foundation');
    expect(jsonStr).toContain('Approver: Chief R. Martinez');
    expect(jsonStr).not.toContain('Account ID:');
    expect(jsonStr).not.toContain('233,400');
    expect(jsonStr).not.toContain('894,200');
  });

  // -------------------------------------------------------------
  // Part B: Human-Triggered Live Dispatch (Forge/Jira only)
  // -------------------------------------------------------------
  it('TEST-LIVE-01: [Mocked] Administrator approval -> dispatch -> validator passes; unlinked PLAT ticket stays blocked', async () => {
    const verifiedAdminPolicy = {
      async verifyAuthorization() {
        return {
          isAuthorized: true,
          role: 'Administrators',
          policy: 'Jira Project Role: Incident Commander',
          authorizedVia: 'administrators-fallback',
          fallback: true
        };
      }
    };
    const decisionId = 'DEC-PLAT-33516';
    await recordDecision({
      ...SAMPLE_APPROVED_DECISION_BETA,
      decisionId,
      linkedIssueKey: undefined,
      projectKey: 'PLAT',
      humanApprover: { displayName: 'Verified Platform Administrator' }
    }, null, { ...COMMANDER_AUTH, customAuthPolicy: verifiedAdminPolicy });
    const jiraClient = {
      async searchJira() { return []; },
      async requestJira() { return { id: '10001', key: 'PLAT-33516', self: 'https://example.atlassian.net/rest/api/3/issue/10001' }; }
    };
    const result: any = await createDispatchTicket({ decisionId }, {
      ...AUTH_OPTIONS,
      customAuthPolicy: verifiedAdminPolicy,
      customJiraClient: jiraClient
    });
    expect(result.success).toBe(true);
    expect(result.issueKey).toBe('PLAT-33516');
    expect(result.issueUrl).toBe('https://example.atlassian.net/browse/PLAT-33516');
    const linkedDecision = await getDecisionForIssue(result.issueKey);
    expect(linkedDecision.data.decisionId).toBe(decisionId);
    expect(linkedDecision.data.linkedIssueKey).toBe(result.issueKey);
    expect(linkedDecision.data.humanApprover).toMatchObject({
      displayName: 'Verified Platform Administrator',
      role: 'Administrators',
      authorizedVia: 'administrators-fallback',
      fallback: true
    });

    const unlinkedIssue = await validateTransition({
      issue: { key: 'PLAT-33510' },
      configuration: DEFAULT_WORKFLOW_VALIDATOR_CONFIG
    });
    expect(unlinkedIssue.result).toBe(false);
    expect(unlinkedIssue.errorMessage).toContain('cannot transition without an approved mitigation plan');

    const linkedIssue = await validateTransition({
      issue: { key: result.issueKey },
      configuration: DEFAULT_WORKFLOW_VALIDATOR_CONFIG
    });
    expect(linkedIssue.result).toBe(true);
    expect(linkedIssue.errorMessage).toBeUndefined();
  });

  it('TEST-LIVE-02: [Mocked] Bridge and Rovo dispatch fail outside Forge instead of fabricating a ticket', async () => {
    await recordDecision(SAMPLE_APPROVED_DECISION_BETA, null, COMMANDER_AUTH);
    const bridgeCall1 = { call: { functionKey: 'createDispatchTicket', payload: { decisionId: 'DEC-2026-0050' } }, context: COMMANDER_AUTH };
    await expect(handler(bridgeCall1, { principal: COMMANDER_AUTH })).rejects.toThrow(/Live dispatch requires a Forge runtime/);
    const rovoCall = { action: { key: 'dispatch-field-team' }, payload: { decisionId: 'DEC-2026-0050' } };
    await expect(handler(rovoCall, COMMANDER_AUTH)).rejects.toThrow(/Live dispatch requires a Forge runtime/);
  });

  it('TEST-LIVE-03: [Mocked] No fabricated ticket when Jira returns no created key', async () => {
    await recordDecision(SAMPLE_APPROVED_DECISION_BETA, null, COMMANDER_AUTH);
    const emptyJiraClient = { async searchJira() { return []; }, async requestJira() { return {}; } };
    await expect(createDispatchTicket({ decisionId: 'DEC-2026-0050' }, { ...AUTH_OPTIONS, customJiraClient: emptyJiraClient })).rejects.toThrow(/Jira did not return a created issue key/);
  });

  it('TEST-LIVE-04: [Mocked] Static verification that production jsmDispatcher exports no mutable dispatch flag', () => {
    const exportedKeys = Object.keys(jsmDispatcherModule).sort();
    expect(exportedKeys).toEqual(['buildDispatchAdfDescription', 'buildSpecialistSubtaskAdf', 'createDispatchTicket']);
    expect((jsmDispatcherModule as any).LIVE_DISPATCH_ENABLED).toBeUndefined();
    expect((jsmDispatcherModule as any).__setLiveDispatchEnabledForTesting).toBeUndefined();
    expect((jsmDispatcherModule as any).setLiveDispatchEnabled).toBeUndefined();
  });

  // -------------------------------------------------------------
  // Part C: Hardened Authorization & Project Scope Enforcement
  // -------------------------------------------------------------
  it('TEST-AUTH-01: [Mocked] Rejects client attempt to override operational project key during decision approval', async () => {
    const tamperingPayload = {
      ...SAMPLE_APPROVED_DECISION_BETA,
      decisionId: 'DEC-2026-0060',
      linkedIssueKey: 'HACK-100' // Client attempts to bind to outside project
    };

    await expect(
      recordDecision(tamperingPayload, null, { ...COMMANDER_AUTH, context: { extension: { project: { key: 'EMERG' } } } })
    ).rejects.toThrow(/Project scope mismatch/);
  });

  it('TEST-AUTH-03: [Mocked] Rejects approval when server session identity is missing even if client provides accountId', async () => {
    // Calling recordDecision with empty server context {} (missing trusted accountId)
    await expect(
      recordDecision(SAMPLE_APPROVED_DECISION_BETA, null, {})
    ).rejects.toThrow(/Authentication failure: Missing or unverified Jira user identity/);
  });

  it('TEST-AUTH-05: [Mocked] Enforces server-side approver verification (client vs server session mismatch)', async () => {
    const maliciousPayload = {
      ...SAMPLE_APPROVED_DECISION_BETA,
      decisionId: 'DEC-2026-0077',
      humanApprover: {
        accountId: 'attacker-account-id',
        displayName: 'Attacker Impersonating Commander',
        role: 'Incident Commander',
        approvalTimestamp: '2026-11-25T09:00:00.000Z'
      }
    };

    await expect(
      recordDecision(maliciousPayload, null, { accountId: 'legitimate-jira-user-account-id' })
    ).rejects.toThrow(/Approver authentication mismatch/);
  });

  it('TEST-AUTH-06: [Mocked] Rejects decision approval from user without Incident Commander role', async () => {
    const unauthorizedDecision = {
      ...SAMPLE_APPROVED_DECISION_BETA,
      decisionId: 'DEC-2026-0078',
      humanApprover: {
        accountId: 'user-regular-staff',
        displayName: 'Junior Clerk',
        role: 'Staff Member',
        approvalTimestamp: '2026-11-25T09:00:00.000Z'
      }
    };

    await expect(
      recordDecision(unauthorizedDecision, null, { accountId: 'user-regular-staff' })
    ).rejects.toThrow(/Incident Commander authorization denied/);
  });

  it('TEST-AUTH-09: [Mocked] Fails closed when Jira Project Role API call fails', async () => {
    const apiFailingPolicy = {
      async verifyAuthorization() {
        return {
          isAuthorized: false,
          reason: "Unable to query project roles for 'EMERG': HTTP 403 Forbidden. Fail-closed."
        };
      }
    };

    const payload = {
      ...SAMPLE_APPROVED_DECISION_BETA,
      decisionId: 'DEC-2026-0081',
      humanApprover: {
        ...SAMPLE_APPROVED_DECISION_BETA.humanApprover,
        accountId: 'qm:commander-shephard'
      }
    };

    await expect(
      recordDecision(payload, null, {
        accountId: 'qm:commander-shephard',
        customAuthPolicy: apiFailingPolicy
      })
    ).rejects.toThrow(/HTTP 403 Forbidden\. Fail-closed/);
  });

  it('TEST-AUTH-10: [Mocked] Fails closed when user is assigned to role via group rather than direct user assignment', async () => {
    const groupOnlyPolicy = {
      async verifyAuthorization() {
        return {
          isAuthorized: false,
          reason: "User is not directly assigned to role 'Incident Commanders'. DELTA requires direct user assignment in Project Settings; group-based role assignments cannot be verified under current permissions and fail closed for critical municipal command."
        };
      }
    };

    const payload = {
      ...SAMPLE_APPROVED_DECISION_BETA,
      decisionId: 'DEC-2026-0082',
      humanApprover: {
        ...SAMPLE_APPROVED_DECISION_BETA.humanApprover,
        accountId: 'qm:user-in-group'
      }
    };

    await expect(
      recordDecision(payload, null, {
        accountId: 'qm:user-in-group',
        customAuthPolicy: groupOnlyPolicy
      })
    ).rejects.toThrow(/group-based role assignments cannot be verified.*fail closed/);
  });

  it('TEST-AUTH-11: [Mocked] Rejects raw string account ID in authContext (requires trusted Forge context object)', async () => {
    // Attempting to pass a raw string 'qm:user-commander-1' instead of an object { accountId: '...' }
    await expect(
      recordDecision(SAMPLE_APPROVED_DECISION_BETA, null, 'qm:839b15ba-58cd-4b57-b8aa-f9b9e6ce67cd:user-commander-1' as any)
    ).rejects.toThrow(/Authentication failure: Missing or unverified Jira user identity/);
  });

  // -------------------------------------------------------------
  // Part D: Isolated Dispatch Engine Mechanics & Recovery Suite (Test-Only Harness)
  // -------------------------------------------------------------
  describe('Part D: Isolated Dispatch Engine Mechanics & Recovery Suite (Test-Only Harness)', () => {
    it('TEST-AUTH-02: [Mocked] Rejects client attempt to override projectKey during field dispatch', async () => {
      await recordDecision(SAMPLE_APPROVED_DECISION_BETA, null, COMMANDER_AUTH);

      const orderWithTamperedProject = {
        decisionId: 'DEC-2026-0050',
        projectKey: 'UNAUTHORIZED_PROJECT'
      };

      await expect(
        createTestDispatchTicket(orderWithTamperedProject, AUTH_OPTIONS)
      ).rejects.toThrow(/Project scope mismatch/);
    });

    it('TEST-AUTH-04: [Mocked] Rejects dispatch when server session identity is missing even if client provides caller in payload', async () => {
      await recordDecision(SAMPLE_APPROVED_DECISION_BETA, null, COMMANDER_AUTH);

      // Caller is omitted from server context; client attempts to pass caller in order payload
      await expect(
        createTestDispatchTicket({ decisionId: 'DEC-2026-0050', caller: 'forged-caller-id' }, {})
      ).rejects.toThrow(/Dispatch authorization denied: Missing or unverified Jira user identity/);
    });

    it('TEST-AUTH-07: [Mocked] Rejects dispatch attempt from user without Incident Commander role', async () => {
      await recordDecision(SAMPLE_APPROVED_DECISION_BETA, null, COMMANDER_AUTH);

      await expect(
        createTestDispatchTicket({ decisionId: 'DEC-2026-0050' }, { caller: 'user-unauthorized-staff' })
      ).rejects.toThrow(/Dispatch authorization denied for account 'user-unauthorized-staff'/);
    });

    it('TEST-AUTH-08: [Mocked] Successfully approves and dispatches when caller is an authorized Incident Commander', async () => {
      const authorizedCommanderDecision = {
        ...SAMPLE_APPROVED_DECISION_BETA,
        decisionId: 'DEC-2026-0079',
        humanApprover: {
          accountId: 'qm:commander-shephard',
          displayName: 'Commander Shephard',
          role: 'Incident Commander',
          approvalTimestamp: '2026-11-25T09:05:00.000Z'
        }
      };

      const recordResult = await recordDecision(authorizedCommanderDecision, null, { accountId: 'qm:commander-shephard' });
      expect(recordResult.success).toBe(true);
      expect(recordResult.data.humanApprover.role).toBe('Incident Commander');
      expect(recordResult.data.humanApprover.authorizationPolicy).toBe('Jira Project Role: Incident Commander');

      const workingJiraClient = {
        async searchJira() { return []; },
        async requestJira() { return { id: '10999', key: 'EMERG-999' }; }
      };

      const dispatchResult = await createTestDispatchTicket(
        { decisionId: 'DEC-2026-0079' },
        { caller: 'qm:commander-shephard', customJiraClient: workingJiraClient }
      );
      expect(dispatchResult.success).toBe(true);
      expect(dispatchResult.issueKey).toBe('EMERG-999');
    });

  // -------------------------------------------------------------
  // Part C: Dispatch Idempotency, Uncertainty & Search Lag Recovery
  // -------------------------------------------------------------
  it('TEST-IDEMP-01: [Mocked] Rejects dispatch if Decision Record status is not APPROVED', async () => {
    await recordDecision({
      ...SAMPLE_APPROVED_DECISION_BETA,
      decisionId: 'DEC-2026-0099',
      status: 'SUPERSEDED'
    }, null, COMMANDER_AUTH);

    await expect(createTestDispatchTicket({ decisionId: 'DEC-2026-0099' }, AUTH_OPTIONS))
      .rejects.toThrow(/Only 'APPROVED' decisions may be dispatched/);
  });

  it('TEST-IDEMP-02: [Mocked] Repeated dispatch returns existing ticket reference without duplicate creation', async () => {
    await recordDecision(SAMPLE_APPROVED_DECISION_BETA, null, COMMANDER_AUTH);

    let apiInvocationCount = 0;
    const mockJiraClient = {
      async requestJira(path: string) {
        if (typeof path === 'string' && path.includes('/search')) {
          return { issues: [] };
        }
        apiInvocationCount++;
        return {
          id: '10888',
          key: 'EMERG-700',
          self: 'https://test/issue/10888'
        };
      }
    };

    const firstResult = await createTestDispatchTicket(
      { decisionId: 'DEC-2026-0050' },
      { ...AUTH_OPTIONS, customJiraClient: mockJiraClient }
    );
    expect(firstResult.success).toBe(true);
    expect(firstResult.issueKey).toBe('EMERG-700');
    expect(firstResult.isExisting).toBeUndefined();
    expect(apiInvocationCount).toBe(1);

    const secondResult = await createTestDispatchTicket(
      { decisionId: 'DEC-2026-0050' },
      { ...AUTH_OPTIONS, customJiraClient: mockJiraClient }
    );
    expect(secondResult.success).toBe(true);
    expect(secondResult.isExisting).toBe(true);
    expect(secondResult.issueKey).toBe('EMERG-700');
    expect(apiInvocationCount).toBe(1); // No second POST call
  });

  it('TEST-IDEMP-03: [Mocked] Rejects concurrent dispatch while in-flight lease is active (< 60s)', async () => {
    await recordDecision(SAMPLE_APPROVED_DECISION_BETA, null, COMMANDER_AUTH);

    const slowJiraClient = {
      async requestJira(path: string) {
        if (typeof path === 'string' && path.includes('/search')) return { issues: [] };
        await new Promise((r) => setTimeout(r, 60));
        return { id: '10999', key: 'EMERG-701' };
      }
    };

    const firstDispatchPromise = createTestDispatchTicket(
      { decisionId: 'DEC-2026-0050' },
      { ...AUTH_OPTIONS, customJiraClient: slowJiraClient }
    );

    await new Promise((r) => setTimeout(r, 10));

    await expect(
      createTestDispatchTicket(
        { decisionId: 'DEC-2026-0050' },
        { ...AUTH_OPTIONS, customJiraClient: slowJiraClient }
      )
    ).rejects.toThrow(/Concurrent dispatch in progress/);

    await firstDispatchPromise;
  });

  it('TEST-IDEMP-04: [Mocked] Expired in-flight lease (> 60s) transitions to UNCERTAIN and blocks automated POST on retry', async () => {
    const store = new Map();
    const storageClient = {
      async get(key: string) { return store.get(key); },
      async set(key: string, val: any) { store.set(key, val); },
      async delete(key: string) { store.delete(key); }
    };

    await seedSimulationSnapshotsIn(storageClient, SAMPLE_APPROVED_DECISION_BETA.scenarioHash);
    await recordDecision(SAMPLE_APPROVED_DECISION_BETA, storageClient, COMMANDER_AUTH);

    // Simulate an abandoned/stuck in-flight lease initiated 75 seconds ago
    const expiredTimestamp = new Date(Date.now() - 75000).toISOString();
    await storageClient.set('dispatch-record:DEC-2026-0050:plan-beta', {
      status: 'PENDING_CREATION',
      decisionId: 'DEC-2026-0050',
      planId: 'plan-beta',
      operationId: 'delta-disp-dec-2026-0050-plan-beta',
      initiatedAt: expiredTimestamp,
      initiatedBy: 'qm:839b15ba-58cd-4b57-b8aa-f9b9e6ce67cd:user-commander-1'
    });

    let postAttempted = false;
    const searchLagClient = {
      // Simulate search index lag: JQL returns 0 results even if issue was created
      async searchJira() { return []; },
      async requestJira() {
        postAttempted = true;
        return { id: '10999', key: 'EMERG-SHOULD-NEVER-BE-CREATED' };
      }
    };

    // Retry invocation must transition to UNCERTAIN and FAIL CLOSED, never issuing a POST
    await expect(
      createTestDispatchTicket(
        { decisionId: 'DEC-2026-0050' },
        { ...AUTH_OPTIONS, customJiraClient: searchLagClient, storageOverride: storageClient }
      )
    ).rejects.toThrow(/lease expired after.*State transitioned to UNCERTAIN.*Automated issue creation blocked/);

    expect(postAttempted).toBe(false);

    // Verify KVS was updated to UNCERTAIN
    const state = await storageClient.get('dispatch-record:DEC-2026-0050:plan-beta');
    expect(state.status).toBe('UNCERTAIN');
    expect(state.error).toContain('lease expired');
  });

  it('TEST-IDEMP-05: [Mocked] Ambiguous HTTP 502/503 gateway error marks UNCERTAIN and blocks subsequent automated retries', async () => {
    const store = new Map();
    const storageClient = {
      async get(key: string) { return store.get(key); },
      async set(key: string, val: any) { store.set(key, val); },
      async delete(key: string) { store.delete(key); }
    };

    await seedSimulationSnapshotsIn(storageClient, SAMPLE_APPROVED_DECISION_BETA.scenarioHash);
    await recordDecision(SAMPLE_APPROVED_DECISION_BETA, storageClient, COMMANDER_AUTH);

    const gatewayErrorClient = {
      async searchJira() { return []; },
      async requestJira() {
        const err = new Error('HTTP 502 Bad Gateway: Cloudflare / AWS edge connection dropped');
        (err as any).status = 502;
        throw err;
      }
    };

    // First attempt: encounters 502 -> marks UNCERTAIN in KVS
    await expect(
      createTestDispatchTicket(
        { decisionId: 'DEC-2026-0050' },
        { ...AUTH_OPTIONS, customJiraClient: gatewayErrorClient, storageOverride: storageClient }
      )
    ).rejects.toThrow(/ambiguous network or gateway failure/);

    const savedState = await storageClient.get('dispatch-record:DEC-2026-0050:plan-beta');
    expect(savedState.status).toBe('UNCERTAIN');

    // Second automated retry while JQL returns 0 (due to index lag): must reject with DISPATCH_UNCERTAIN
    let secondPostAttempted = false;
    const retryClient = {
      async searchJira() { return []; },
      async requestJira() {
        secondPostAttempted = true;
        return { id: '10999', key: 'EMERG-SHOULD-NOT-POST' };
      }
    };

    await expect(
      createTestDispatchTicket(
        { decisionId: 'DEC-2026-0050' },
        { ...AUTH_OPTIONS, customJiraClient: retryClient, storageOverride: storageClient }
      )
    ).rejects.toThrow(/is in an UNCERTAIN state/);

    expect(secondPostAttempted).toBe(false);
  });

  it('TEST-IDEMP-06: [Mocked] Deterministic client error (HTTP 400) cleans up lease and allows safe retry', async () => {
    await recordDecision(SAMPLE_APPROVED_DECISION_BETA, null, COMMANDER_AUTH);

    const failingClient = {
      async searchJira() { return []; },
      async requestJira() {
        const err = new Error('HTTP 400 Bad Request: Invalid field payload schema');
        (err as any).status = 400;
        throw err;
      }
    };

    await expect(
      createTestDispatchTicket(
        { decisionId: 'DEC-2026-0050' },
        { ...AUTH_OPTIONS, customJiraClient: failingClient }
      )
    ).rejects.toThrow(/JSM Dispatch Jira API Failure/);

    // Working client on retry: lease was cleanly removed, safe to proceed
    const workingClient = {
      async searchJira() { return []; },
      async requestJira() { return { id: '10555', key: 'EMERG-705' }; }
    };

    const retryResult = await createTestDispatchTicket(
      { decisionId: 'DEC-2026-0050' },
      { ...AUTH_OPTIONS, customJiraClient: workingClient }
    );
    expect(retryResult.success).toBe(true);
    expect(retryResult.issueKey).toBe('EMERG-705');
  });

  it('TEST-IDEMP-07: [Mocked] JQL Search-Before-Create reconciles and adopts single existing Jira ticket', async () => {
    await recordDecision(SAMPLE_APPROVED_DECISION_BETA, null, COMMANDER_AUTH);

    let createCalled = false;
    const reconcilingClient = {
      async searchJira(jql: string) {
        expect(jql).toContain('delta-disp-dec-2026-0050-plan-beta');
        return [{ id: '10888', key: 'EMERG-800', self: 'https://test/issue/10888' }];
      },
      async requestJira() {
        createCalled = true;
        return { id: '10999', key: 'EMERG-WRONG' };
      }
    };

    const result = await createTestDispatchTicket(
      { decisionId: 'DEC-2026-0050' },
      { ...AUTH_OPTIONS, customJiraClient: reconcilingClient }
    );

    expect(result.success).toBe(true);
    expect(result.issueKey).toBe('EMERG-800');
    expect(result.isExisting).toBe(true);
    expect(result.reconciledFromJira).toBe(true);
    expect(createCalled).toBe(false);

    const updated = await getDecision('DEC-2026-0050');
    expect(updated.data.status).toBe('DISPATCHED');
    expect(updated.data.dispatchedIssueKey).toBe('EMERG-800');
  });

  it('TEST-IDEMP-08: [Mocked] JQL Search-Before-Create fails closed with DUPLICATE_DISPATCH_CONFLICT on multiple tickets', async () => {
    await recordDecision(SAMPLE_APPROVED_DECISION_BETA, null, COMMANDER_AUTH);

    const conflictingClient = {
      async searchJira() {
        return [
          { id: '10001', key: 'EMERG-801' },
          { id: '10002', key: 'EMERG-802' }
        ];
      }
    };

    await expect(
      createTestDispatchTicket(
        { decisionId: 'DEC-2026-0050' },
        { ...AUTH_OPTIONS, customJiraClient: conflictingClient }
      )
    ).rejects.toThrow(/Reconciliation conflict: Found 2 existing Jira issues/);
  });

  it('TEST-IDEMP-09: [Mocked] Preserves Jira ticket and returns kvsSyncWarning if KVS write fails after creation', async () => {
    const workingJiraClient = {
      async searchJira() { return []; },
      async requestJira() { return { id: '10555', key: 'EMERG-703', self: 'https://test/issue/10555' }; }
    };

    const store = new Map();
    const failingStorageClient = {
      async get(key: string) { return store.get(key); },
      async set(key: string, val: any) {
        if (key.startsWith('dispatch-record:') && val.status === 'DISPATCHED') {
          throw new Error('KVS Network Timeout during persistence');
        }
        store.set(key, val);
      },
      async delete(key: string) { store.delete(key); }
    };

    await seedSimulationSnapshotsIn(failingStorageClient, SAMPLE_APPROVED_DECISION_BETA.scenarioHash);
    await recordDecision(SAMPLE_APPROVED_DECISION_BETA, failingStorageClient, COMMANDER_AUTH);

    const result = await createTestDispatchTicket(
      { decisionId: 'DEC-2026-0050' },
      { ...AUTH_OPTIONS, customJiraClient: workingJiraClient, storageOverride: failingStorageClient }
    );

    expect(result.success).toBe(true);
    expect(result.issueKey).toBe('EMERG-703');
    expect(result.kvsSyncWarning).toContain('KVS record update failed');
  });

  it('TEST-IDEMP-10: [Mocked] Recovers from KVS failure via JQL search reconciliation on retry without duplicate ticket', async () => {
    const store = new Map();
    const flakyStorage = {
      async get(key: string) { return store.get(key); },
      async set(key: string, val: any) {
        if (key.startsWith('dispatch-record:') && val.status === 'DISPATCHED') {
          throw new Error('KVS Network Disruption');
        }
        store.set(key, val);
      },
      async delete(key: string) { store.delete(key); }
    };

    await seedSimulationSnapshotsIn(flakyStorage, SAMPLE_APPROVED_DECISION_BETA.scenarioHash);
    await recordDecision(SAMPLE_APPROVED_DECISION_BETA, flakyStorage, COMMANDER_AUTH);

    const jiraStore = new Map<string, any>();
    const durableJiraClient = {
      async searchJira(jql: string) {
        const results: any[] = [];
        for (const [, issue] of jiraStore.entries()) {
          if (issue.labels?.some((l: string) => jql.includes(l))) {
            results.push(issue);
          }
        }
        return results;
      },
      async requestJira(path: string, opts: any) {
        if (path === '/rest/api/3/issue') {
          const issue = {
            id: '10777',
            key: 'EMERG-777',
            self: 'https://test/issue/10777',
            labels: opts.body.fields.labels
          };
          jiraStore.set('EMERG-777', issue);
          return issue;
        }
        throw new Error(`Unexpected path ${path}`);
      }
    };

    // First run creates ticket in Jira, KVS sync fails
    const firstRes = await createTestDispatchTicket(
      { decisionId: 'DEC-2026-0050' },
      { ...AUTH_OPTIONS, customJiraClient: durableJiraClient, storageOverride: flakyStorage }
    );
    expect(firstRes.success).toBe(true);
    expect(firstRes.issueKey).toBe('EMERG-777');
    expect(firstRes.kvsSyncWarning).toBeDefined();

    // Healed storage on retry: JQL search finds EMERG-777 and adopts without duplicate creation
    const healedStorage = {
      async get(key: string) { return store.get(key); },
      async set(key: string, val: any) { store.set(key, val); },
      async delete(key: string) { store.delete(key); }
    };

    const retryRes = await createTestDispatchTicket(
      { decisionId: 'DEC-2026-0050' },
      { ...AUTH_OPTIONS, customJiraClient: durableJiraClient, storageOverride: healedStorage }
    );
    expect(retryRes.success).toBe(true);
    expect(retryRes.issueKey).toBe('EMERG-777');
    expect(retryRes.reconciledFromJira).toBe(true);
    expect(jiraStore.size).toBe(1); // Exactly one ticket created!
  });

  it('TEST-JSM-CREW-01: Auto-picks on-duty specialists, creates parent + per-specialist Jira Subtasks with personal @mention + tools + location + timing, and stays idempotent', async () => {
    const store = new Map<string, any>();
    const storage = {
      async get(key: string) { return store.get(key); },
      async set(key: string, val: any) { store.set(key, val); },
      async delete(key: string) { store.delete(key); }
    };

    await seedSimulationSnapshotsIn(storage, SAMPLE_APPROVED_DECISION_BETA.scenarioHash);
    await recordDecision(SAMPLE_APPROVED_DECISION_BETA, storage, COMMANDER_AUTH);

    await storage.set('crew:roster:EMERG', JSON.stringify([
      {
        accountId: 'acc-pump-1',
        displayName: 'Alex Pump',
        specialty: 'MOBILE_PUMP',
        agency: 'Water Sector',
        onDuty: true
      },
      {
        accountId: 'acc-oem-1',
        displayName: 'Sam Coordinator',
        specialty: 'FLOOD_BARRIER',
        agency: 'Public Works / EOC',
        onDuty: true
      }
    ]));

    const createdPayloads: any[] = [];
    const createdKeys = ['EMERG-888', 'EMERG-889', 'EMERG-890'];
    const jiraClient = {
      async searchJira() { return []; },
      async requestJira(path: string, opts: any) {
        if (path === '/rest/api/3/project/EMERG') {
          return {
            issueTypes: [
              { name: 'Task', subtask: false },
              { name: 'Subtask', subtask: true }
            ]
          };
        }
        if (path === '/rest/api/3/issue') {
          const idx = createdPayloads.length;
          createdPayloads.push(opts.body);
          const key = createdKeys[idx] || `EMERG-${888 + idx}`;
          return {
            id: String(10888 + idx),
            key,
            self: `https://example.atlassian.net/rest/api/3/issue/${10888 + idx}`
          };
        }
        throw new Error(`Unexpected path ${path}`);
      }
    };

    const res: any = await createDispatchTicket(
      { decisionId: 'DEC-2026-0050', deploymentWindow: 'Next 25 minutes' },
      { ...AUTH_OPTIONS, customJiraClient: jiraClient, storageOverride: storage }
    );

    expect(res.success).toBe(true);
    expect(res.issueKey).toBe('EMERG-888');
    expect(createdPayloads).toHaveLength(3);

    // Parent issue assertions
    const parentPayload = createdPayloads[0];
    expect(parentPayload.fields.issuetype).toEqual({ name: 'Task' });
    expect(parentPayload.fields.assignee).toEqual({ accountId: 'acc-pump-1' });
    const adfJson = JSON.stringify(parentPayload.fields.description);
    expect(adfJson).toContain('"type":"mention"');
    expect(adfJson).toContain('"id":"acc-pump-1"');
    expect(adfJson).toContain('"id":"acc-oem-1"');
    expect(adfJson).toContain('2.0 m³/s trailer-mounted diesel suction pump');
    expect(adfJson).toContain('Two-way radio kit');
    expect(adfJson).toContain('Next 25 minutes');
    expect(res.assignedCrew?.leadAssigneeAccountId).toBe('acc-pump-1');
    expect(res.assignedCrew?.recommendedCrew).toHaveLength(2);

    // Specialist Subtask #1 (Mobile Pump Operator)
    const sub1 = createdPayloads[1];
    expect(sub1.fields.parent).toEqual({ key: 'EMERG-888' });
    expect(sub1.fields.issuetype).toEqual({ name: 'Subtask' });
    expect(sub1.fields.assignee).toEqual({ accountId: 'acc-pump-1' });
    expect(sub1.fields.labels).toContain('delta-specialist-task');
    expect(sub1.fields.labels).toContain('parent-delta-disp-dec-2026-0050-plan-beta');
    expect(sub1.fields.labels).not.toContain('delta-disp-dec-2026-0050-plan-beta');
    const sub1Adf = JSON.stringify(sub1.fields.description);
    expect(sub1Adf).toContain('"id":"acc-pump-1"');
    expect(sub1Adf).toContain('"@Alex Pump"');
    expect(sub1Adf).not.toContain('"id":"acc-oem-1"');
    expect(sub1Adf).toContain('2.0 m³/s trailer-mounted diesel suction pump');
    expect(sub1Adf).toContain('Next 25 minutes');
    expect(sub1Adf).toContain('EMERG-888');

    // Specialist Subtask #2 (Cross-Agency Liaison)
    const sub2 = createdPayloads[2];
    expect(sub2.fields.parent).toEqual({ key: 'EMERG-888' });
    expect(sub2.fields.issuetype).toEqual({ name: 'Subtask' });
    expect(sub2.fields.assignee).toEqual({ accountId: 'acc-oem-1' });
    const sub2Adf = JSON.stringify(sub2.fields.description);
    expect(sub2Adf).toContain('"id":"acc-oem-1"');
    expect(sub2Adf).toContain('"@Sam Coordinator"');
    expect(sub2Adf).not.toContain('"id":"acc-pump-1"');
    expect(sub2Adf).toContain('Two-way radio kit');
    expect(sub2Adf).toContain('Next 25 minutes');

    expect(res.specialistSubtasks).toHaveLength(2);
    expect(res.specialistSubtasks[0]).toMatchObject({
      issueKey: 'EMERG-889',
      issueUrl: 'https://example.atlassian.net/browse/EMERG-889',
      accountId: 'acc-pump-1'
    });
    expect(res.specialistSubtasks[1]).toMatchObject({
      issueKey: 'EMERG-890',
      issueUrl: 'https://example.atlassian.net/browse/EMERG-890',
      accountId: 'acc-oem-1'
    });

    // Idempotent retry must NOT create duplicate parent or subtasks
    const retryRes: any = await createDispatchTicket(
      { decisionId: 'DEC-2026-0050', deploymentWindow: 'Next 25 minutes' },
      { ...AUTH_OPTIONS, customJiraClient: jiraClient, storageOverride: storage }
    );
    expect(retryRes.isExisting).toBe(true);
    expect(retryRes.issueKey).toBe('EMERG-888');
    expect(retryRes.specialistSubtasks).toHaveLength(2);
    expect(createdPayloads).toHaveLength(3);
  });

  it('TEST-JSM-CREW-02: Gracefully skips specialist subtasks with warning when project has no Subtask issue type', async () => {
    const store = new Map<string, any>();
    const storage = {
      async get(key: string) { return store.get(key); },
      async set(key: string, val: any) { store.set(key, val); },
      async delete(key: string) { store.delete(key); }
    };

    await seedSimulationSnapshotsIn(storage, SAMPLE_APPROVED_DECISION_BETA.scenarioHash);
    await recordDecision(SAMPLE_APPROVED_DECISION_BETA, storage, COMMANDER_AUTH);
    await storage.set('crew:roster:EMERG', JSON.stringify([
      { accountId: 'acc-pump-1', displayName: 'Alex Pump', specialty: 'MOBILE_PUMP', agency: 'Water Sector', onDuty: true }
    ]));

    let issuePostCount = 0;
    const jiraClient = {
      async searchJira() { return []; },
      async requestJira(path: string) {
        if (path === '/rest/api/3/project/EMERG') {
          return { issueTypes: [{ name: 'Task', subtask: false }] };
        }
        if (path === '/rest/api/3/issue') {
          issuePostCount += 1;
          return { id: '10900', key: 'EMERG-900', self: 'https://example.atlassian.net/rest/api/3/issue/10900' };
        }
        throw new Error(`Unexpected path ${path}`);
      }
    };

    const res: any = await createDispatchTicket(
      { decisionId: 'DEC-2026-0050' },
      { ...AUTH_OPTIONS, customJiraClient: jiraClient, storageOverride: storage }
    );

    expect(res.success).toBe(true);
    expect(res.issueKey).toBe('EMERG-900');
    expect(issuePostCount).toBe(1);
    expect(res.specialistSubtasks).toBeUndefined();
    expect(res.subtaskWarnings?.[0]).toContain('no Jira Subtask issue type enabled');
  });

  it('TEST-NATIVE-01: Plan Gamma ADF prints culvert-jetting equipment instead of hardcoded pump/sandbags', () => {
    const adf = buildDispatchAdfDescription(
      { decisionId: 'DEC-GAMMA-1', planId: 'plan-gamma', priority: 'High' },
      { decisionId: 'DEC-GAMMA-1', chosenPlan: { planId: 'plan-gamma', name: 'Plan Gamma: Emergency High-Pressure Culvert Jetting' } },
      { name: 'Brookline Ave Culvert', wgs84Formatted: '42.33, -71.10', epsg26986Formatted: '232400, 898500', gridCellFormatted: '[17, 26]', accessCorridor: 'Brookline Ave' },
      'delta-disp-gamma',
      null
    );
    const adfText = JSON.stringify(adf);
    expect(adfText).toContain('High-Pressure Hydro-Jetting Unit (3,000 PSI / 80 GPM)');
    expect(adfText).toContain('Heavy-Duty Winch & Rigging Assembly');
    expect(adfText).toContain('ICS Task Force Dispatch Split & FEMA-Typed Equipment');
    expect(adfText).not.toContain('1x High-Capacity Diesel Pump (12.5 m³/s)');
    expect(adfText).not.toContain('500x Heavy-Duty Sandbag Units');
    expect(adfText).not.toContain('No on-duty specialists configured in Crew Roster');
  });

  it('TEST-NATIVE-02: resolveNativeJiraRoutingForPlan prefers matching Jira Component Lead and falls back to least-loaded user', async () => {
    const { resolveNativeJiraRoutingForPlan } = await import('../../src/resolvers/crewRoster.js');
    const compRouted = resolveNativeJiraRoutingForPlan('plan-gamma', 'PLAT', {
      components: [
        { id: '101', name: 'Culvert Jetting Crew', lead: { accountId: 'acc-lead', displayName: 'Lead Jetter' } }
      ],
      usersWithWorkload: [
        { accountId: 'acc-other', displayName: 'Other User', openTicketCount: 0 }
      ]
    });
    expect(compRouted.routingSource).toBe('JIRA_COMPONENT_LEAD');
    expect(compRouted.matchedComponents).toEqual([{ id: '101', name: 'Culvert Jetting Crew' }]);
    expect(compRouted.recommendedCrew[0].user.accountId).toBe('acc-lead');

    const fallbackRouted = resolveNativeJiraRoutingForPlan('plan-beta', 'PLAT', {
      components: [],
      usersWithWorkload: [
        { accountId: 'acc-busy', displayName: 'Busy User', openTicketCount: 5 },
        { accountId: 'acc-free', displayName: 'Free User', openTicketCount: 1 }
      ]
    });
    expect(fallbackRouted.routingSource).toBe('JIRA_LEAST_LOADED_MEMBER');
    expect(fallbackRouted.recommendedCrew[0].user.accountId).toBe('acc-free');
  });

  it('TEST-NATIVE-03: Multi-role subtasks split equipment across distinct teammates, set Highest priority & today duedate, use ADF tables, and attach Confluence remotelink', async () => {
    const store = new Map<string, any>();
    const storage = {
      async get(key: string) { return store.get(key); },
      async set(key: string, val: any) { store.set(key, val); },
      async delete(key: string) { store.delete(key); }
    };

    await seedSimulationSnapshotsIn(storage, SAMPLE_APPROVED_DECISION_BETA.scenarioHash);
    const decisionWithConf = {
      ...SAMPLE_APPROVED_DECISION_BETA,
      decisionId: 'DEC-MULTI-01',
      confluencePageUrl: 'https://one-atlas-xttm.atlassian.net/wiki/spaces/EO/pages/12345'
    };
    await recordDecision(decisionWithConf, storage, COMMANDER_AUTH);

    const postedIssues: any[] = [];
    const postedRemoteLinks: any[] = [];
    const jiraClient = {
      async searchJira() { return []; },
      async getAssignableUsersWithWorkload() {
        return [
          { accountId: 'user-a', displayName: 'Alice Ops', openTicketCount: 0 },
          { accountId: 'user-b', displayName: 'Bob Safety', openTicketCount: 1 }
        ];
      },
      async requestJira(path: string, opts?: any) {
        if (path === '/rest/api/3/project/EMERG') {
          return { issueTypes: [{ name: 'Task', subtask: false }, { name: 'Sub-task', subtask: true }] };
        }
        if (path === '/rest/api/3/project/EMERG/components') {
          return [{ id: '201', name: 'Mobile Pump Crew', lead: { accountId: 'user-a', displayName: 'Alice Ops' } }];
        }
        if (path === '/rest/api/3/issue') {
          postedIssues.push(opts.body);
          const idx = postedIssues.length;
          return { id: String(1000 + idx), key: `EMERG-${1000 + idx}`, self: `https://example.atlassian.net/rest/api/3/issue/EMERG-${1000 + idx}` };
        }
        if (path === '/rest/api/3/issue/EMERG-1001/remotelink') {
          postedRemoteLinks.push(opts.body);
          return { id: 'rl-1' };
        }
        throw new Error(`Unexpected path ${path}`);
      }
    };

    const res: any = await createDispatchTicket(
      { decisionId: 'DEC-MULTI-01' },
      { ...AUTH_OPTIONS, customJiraClient: jiraClient, storageOverride: storage }
    );

    expect(res.success).toBe(true);
    expect(postedIssues).toHaveLength(3); // 1 parent + 2 role-specific subtasks for Plan Beta
    const parent = postedIssues[0].fields;
    const sub1 = postedIssues[1].fields;
    const sub2 = postedIssues[2].fields;

    const todayStr = new Date().toISOString().slice(0, 10);
    expect(parent.priority.name).toBe('Highest');
    expect(parent.duedate).toBe(todayStr);
    expect(sub1.priority.name).toBe('Highest');
    expect(sub1.duedate).toBe(todayStr);
    expect(sub2.priority.name).toBe('Highest');
    expect(sub2.duedate).toBe(todayStr);

    // Distinct teammates across subtasks
    expect(sub1.assignee.accountId).toBe('user-a');
    expect(sub2.assignee.accountId).toBe('user-b');

    // Native ADF panel + tables + ICS Task Force sizing
    expect(parent.description.content.some((n: any) => n.type === 'panel')).toBe(true);
    expect(parent.description.content.filter((n: any) => n.type === 'table')).toHaveLength(2);
    expect(sub1.description.content.some((n: any) => n.type === 'panel')).toBe(true);
    expect(sub1.description.content.some((n: any) => n.type === 'table')).toBe(true);
    const parentText = JSON.stringify(parent.description);
    const sub1Text = JSON.stringify(sub1.description);
    expect(parentText).toContain('Total Mobilized: 12 responders across 2 ICS Task Forces');
    expect(parentText).toContain('Pump array equivalent to 2.0 m³/s (~8 trailer pumps, illustrative)');
    expect(sub1Text).toContain('6 personnel');
    expect(sub1Text).toContain('Mobile Dewatering Pump Task Force');

    // Verify 3-Task-Force plan-custom routing reports 20 total personnel
    const { resolveNativeJiraRoutingForPlan } = await import('../../src/resolvers/crewRoster.js');
    const customRouting = resolveNativeJiraRoutingForPlan('plan-custom', 'PLAT', {
      components: [
        { id: '1', name: 'Mobile Pump Crew', lead: { accountId: 'u1', displayName: 'Nomathemba Ncube' } },
        { id: '2', name: 'Flood Barrier Crew', lead: { accountId: 'u2', displayName: 'Mitch Davis' } },
        { id: '3', name: 'Culvert Jetting Crew', lead: { accountId: 'u3', displayName: 'Alana Grant' } }
      ]
    });
    expect(customRouting.taskForceCount).toBe(3);
    expect(customRouting.totalPersonnel).toBe(20);
    expect(customRouting.recommendedCrew.map((c: any) => c.crewSize)).toEqual([6, 7, 7]);

    // Confluence remotelink attached
    expect(postedRemoteLinks).toHaveLength(1);
    expect(postedRemoteLinks[0].object.url).toBe('https://one-atlas-xttm.atlassian.net/wiki/spaces/EO/pages/12345');
  });

  it('TEST-CORE6-01: Live JQL workload sorting, @mention crews + watchers, Start/Due/Estimate + fallback, Linked work items, Plan Beta component isolation, and ADF taskList', async () => {
    const { getAssignableUsersWithWorkload, resolveNativeJiraRoutingForPlan } = await import('../../src/resolvers/crewRoster.js');
    const workloadClient = {
      async requestJira(path: string) {
        if (path.startsWith('/rest/api/3/user/assignable/search?project=PLAT&maxResults=50')) {
          return [
            { accountId: 'u-busy', displayName: 'Busy Lead', accountType: 'atlassian' },
            { accountId: 'u-free-1', displayName: 'Free Teammate 1', accountType: 'atlassian' },
            { accountId: 'u-free-2', displayName: 'Free Teammate 2', accountType: 'atlassian' },
            { accountId: 'u-free-3', displayName: 'Free Teammate 3', accountType: 'atlassian' }
          ];
        }
        if (path === '/rest/api/3/search/jql') {
          return {
            issues: [
              { fields: { assignee: { accountId: 'u-busy' } } },
              { fields: { assignee: { accountId: 'u-busy' } } },
              { fields: { assignee: { accountId: 'u-free-2' } } }
            ]
          };
        }
        return {};
      }
    };
    const wlRes: any = await getAssignableUsersWithWorkload('PLAT', { accountId: 'u-busy' }, workloadClient);
    expect(wlRes.success).toBe(true);
    expect(wlRes.data.map((u: any) => u.accountId)).toEqual(['u-free-1', 'u-free-3', 'u-free-2', 'u-busy']);
    expect(wlRes.data[0].availabilityLabel).toBe('Available (0 open)');

    // Core 5: Plan Beta must NEVER attach Culvert Jetting Crew or Flood Barrier Crew
    const routing = resolveNativeJiraRoutingForPlan('plan-beta', 'PLAT', {
      components: [
        { id: '10', name: 'Mobile Pump Crew', lead: { accountId: 'u-busy', displayName: 'Busy Lead' } },
        { id: '20', name: 'Flood Barrier Crew', lead: { accountId: 'u-free-2', displayName: 'Free Teammate 2' } },
        { id: '30', name: 'Culvert Jetting Crew', lead: { accountId: 'u-free-3', displayName: 'Free Teammate 3' } }
      ],
      usersWithWorkload: wlRes.data
    });
    expect(routing.matchedComponents.map((c: any) => c.name)).toEqual(['Mobile Pump Crew']);
    expect(routing.recommendedCrew[0].crewMembers.length).toBeGreaterThanOrEqual(1);
    expect(routing.recommendedCrew[1].componentName).toBeNull();

    const store = new Map<string, any>();
    const storage = {
      async get(key: string) { return store.get(key); },
      async set(key: string, val: any) { store.set(key, val); },
      async delete(key: string) { store.delete(key); }
    };
    await seedSimulationSnapshotsIn(storage, SAMPLE_APPROVED_DECISION_BETA.scenarioHash);
    await recordDecision({
      ...SAMPLE_APPROVED_DECISION_BETA,
      decisionId: 'DEC-CORE6-01',
      projectKey: 'PLAT',
      linkedIssueKey: undefined,
      humanApprover: { displayName: 'Cmdr. Vance' }
    }, storage, { accountId: 'qm:commander-vance', context: { extension: { project: { key: 'PLAT' } } } });

    const createdPayloads: any[] = [];
    const watcherCalls: string[] = [];
    const issueLinks: any[] = [];
    let rejectedOptionalOnce = false;
    let seq = 100;

    const jiraClient = {
      async searchJira(jql: string) {
        if (jql.includes('statusCategory != Done')) {
          return [{ key: 'PLAT-901' }, { key: 'PLAT-902' }];
        }
        return [];
      },
      async requestJira(path: string, opts?: any) {
        if (path.startsWith('/rest/api/3/project/PLAT/components')) {
          return [
            { id: '10', name: 'Mobile Pump Crew', lead: { accountId: 'u-busy', displayName: 'Busy Lead' } },
            { id: '30', name: 'Culvert Jetting Crew', lead: { accountId: 'u-free-3', displayName: 'Free Teammate 3' } }
          ];
        }
        if (path.startsWith('/rest/api/3/issue/createmeta')) {
          return {
            projects: [{
              issuetypes: [{
                fields: {
                  customfield_10015: { name: 'Start date' },
                  timetracking: { name: 'Time tracking' }
                }
              }]
            }]
          };
        }
        if (path === '/rest/api/3/project/PLAT' || path.startsWith('/rest/api/3/project/PLAT/statuses')) {
          return { issueTypes: [{ name: 'Task', subtask: false }, { name: 'Subtask', subtask: true }] };
        }
        if (path === '/rest/api/3/issue' && opts?.method === 'POST') {
          if (!rejectedOptionalOnce && opts.body?.fields?.customfield_10015) {
            rejectedOptionalOnce = true;
            const err: any = new Error("Field 'customfield_10015' cannot be set. It is not on the appropriate screen.");
            err.status = 400;
            throw err;
          }
          createdPayloads.push(opts.body);
          seq += 1;
          return { key: `PLAT-${seq}`, id: String(seq), self: `https://one-atlas-xttm.atlassian.net/rest/api/3/issue/${seq}` };
        }
        if (path.endsWith('/watchers')) {
          watcherCalls.push(path);
          return {};
        }
        if (path === '/rest/api/3/issueLink') {
          issueLinks.push(opts.body);
          return {};
        }
        return {};
      },
      async getAssignableUsersWithWorkload() {
        return wlRes.data;
      }
    };

    const res: any = await createDispatchTicket(
      { decisionId: 'DEC-CORE6-01', projectKey: 'PLAT' },
      { ...AUTH_OPTIONS, customJiraClient: jiraClient, storageOverride: storage }
    );

    expect(res.success).toBe(true);
    expect(res.issueKey).toBe('PLAT-101');
    expect(rejectedOptionalOnce).toBe(true);
    // Parent + 2 subtasks created cleanly despite initial screen-field rejection
    expect(createdPayloads).toHaveLength(3);
    // Core 5: Parent components only include Mobile Pump Crew
    expect(createdPayloads[0].fields.components).toEqual([{ id: '10' }]);
    const parentText = JSON.stringify(createdPayloads[0].fields.description);
    expect(parentText).not.toContain('Culvert Jetting Crew — Emergency Corridor');
    // Core 2: Named @mentions + workload + Watchers + 3-tier Command Chain
    expect(parentText).toContain('"type":"mention"');
    expect(parentText).toContain('Available (0 open)');
    expect(parentText).toContain('Command Chain: Incident Commander (');
    expect(parentText).toContain('Jira Coordinators (Lead + Support)');
    expect(parentText).toContain('Field Unit Template (ICS)');
    expect(watcherCalls.length).toBeGreaterThanOrEqual(3);
    // Core 4: Linked work items
    expect(res.linkedWorkItems).toEqual(['PLAT-901', 'PLAT-902']);
    expect(issueLinks).toHaveLength(2);
    // Core 6: Interactive ADF taskList checkboxes on subtasks
    const sub1Desc = JSON.stringify(createdPayloads[1].fields.description);
    expect(sub1Desc).toContain('"type":"taskList"');
    expect(sub1Desc).toContain('"type":"taskItem"');
    expect(sub1Desc).toContain('"state":"TODO"');
  });

  it('attaches Confluence remote link when confluenceUrl is passed and formats Plan Custom subtask summaries without em-dashes', async () => {
    const store = new Map<string, any>();
    const storage = {
      async get(key: string) { return store.get(key); },
      async set(key: string, val: any) { store.set(key, val); },
      async delete(key: string) { store.delete(key); }
    };

    const customDecision = {
      ...SAMPLE_APPROVED_DECISION_BETA,
      decisionId: 'DEC-CUSTOM-CONFLUENCE',
      chosenPlan: {
        ...SAMPLE_APPROVED_DECISION_BETA.chosenPlan,
        id: 'plan-custom',
        planId: 'plan-custom',
        name: 'Plan Custom: Commander / Auto-Suggested Mix',
        type: 'CUSTOM_HYBRID',
        targetLocation: {
          name: 'Custom / Auto-Suggested Multi-Point Staging',
          gridCell: [38, 14]
        }
      }
    };

    await seedSimulationSnapshotsIn(storage, customDecision.scenarioHash);
    await recordDecision(customDecision, storage, COMMANDER_AUTH);

    const createdPayloads: any[] = [];
    const remoteLinks: any[] = [];
    const attachments: any[] = [];
    const jiraClient = {
      async searchJira() { return []; },
      async requestJira(path: string, opts: any) {
        if (path === '/rest/api/3/project/PLAT') {
          return {
            issueTypes: [
              { name: 'Task', subtask: false },
              { name: 'Subtask', subtask: true }
            ]
          };
        }
        if (path === '/rest/api/3/issue') {
          const idx = createdPayloads.length;
          createdPayloads.push(opts.body);
          return { id: String(200 + idx), key: `PLAT-${200 + idx}` };
        }
        if (path === '/rest/api/3/issue/PLAT-200/remotelink') {
          remoteLinks.push(opts.body);
          return { id: 901 };
        }
        if (path === '/rest/api/3/issue/PLAT-200/attachments') {
          attachments.push({ headers: opts.headers, body: opts.body });
          return [{ id: 'att-1' }];
        }
        return {};
      },
      async getAssignableUsersWithWorkload() {
        return [
          { accountId: 'u-1', displayName: 'Alana Grant', openTicketCount: 0 },
          { accountId: 'u-2', displayName: 'Devon Brooks', openTicketCount: 0 },
          { accountId: 'u-3', displayName: 'Marcus Chen', openTicketCount: 1 }
        ];
      }
    };

    const res: any = await createDispatchTicket(
      {
        decisionId: 'DEC-CUSTOM-CONFLUENCE',
        projectKey: 'PLAT',
        confluenceUrl: 'https://one-atlas-xttm.atlassian.net/wiki/spaces/SD/pages/12345',
        mapPngDataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
      },
      { ...AUTH_OPTIONS, customJiraClient: jiraClient, storageOverride: storage }
    );

    expect(res.success).toBe(true);
    expect(res.mapAttachmentUploaded).toBe(true);
    expect(attachments).toHaveLength(1);
    expect(attachments[0].headers['X-Atlassian-Token']).toBe('no-check');
    expect(remoteLinks).toHaveLength(1);
    expect(remoteLinks[0].object.url).toBe('https://one-atlas-xttm.atlassian.net/wiki/spaces/SD/pages/12345');
    expect(createdPayloads.length).toBeGreaterThan(1);
    expect(createdPayloads[1].fields.summary).toBe('[Mobile Pump Crew] Plan Custom: Multi-Point Staging');
    expect(createdPayloads[1].fields.summary).not.toContain('—');
  });

  it('links only originating field-report issues and matching-decision issues, excluding older DELTA dispatches and subtasks', async () => {
    const store = new Map<string, any>();
    const storage = {
      async get(key: string) { return store.get(key); },
      async set(key: string, val: any) { store.set(key, val); },
      async delete(key: string) { store.delete(key); }
    };
    const decision = {
      ...SAMPLE_APPROVED_DECISION_BETA,
      decisionId: 'DEC-LINK-FILTER',
      linkedIssueKey: undefined,
      projectKey: 'PLAT',
      humanApprover: { displayName: 'Nomathemba Ncube', role: 'Incident Commanders' }
    };
    await seedSimulationSnapshotsIn(storage, decision.scenarioHash);
    await recordDecision(
      decision,
      storage,
      { ...COMMANDER_AUTH, accountId: 'acc-commander-1', displayName: 'Nomathemba Ncube' }
    );

    const linkedTargets: string[] = [];
    const jiraClient = {
      async requestJira(path: string, opts: any = {}) {
        if (path === '/rest/api/3/project/PLAT') {
          return { issueTypes: [{ name: 'Task', subtask: false }, { name: 'Subtask', subtask: true }] };
        }
        if (path === '/rest/api/3/issue' && opts.method === 'POST') {
          const body = opts.body;
          if (body?.fields?.issuetype?.name === 'Subtask') {
            return { id: '201', key: 'PLAT-301', self: 'https://example.atlassian.net/rest/api/3/issue/201' };
          }
          return { id: '200', key: 'PLAT-300', self: 'https://example.atlassian.net/rest/api/3/issue/200' };
        }
        if (path === '/rest/api/3/search/jql') {
          const parsedBody = typeof opts.body === 'string' ? JSON.parse(opts.body) : opts.body;
          if (String(parsedBody?.jql || '').includes('summary ~ "flood"')) {
            return {
              issues: [
                { key: 'PLAT-10', fields: { summary: 'Emergency Sandbag Deployment - Longwood Ambulance Bay', labels: ['delta-flood'], issuetype: { subtask: false } } },
                { key: 'PLAT-20', fields: { summary: 'FIELD DISPATCH: Plan Beta [DEC-OLD]', labels: ['delta-dispatch', 'DEC-OLD'], issuetype: { subtask: false } } },
                { key: 'PLAT-21', fields: { summary: '[Mobile Pump Crew] Plan Beta', labels: ['delta-dispatch'], issuetype: { subtask: true } } },
                { key: 'PLAT-22', fields: { summary: 'FIELD DISPATCH: Companion Task', labels: ['delta-dispatch', 'DEC-LINK-FILTER'], issuetype: { subtask: false } } }
              ]
            };
          }
          return { issues: [] };
        }
        if (path === '/rest/api/3/issueLink') {
          linkedTargets.push(opts.body.outwardIssue.key);
          return {};
        }
        return {};
      }
    };

    const res: any = await createDispatchTicket(
      { decisionId: 'DEC-LINK-FILTER', projectKey: 'PLAT' },
      { ...AUTH_OPTIONS, customJiraClient: jiraClient, storageOverride: storage }
    );
    expect(res.success).toBe(true);
    expect(linkedTargets).toEqual(['PLAT-10', 'PLAT-22']);
  });
});
});
