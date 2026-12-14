import { describe, it, expect } from 'vitest';
// @ts-ignore JS resolvers
import {
  buildCustomCatchmentDataset,
  validateCustomAction,
  applyCustomActions,
  parseCustomCatchmentJson,
  parseCustomCatchmentPreset,
  executeCustomSandboxAsync
} from '../../src/simulation/customSandbox';
// @ts-ignore
import { isFloodIncidentText, buildProactiveComment, handleIssueCreatedTrigger } from '../../src/resolvers/proactiveTrigger.js';
// @ts-ignore
import { validateGovernanceSettings, getGovernanceSettings, saveGovernanceSettings, createSampleFloodIncident } from '../../src/resolvers/governanceSettings.js';
// @ts-ignore
import { fetchRelatedContext, fetchTeamworkGraphContext } from '../../src/resolvers/teamworkGraph.js';
// @ts-ignore
import { __resetInMemoryStore } from '../../src/resolvers/decisionStorage.js';
// @ts-ignore
import { saveSimulationRun } from '../../src/resolvers/index.js';
import { createHydraulicConfigFromCatchmentTestHelper } from '../helpers/customConfigHelper';
// @ts-ignore
import { executeCustomSandboxAsync } from '../../src/simulation/customSandbox';
import { loadBostonCatchment } from '../../src/data/catchmentLoader';
import sampleCatchmentPreset from '../../src/data/sampleCatchmentPreset.json';

