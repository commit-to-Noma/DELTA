/**
 * DELTA Phase 4: Atlassian Rovo Agent & Teamwork Graph Integration Test Suite
 * 
 * Verifies:
 * 1. Rovo Action handler returns NO_RUN when uninitialized (Truth Gate compliance).
 * 2. saveInterventionsEvaluation enforces session authentication.
 * 3. evaluateInterventions returns real multi-scenario differentials and rankings.
 * 4. Deterministic engineering explanations generated strictly from computed solver metrics.
 * 5. Teamwork Graph query returns authoritative healthcare facilities, drainage nodes, and dependency edges.
 * 6. Facility drainage dependencies accurately map BWH and BIDMC to the Brookline culvert.
 * 7. MCP tools schema and SKILL.md documentation integrity.
 */

import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import {
  handler,
  saveInterventionsEvaluation,
  evaluateInterventions,
  buildRovoEngineeringExplanation,
  queryTeamworkGraph,
  queryFacilityDrainageDependencies,
  __resetInMemoryStore
} from '../../src/resolvers/index.js';
import {
  parseTeamworkGraphResponse,
  fetchWithBackoff,
  TWG_OPERATION_NAME,
  TWG_PAGE_SIZE
} from '../../src/resolvers/teamworkGraph.js';

describe('Phase 4: Atlassian Rovo Agent & Teamwork Graph Suite', () => {
  beforeEach(() => {
    __resetInMemoryStore();
  });

  const SAMPLE_EVALUATION = {
    stormId: '50-year',
    stormLabel: 'NOAA Atlas 14 50-Year Design Burst (104.2 mm total depth)',
    baseline: {
      totalWaterVolumeM3: 50000,
      cumulativeDrainageM3: 8567,
      currentStorageM3: 41433,
      maxWaterDepthM: 0.384,
      impassableRoadCount: 6,
      atRiskHospitalCount: 2,
      hospitals: [{ name: 'Riverside Medical Center' }]
    },
    simulationMetadata: {
      activeDisruptionLabels: ['Riverside Canal Culvert Blockage']
    },
    differentials: {
      'plan-alpha': {
        avoidedSurfaceVolumeM3: 0,
        peakDepthReductionM: 0.0,
        protectedRoadCount: 1,
        protectedRoadNames: ['Francis St Ambulance Approach'],
        improvedHospitalCount: 1
      },
      'plan-beta': {
        avoidedSurfaceVolumeM3: 3580,
        peakDepthReductionM: 0.042,
        protectedRoadCount: 2,
        protectedRoadNames: ['Brookline Ave North', 'Muddy River Siphon Approach'],
        improvedHospitalCount: 1
      },
      'plan-gamma': {
        avoidedSurfaceVolumeM3: 11420,
        peakDepthReductionM: 0.128,
        protectedRoadCount: 6,
        protectedRoadNames: [
          'Brookline Ave',
          'Francis St',
          'Fenwood Rd',
          'Pilgrim Rd',
          'Longwood Ave',
          'Binney St'
        ],
        improvedHospitalCount: 2
      }
    },
    ranking: {
      mostVolumeAvoided: 'plan-gamma',
      mostRoadsProtected: 'plan-gamma',
      recommendedPlanId: 'plan-gamma',
      recommendationRationale: 'Plan Gamma clears Brookline culvert, restoring 12.5 m³/s gravitational outflow and avoiding 11,420 m³ of flood storage.'
    }
  };

  const AUTHENTICATED_SESSION = {
    accountId: 'qm:test-incident-commander',
    principal: { accountId: 'qm:test-incident-commander' },
    project: { key: 'DEMO' }
  };

  const GLOBAL_AUTHENTICATED_SESSION = {
    accountId: 'qm:test-incident-commander',
    principal: { accountId: 'qm:test-incident-commander' }
  };

  it('TEST-ROVO-01: evaluateInterventions returns NO_RUN when uninitialized (Truth Gate compliance)', async () => {
    const res = await evaluateInterventions();
    expect(res.success).toBe(true);
    expect(res.status).toBe('NO_RUN');
    expect(res.data).toBeUndefined();
    expect(res.message).toContain('No saved run. Open DELTA Engine -> Compare Plans first.');
  });

  it('TEST-ROVO-02: saveInterventionsEvaluation enforces session authentication', async () => {
    // Unauthenticated caller should fail closed
    await expect(
      saveInterventionsEvaluation(SAMPLE_EVALUATION, null, { accountId: 'anonymous' })
    ).rejects.toThrow('Authentication failure');
  });

  it('TEST-ROVO-03: saveInterventionsEvaluation persists real multi-scenario evaluation into KVS', async () => {
    const saveRes = await saveInterventionsEvaluation(SAMPLE_EVALUATION, null, AUTHENTICATED_SESSION);
    expect(saveRes.success).toBe(true);
    expect(saveRes.data.differentials['plan-gamma'].avoidedSurfaceVolumeM3).toBe(11420);
    expect(saveRes.data.savedByAccountId).toBe('qm:test-incident-commander');
    expect(saveRes.data.savedAt).toBeDefined();
  });

  it('TEST-ROVO-04: evaluateInterventions retrieves stored evaluation and Rovo explanation', async () => {
    await saveInterventionsEvaluation(SAMPLE_EVALUATION, null, GLOBAL_AUTHENTICATED_SESSION);

    const evalRes = await evaluateInterventions();
    expect(evalRes.success).toBe(true);
    expect(evalRes.status).toBe('COMPLETED_EVALUATION');
    expect(evalRes.data).toBeDefined();
    expect(evalRes.rovoExplanation).toBeDefined();
    expect(evalRes.rovoExplanation.headline).toContain('11,420 m³');
    expect(evalRes.rovoExplanation.planBreakdown.length).toBe(3);
  });

  it('TEST-ROVO-05: buildRovoEngineeringExplanation embeds genuine computed physical deltas', () => {
    const explanation = buildRovoEngineeringExplanation(SAMPLE_EVALUATION);

    expect(explanation.headline).toContain('11,420 m³');
    expect(explanation.planBreakdown).toHaveLength(3);

    const gamma = explanation.planBreakdown.find(p => p.planId === 'plan-gamma');
    expect(gamma).toBeDefined();
    expect(gamma!.recommended).toBe(true);
    expect(gamma!.avoidedVolumeM3).toBe(11420);
    expect(gamma!.name).toContain('Riverside Canal Culvert Blockage');
    expect(gamma!.tradeOffSummary).toContain('Riverside Canal Culvert Blockage');
    expect(gamma!.tradeOffSummary).not.toContain('CULVERT-01-BROOKLINE');
    expect(explanation.planBreakdown.find(p => p.planId === 'plan-alpha')!.tradeOffSummary)
      .toContain('Riverside Medical Center');
    expect(gamma!.tradeOffSummary).toContain('6 road corridors moved below');
    expect(gamma!.tradeOffSummary).not.toContain('protecting all critical hospital corridors');
    expect(explanation.executiveSummary).not.toContain('eliminating ambulance access');

    const alpha = explanation.planBreakdown.find(p => p.planId === 'plan-alpha');
    expect(alpha).toBeDefined();
    expect(alpha!.recommended).toBe(false);
    expect(alpha!.avoidedVolumeM3).toBe(0);
    expect(alpha!.tradeOffSummary).toContain('Francis St');
    expect(alpha!.tradeOffSummary).toContain('1 road corridor moved below');
  });

  it('does not substitute zero for missing hydraulic or road-screening metrics', () => {
    const explanation = buildRovoEngineeringExplanation({
      differentials: {
        'plan-alpha': {},
        'plan-beta': {},
        'plan-gamma': {}
      },
      ranking: { recommendedPlanId: 'plan-gamma' }
    });
    const gamma = explanation.planBreakdown.find(p => p.planId === 'plan-gamma');

    expect(gamma?.avoidedVolumeM3).toBeNull();
    expect(gamma?.protectedRoads).toBeNull();
    expect(gamma?.tradeOffSummary).toContain('not reported');
    expect(explanation.headline).toContain('not reported');
  });

  it('TEST-ROVO-06: Rovo action handler executes evaluate-interventions and returns structured telemetry', async () => {
    await saveInterventionsEvaluation(SAMPLE_EVALUATION, null, AUTHENTICATED_SESSION);

    const rovoEvent = {
      action: { key: 'evaluate-interventions' },
      payload: { projectKey: 'DEMO' }
    };

    const res = await handler(rovoEvent, {}, {
      asUserClient: { async requestJira() { return { ok: true }; } }
    });
    expect(res.success).toBe(true);
    expect(res.status).toBe('COMPLETED_EVALUATION');
    expect(res.rovoExplanation.recommendationReasoning).toContain('Plan Gamma');
  });

  it('TEST-ROVO-07: queryTeamworkGraph returns authoritative healthcare facilities, drainage, and edges', async () => {
    const graphRes = await queryTeamworkGraph();
    expect(graphRes.success).toBe(true);
    expect(graphRes.nodes.length).toBeGreaterThanOrEqual(7);
    expect(graphRes.edges.length).toBeGreaterThanOrEqual(7);

    const facilityNodes = graphRes.nodes.filter(n => n.type === 'HEALTHCARE_FACILITY');
    expect(facilityNodes).toHaveLength(5);

    const facilityNames = facilityNodes.map(f => f.name);
    expect(facilityNames).toContain("Brigham and Women's Hospital");
    expect(facilityNames).toContain("Boston Children's Hospital");
    expect(facilityNames).toContain("Dana-Farber Cancer Institute");
  });

  it('TEST-ROVO-08: queryFacilityDrainageDependencies correctly maps Brigham and Women’s to Brookline Culvert', async () => {
    const bwhDeps = await queryFacilityDrainageDependencies('FACILITY-BWH');
    expect(bwhDeps.success).toBe(true);
    expect(bwhDeps.facility?.name).toBe("Brigham and Women's Hospital");
    expect(bwhDeps.drainingNodes).toHaveLength(1);
    expect(bwhDeps.drainingNodes[0].id).toBe('DRAIN-CULVERT-01');
    expect(bwhDeps.drainingNodes[0].metadata.capacityM3PerSec).toBe(12.5);
  });

  it('TEST-ROVO-09: MCP tools schema in mcp/tools.json matches all 8 Rovo actions', () => {
    const toolsPath = path.resolve(__dirname, '../../mcp/tools.json');
    expect(fs.existsSync(toolsPath)).toBe(true);

    const content = JSON.parse(fs.readFileSync(toolsPath, 'utf8'));
    expect(content.tools.map((t: any) => t.name)).toEqual([
      'get-simulation-status',
      'evaluate-interventions',
      'get-decision-record',
      'simulate-what-if',
      'list-decision-records',
      'query-teamwork-graph',
      'query-facility-dependencies',
      'query-related-context'
    ]);
  });

  it('TEST-ROVO-11: TWG response parser surfaces GraphQL errors instead of trusting ok', () => {
    expect(parseTeamworkGraphResponse({ errors: [{ message: 'bad query' }] })).toEqual({ nodes: [], error: 'TWG_GRAPHQL_ERROR: bad query' });
    expect(parseTeamworkGraphResponse(null).error).toBe('TWG_EMPTY_RESPONSE');
    const ok = parseTeamworkGraphResponse({ data: { search: { results: [{ id: '1', title: 'Runbook' }] } } });
    expect(ok.nodes).toHaveLength(1);
    expect(ok.nodes[0].name).toBe('Runbook');
    expect(TWG_OPERATION_NAME).toMatch(/^delta_.{4,}$/);
    expect(TWG_PAGE_SIZE).toBe(25);
    const conn = parseTeamworkGraphResponse({ data: { atlassianUserRecentlyViewed: { edges: [{ node: { __typename: 'JiraWorkItem', id: 'ari:1', summary: 'Flood incident', status: { name: 'To Do' }, webUrl: 'https://x/browse/PLAT-1' } }] } } });
    expect(conn.nodes).toHaveLength(1);
    expect(conn.nodes[0]).toMatchObject({ type: 'JiraWorkItem', name: 'Flood incident', metadata: { url: 'https://x/browse/PLAT-1', summary: 'Status: To Do' } });
  });

  it('TEST-ROVO-12: fetchWithBackoff retries 429/5xx then succeeds', async () => {
    let calls = 0;
    const res: any = await fetchWithBackoff(async () => ({ status: ++calls < 3 ? 503 : 200 }), { sleep: async () => {}, baseDelayMs: 1 });
    expect(res.status).toBe(200);
    expect(calls).toBe(3);
    const okFirst: any = await fetchWithBackoff(async () => ({ status: 200 }), { sleep: async () => {} });
    expect(okFirst.status).toBe(200);
  });

  it('TEST-ROVO-13: rovo:skill module is wired to the agent with GET-only tools', () => {
    const manifest = fs.readFileSync(path.resolve(__dirname, '../../manifest.yml'), 'utf8');
    expect(manifest).toContain('rovo:skill:');
    expect(manifest).toContain('key: delta-hydraulic-advisor');
    expect(manifest).toContain('dir: skills/delta-hydraulic-advisor');
    expect(manifest).toContain('skills:\n        - delta-hydraulic-advisor');
    const skill = fs.readFileSync(path.resolve(__dirname, '../../skills/delta-hydraulic-advisor/SKILL.md'), 'utf8');
    expect(skill).toContain('name: delta-hydraulic-advisor');
    expect(skill.length).toBeGreaterThan(0);
    expect(skill.split('\n').length).toBeLessThan(500);
    const fm = skill.split('---')[1];
    expect(fm).toContain('get-simulation-status');
    // All skill tools must be GET actions in the manifest (read-only skill).
    for (const tool of ['get-simulation-status', 'evaluate-interventions', 'get-decision-record', 'list-decision-records', 'query-teamwork-graph', 'query-facility-dependencies', 'query-related-context']) {
      expect(manifest).toContain(`- key: ${tool}`);
    }
  });

  it('TEST-ROVO-14: simulate-what-if action executes real hydraulic solver with scaled parameters', async () => {
    // Test the simulation helper directly
    const { executeWhatIfSimulation } = await import('../../src/resolvers/simulationHelper.js');
    
    // Run a simple test simulation
    const result = executeWhatIfSimulation(1.0, 0); // Normal rainfall, no blockage
    
    expect(result.success).toBe(true);
    expect(result.results).toBeDefined();
    expect(typeof result.results.rainfallScale).toBe('number');
    expect(typeof result.results.blockagePercentage).toBe('number');
    expect(typeof result.results.scaledRainfallRateMmPerHour).toBe('number');
    expect(typeof result.results.simulationDurationSeconds).toBe('number');
    expect(typeof result.results.initialStorageM3).toBe('number');
    expect(typeof result.results.currentStorageM3).toBe('number');
    expect(typeof result.results.maxWaterDepthM).toBe('number');
    expect(typeof result.results.cumulativeRainfallM3).toBe('number');
    expect(typeof result.results.cumulativeDrainageM3).toBe('number');
    expect(typeof result.results.massBalanceErrorM3).toBe('number');
    expect(typeof result.results.relativeMassBalanceError).toBe('number');
    expect(result.results.hospitalCellScreening).toEqual({
      status: 'UNAVAILABLE',
      reason: 'Catchment data does not provide hospital cell locations.'
    });
    expect(result.results).not.toHaveProperty('hospitalCorridorPassability');
    
    // Test with increased rainfall
    const result2 = executeWhatIfSimulation(1.5, 25); // 50% more rainfall, 25% blockage
    expect(result2.success).toBe(true);
    expect(result2.results.rainfallScale).toBe(1.5);
    expect(result2.results.blockagePercentage).toBe(25);

    const rovoResult = await handler({
      action: { key: 'simulate-what-if' },
      projectKey: 'DEMO',
      rainfallScale: 1.5,
      blockagePercentage: 70
    }, {}, {
      asUserClient: { async requestJira() { return { ok: true, status: 200 }; } }
    });

    expect(rovoResult.success).toBe(true);
    expect(rovoResult.parameters).toEqual({ rainfallScale: 1.5, blockagePercentage: 70 });
    expect(rovoResult.results.rainfallScale).toBe(1.5);
    expect(rovoResult.results.blockagePercentage).toBe(70);
  });

  it('TEST-ROVO-10: MCP skill documentation in mcp/SKILL.md defines Truth Gate and human approval boundaries', () => {
    const skillPath = path.resolve(__dirname, '../../mcp/SKILL.md');
    expect(fs.existsSync(skillPath)).toBe(true);

    const content = fs.readFileSync(skillPath, 'utf8');
    expect(content).toContain('name: delta-hydraulic-advisor');
    expect(content).toContain('Zero Invented Numbers');
    expect(content).toContain('Human Approval Gate');
    expect(content).toContain('baseline, intervention, and differential metrics');
  });
});