describe('Upgrade 1: custom sandbox validation', () => {
  it('rejects out-of-grid and clamps strength', () => {
    expect(() => validateCustomAction({ type: 'PUMP', row: 99, col: 0, strength: 2 })).toThrow();
    expect(validateCustomAction({ type: 'PUMP', row: 1, col: 2, strength: 99 }).strength).toBe(4);
    expect(validateCustomAction({ type: 'BARRIER', row: 1, col: 2, strength: 0.5 }).type).toBe('BARRIER');
  });
  it('pump adds a sink and barrier raises elevation', () => {
    const base = createHydraulicConfigFromCatchmentTestHelper();
    const out = applyCustomActions(base as any, [validateCustomAction({ type: 'PUMP', row: 2, col: 3, strength: 2 }), validateCustomAction({ type: 'BARRIER', row: 2, col: 3, strength: 0.5 })]);
    expect(out.drainageInlets?.some(i => i.inletId?.startsWith('SANDBOX-PUMP'))).toBe(true);
    expect(out.elevation[2 * 64 + 3]).toBeGreaterThan(base.elevation[2 * 64 + 3]);
  });
  it('runs the real solver for a short custom pump scenario', async () => {
    const profile: any = { id: 'sandbox-test-1h', durationSeconds: 3600, durationHours: 1, totalRainfallMm: 50, hyetographHours: [{ hourIndex: 0, rateMmPerHour: 50 }] };
    const r = await executeCustomSandboxAsync(loadBostonCatchment(), profile, [], [{ id: 'custom-pump-30-30', row: 30, col: 30, type: 'PUMP', strength: 2 }], 1);
    expect(r.custom.waterDepth.length).toBe(4096);
    expect(Number.isFinite(r.delta.avoidedVolumeM3)).toBe(true);
    expect(r.summary).toContain('custom sandbox');
  }, 120000);

  it('validates and solves the non-Boston sample grid without plotting it on Boston', async () => {
    const preset = parseCustomCatchmentPreset(sampleCatchmentPreset);
    const profile: any = { id: 'custom-grid-smoke', durationSeconds: 60, durationHours: 1 / 60, totalRainfallMm: 1, rainfallIntensityMmPerHour: 60 };
    const result = await executeCustomSandboxAsync(preset, profile, [], [], 1);
    expect(result.custom.waterDepth).toHaveLength(8 * 8);
    expect(result.custom.waterDepth.some((depth: number) => depth > 0)).toBe(true);
    expect(result.custom.waterDepth.every((depth: number) => Number.isFinite(depth))).toBe(true);
  });

  it('accepts a GeoJSON FeatureCollection carrying a grid matrix in feature properties', () => {
    const preset = parseCustomCatchmentPreset({
      type: 'FeatureCollection',
      features: [{
        type: 'Feature',
        properties: { name: 'GeoJSON grid', crs: 'EPSG:4326', nx: 2, ny: 1, dx: 5, dy: 8, elevations: [[3, 2]] },
        geometry: null
      }]
    });
    expect(preset.elevationMatrix).toEqual([[3, 2]]);
    expect(preset.dx * preset.dy).toBe(40);
  });

  it('imports valid custom catchment JSON, including grid-bound assets, into an active dataset shape', () => {
    const preset = parseCustomCatchmentJson(JSON.stringify({
      name: 'Riverside Test Grid',
      crs: 'EPSG:32610',
      nx: 2,
      ny: 2,
      dx: 10,
      dy: 20,
      elevationMatrix: [[4, 3], [2, 1]],
      assets: {
        facilities: [{ id: 'HOSP-1', name: 'Riverside Hospital', gridCell: [0, 0], accessArteries: ['Main Road'] }],
        roads: [{ id: 'ROAD-1', name: 'Main Road', gridCells: [[0, 0], [1, 1]] }],
        drainageInlets: [{ id: 'DRAIN-1', name: 'North Drain', gridCell: [0, 1], capacityM3PerSec: 0.4 }]
      }
    }));
    const dataset = buildCustomCatchmentDataset(preset);

    expect(dataset.catchmentName).toBe('Riverside Test Grid');
    expect(dataset.elevationMatrix).toEqual([[4, 3], [2, 1]]);
    expect(dataset.criticalFacilities[0]?.name).toBe('Riverside Hospital');
    expect(dataset.criticalRoads[0]?.gridCells).toEqual([[0, 0], [1, 1]]);
    expect(dataset.modelledDrainageInlets[0]?.gridIndex).toBe(1);
  });

  it('shows a clear validation error for malformed JSON or assets outside the grid', () => {
    expect(() => parseCustomCatchmentJson('{')).toThrow(/not valid JSON/);
    expect(() => parseCustomCatchmentJson(JSON.stringify({
      crs: 'EPSG:32610',
      nx: 1,
      ny: 1,
      dx: 10,
      dy: 10,
      elevationMatrix: [[1]],
      assets: { facilities: [{ id: 'HOSP-1', name: 'Out of bounds', gridCell: [1, 0] }] }
    }))).toThrow(/gridCell must be a \[row, col\] cell inside the grid/);
  });

  it.each([
    ['dimensions over the limit', { crs: 'EPSG:4326', nx: 257, ny: 1, dx: 1, dy: 1, elevationMatrix: [[0]] }],
    ['missing CRS and cell size', { nx: 1, ny: 1, elevationMatrix: [[0]] }],
    ['non-finite elevation', { crs: 'EPSG:4326', nx: 1, ny: 1, dx: 1, dy: 1, elevationMatrix: [[Number.POSITIVE_INFINITY]] }]
  ])('rejects invalid custom preset: %s', (_description, input) => {
    expect(() => parseCustomCatchmentPreset(input)).toThrow(/Invalid catchment preset/);
  });
});

describe('Upgrade 2: proactive trigger', () => {
  it('detects flood terms only', () => { expect(isFloodIncidentText('Culvert blocked, flooding')).toBe(true); expect(isFloodIncidentText('Printer broken')).toBe(false); });
  it('comment is honest when NO_RUN', () => { const adf = buildProactiveComment({ status: 'NO_RUN' }); expect(JSON.stringify(adf)).toContain('No stored DELTA simulation run'); });
  it('posts once and dedupes, ignores non-flood', async () => {
    __resetInMemoryStore();
    let calls = 0; const client = { requestJira: async () => { calls++; return {}; } };
    const ev = { issue: { key: 'PLAT-42', fields: { summary: 'Flood at culvert' } } };
    expect((await handleIssueCreatedTrigger(ev, { customJiraClient: client, simulationStatus: { status: 'NO_RUN' } })).status).toBe('COMMENTED');
    expect((await handleIssueCreatedTrigger(ev, { customJiraClient: client, simulationStatus: { status: 'NO_RUN' } })).status).toBe('ALREADY_COMMENTED');
    expect(calls).toBe(1);
    expect((await handleIssueCreatedTrigger({ issue: { key: 'PLAT-43', fields: { summary: 'New laptop' } } }, { customJiraClient: client })).status).toBe('IGNORED_NOT_FLOOD');
  });
  it('reads project-scoped simulation snapshot for PLAT-* issues instead of legacy global key', async () => {
    __resetInMemoryStore();
    await saveSimulationRun({
      stormId: '50-year',
      sector: 'Boston Longwood Medical Area (EPSG:26986)',
      elapsedSimulationSeconds: 150,
      totalWaterVolumeM3: 16000,
      totalDrainedM3: 4000,
      currentStorageM3: 12000,
      maxWaterDepthM: 0.42,
      impassableRoadsCount: 2,
      atRiskFacilities: []
    }, null, { accountId: 'acc-plat', extension: { project: { key: 'PLAT' } } }, 'PLAT');

    let postedBody: any = null;
    const client = {
      requestJira: async (_url: string, opts: any) => {
        postedBody = JSON.parse(opts.body);
        return {};
      }
    };
    const res = await handleIssueCreatedTrigger(
      { issue: { key: 'PLAT-44', fields: { summary: 'Flood at culvert' } } },
      { customJiraClient: client }
    );
    expect(res.status).toBe('COMMENTED');
    expect(JSON.stringify(postedBody)).toContain('12,000 m³');
    expect(JSON.stringify(postedBody)).toContain('0.42 m');
  });
});

describe('Upgrade 4: governance settings + seed', () => {
  it('validates and persists settings', async () => {
    __resetInMemoryStore();
    const s = validateGovernanceSettings({ commanderRole: ' Incident Commanders ', confluenceSpaceKey: 'ops space', proactiveTriggerEnabled: false });
    expect(s.confluenceSpaceKey).toBe('OPSSPACE'); expect(s.proactiveTriggerEnabled).toBe(false);
    await saveGovernanceSettings(s); expect((await getGovernanceSettings()).data.confluenceSpaceKey).toBe('OPSSPACE');
  });
  it('seed searches before creating and reuses existing', async () => {
    __resetInMemoryStore();
    let created = 0;
    const client = { requestJira: async (url: string) => { if (url.includes('/search/')) return { issues: created ? [{ key: 'PLAT-9' }] : [] }; if (url.includes('/project/')) return { issueTypes: [{ name: 'Task' }] }; created++; return { key: 'PLAT-9' }; } };
    const ctx = { extension: { project: { key: 'PLAT' } } };
    expect((await createSampleFloodIncident({}, { customJiraClient: client, context: ctx })).status).toBe('CREATED');
    expect((await createSampleFloodIncident({}, { customJiraClient: client, context: ctx })).status).toBe('EXISTING');
    expect(created).toBe(1);
  });
});

describe('Upgrade 3: related context is honest offline', () => {
  it('returns UNAVAILABLE, not fabricated nodes, without clients/runtime', async () => {
    const twg = await fetchTeamworkGraphContext({}); expect(twg.liveStatus).toBe('TWG_UNAVAILABLE'); expect(twg.nodes).toEqual([]);
    const rel = await fetchRelatedContext('PLAT', {}); expect(rel.liveStatus).toContain('UNAVAILABLE'); expect(Array.isArray(rel.nodes)).toBe(true);
  });
  it('surfaces injected Confluence runbooks', async () => {
    const rel = await fetchRelatedContext('PLAT', { customConfluenceClient: { search: async () => [{ id: '1', title: 'Flood runbook', url: 'https://example/wiki/1' }] } });
    expect(rel.nodes.some((n: any) => n.type === 'RUNBOOK')).toBe(true);
  });
});
