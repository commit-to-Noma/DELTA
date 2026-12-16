import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import { verifyIncidentCommanderAuthorization } from '../../src/resolvers/authPolicy.js';
import { recordDecision, __resetInMemoryStore } from '../../src/resolvers/decisionStorage.js';
import { validateTransition } from '../../src/resolvers/workflowValidator.js';
import { queryTeamworkGraph } from '../../src/resolvers/teamworkGraph.js';
import { publishAuditToConfluence } from '../../src/resolvers/confluenceAudit.js';
import { DEFAULT_WORKFLOW_VALIDATOR_CONFIG, getSiteReadiness } from '../../src/resolvers/governanceSettings.js';
import { computeCanonicalScenarioHash } from '../../src/resolvers/simulationValidation.js';
import { seedSimulationSnapshots } from '../helpers/seedSimulationSnapshot';

function roleClient(
  roles: Record<string, number>,
  actors: Record<number, any[]>,
  groups: string[] = [],
  administerProjects = false,
  permissionCalls: string[] = []
) {
  return {
    async requestJira(url: string) {
      if (url.endsWith('/role')) return Object.fromEntries(Object.entries(roles).map(([k, id]) => [k, `https://x/rest/api/3/project/DEMO/role/${id}`]));
      const m = url.match(/\/role\/(\d+)/);
      if (m) { const id = Number(m[1]); const name = Object.keys(roles).find(k => roles[k] === id); return { name, actors: actors[id] || [] }; }
      if (url.includes('/mypermissions?')) {
        permissionCalls.push(url);
        return { permissions: { ADMINISTER_PROJECTS: { havePermission: administerProjects } } };
      }
      if (url.includes('/user/groups')) return groups.map(name => ({ name }));
      return {};
    }
  };
}
const userActor = (accountId: string) => ({ type: 'atlassian-user-role-actor', actorUser: { accountId } });

describe('Dynamic project binding, Admin fallback, TWG & Confluence', () => {
  const ADMIN_SCENARIO = computeCanonicalScenarioHash({
    stormId: '50-year',
    stormDepthMm: 104.2,
    durationHours: 6,
    cellSpacingXM: 25.2,
    cellSpacingYM: 34
  });

  beforeEach(async () => {
    __resetInMemoryStore();
    await seedSimulationSnapshots(ADMIN_SCENARIO.scenarioHash, 'hash-2', 'hash-3');
  });

  it('Admin fallback authorizes only when no Incident Commanders role exists', async () => {
    const client = roleClient({ Administrators: 2 }, { 2: [userActor('qm:alice')] });
    const res: any = await verifyIncidentCommanderAuthorization({ accountId: 'qm:alice', projectKey: 'DEMO', customJiraClient: client });
    expect(res.isAuthorized).toBe(true); expect(res.fallback).toBe(true); expect(res.role).toBe('Administrators');
  });

  it('recognizes the singular Administrator fallback role', async () => {
    const client = roleClient({ Administrator: 3 }, { 3: [userActor('qm:alice')] });
    const res: any = await verifyIncidentCommanderAuthorization({ accountId: 'qm:alice', projectKey: 'DEMO', customJiraClient: client });
    expect(res.isAuthorized).toBe(true);
    expect(res.fallback).toBe(true);
    expect(res.role).toBe('Administrator');
  });

  it('reports the Jira role and Confluence space in Site Readiness', async () => {
    const result: any = await getSiteReadiness({
      context: { accountId: 'qm:alice', extension: { project: { key: 'DEMO' } } },
      customJiraClient: roleClient({ Administrators: 2 }, { 2: [userActor('qm:alice')] }),
      customConfluenceClient: { async listSpaces() { return [{ key: 'OPS', name: 'Operations' }]; } }
    });
    expect(result.commander).toEqual({ status: 'READY', role: 'Administrators', requiredRole: null });
    expect(result.confluence).toEqual({ status: 'READY', spaceKey: 'OPS', spaceName: 'Operations' });
  });

  it('Admin and ADMINISTER_PROJECTS do NOT substitute when Incident Commanders role exists', async () => {
    const permissionCalls: string[] = [];
    const client = roleClient(
      { 'Incident Commanders': 1, Administrators: 2 },
      { 1: [userActor('qm:boss')], 2: [userActor('qm:alice')] },
      [],
      true,
      permissionCalls
    );
    const res: any = await verifyIncidentCommanderAuthorization({ accountId: 'qm:alice', projectKey: 'DEMO', customJiraClient: client });
    expect(res.isAuthorized).toBe(false);
    expect(permissionCalls).toEqual([]);
  });

  it('ADMINISTER_PROJECTS fallback records a validator-approved Administrators decision', async () => {
    const permissionCalls: string[] = [];
    const client = roleClient({ Administrators: 2 }, { 2: [] }, [], true, permissionCalls);
    const saved: any = await recordDecision({
      decisionId: 'DEC-ADMIN-PERM-1',
      scenarioHash: ADMIN_SCENARIO.scenarioHash,
      scenarioHashVersion: ADMIN_SCENARIO.scenarioHashVersion,
      canonicalScenario: ADMIN_SCENARIO.canonicalScenario,
      status: 'APPROVED',
      linkedIssueKey: 'DEMO-55',
      chosenPlan: { planId: 'plan-beta', name: 'Plan Beta' },
      engineeringRationale: 'Approved after review of the stored simulation.',
      humanApprover: { displayName: 'Project Admin' }
    }, null, {
      accountId: 'qm:alice',
      context: { extension: { project: { key: 'DEMO' } } },
      customRoleClient: client
    });

    expect(saved.data.humanApprover).toMatchObject({
      role: 'Administrators',
      authorizedVia: 'administer-projects-fallback',
      fallback: true
    });
    expect(permissionCalls).toEqual([
      '/rest/api/3/mypermissions?projectKey=DEMO&permissions=ADMINISTER_PROJECTS'
    ]);

    const allowed = await validateTransition({
      issue: { key: 'DEMO-55' },
      configuration: { ...DEFAULT_WORKFLOW_VALIDATOR_CONFIG, projectKey: 'DEMO', allowAdminFallback: true }
    });
    expect(allowed.result).toBe(true);

    const denied = await validateTransition({
      issue: { key: 'DEMO-55' },
      configuration: { ...DEFAULT_WORKFLOW_VALIDATOR_CONFIG, projectKey: 'DEMO', allowAdminFallback: false }
    });
    expect(denied.result).toBe(false);
  });

  it('fails closed when ADMINISTER_PROJECTS is false and no project role authorizes the user', async () => {
    const permissionCalls: string[] = [];
    const client = roleClient({ Administrators: 2 }, { 2: [] }, [], false, permissionCalls);
    const res: any = await verifyIncidentCommanderAuthorization({
      accountId: 'qm:alice',
      projectKey: 'DEMO',
      customJiraClient: client
    });
    expect(res.isAuthorized).toBe(false);
    expect(res.reason).toContain('not an assigned actor');
    expect(permissionCalls).toHaveLength(1);
  });

  it('Verified group membership authorizes Incident Commanders', async () => {
    const client = roleClient({ 'Incident Commanders': 1 }, { 1: [{ type: 'atlassian-group-role-actor', actorGroup: { name: 'commanders' } }] }, ['commanders']);
    const res: any = await verifyIncidentCommanderAuthorization({ accountId: 'qm:alice', projectKey: 'DEMO', customJiraClient: client });
    expect(res.isAuthorized).toBe(true); expect(res.authorizedVia).toBe('group');
  });

  it('recordDecision binds to trusted Forge project DEMO, not a hard-coded key', async () => {
    const res: any = await recordDecision({
      decisionId: 'DEC-DEMO-1',
      scenarioHash: ADMIN_SCENARIO.scenarioHash,
      scenarioHashVersion: ADMIN_SCENARIO.scenarioHashVersion,
      canonicalScenario: ADMIN_SCENARIO.canonicalScenario,
      status: 'APPROVED',
      linkedIssueKey: 'DEMO-12',
      chosenPlan: { planId: 'plan-beta', name: 'Plan Beta' }, engineeringRationale: 'Approved based on deterministic solver output.',
      humanApprover: { accountId: 'qm:commander-demo', displayName: 'Cmdr Demo' }
    }, null, { accountId: 'qm:commander-demo', context: { extension: { project: { key: 'DEMO', id: '10099' } } } });
    expect(res.success).toBe(true); expect(res.data.projectKey).toBe('DEMO'); expect(res.data.projectId).toBe('10099');
  });

  it('workflow validator blocks a decision bound to a different project', async () => {
    const storage = {
      async get(k: string) {
        if (k === 'issue-decision:DEMO-55') return 'DEC-X';
        if (k === 'decision:DEC-X') return { decisionId: 'DEC-X', status: 'APPROVED', projectKey: 'EMERG', humanApprover: { displayName: 'Cmdr', role: 'Incident Commander' } };
        return undefined;
      },
      async set() {}, async delete() {}
    };
    const res: any = await validateTransition({
      issue: { key: 'DEMO-55' },
      configuration: DEFAULT_WORKFLOW_VALIDATOR_CONFIG,
      transition: { to: 'Dispatched' }
    }, storage);
    expect(res.result).toBe(false); expect(res.errorMessage).toContain('does not match');
  });

  it('queryTeamworkGraph returns live Jira nodes alongside spatial nodes, no fabricated mock IDs', async () => {
    const searchCalls: any[] = [];
    const customJiraClient = { async requestJira(url: string, opts: any) { searchCalls.push({ url, opts }); return { issues: [{ key: 'DEMO-9', fields: { summary: 'Dispatch culvert crew', status: { name: 'To Do' }, labels: ['delta-dispatch'] } }] }; } };
    const res: any = await queryTeamworkGraph(null, { projectKey: 'DEMO', customJiraClient });
    expect(searchCalls).toHaveLength(1);
    expect(searchCalls[0].url).toBe('/rest/api/3/search/jql');
    expect(searchCalls[0].opts.method).toBe('POST');
    expect(JSON.parse(searchCalls[0].opts.body).jql).toContain('project = "DEMO"');
    expect(res.success).toBe(true);
    expect(res.nodes.some((n: any) => n.id === 'ISSUE-DEMO-9' && n.type === 'DISPATCH_WORK_ORDER')).toBe(true);
    expect(JSON.stringify(res)).not.toContain('EMERG-101'); expect(JSON.stringify(res)).not.toContain('4903');
    expect(res.nodes.some((n: any) => n.id === 'FACILITY-BWH')).toBe(true);
  });

  it('Confluence audit export is explicit and fails closed outside Forge', async () => {
    await recordDecision({
      decisionId: 'DEC-CONF-1', scenarioHash: 'hash-2', status: 'APPROVED', linkedIssueKey: 'DEMO-20',
      chosenPlan: { planId: 'plan-beta', name: 'Plan Beta' }, engineeringRationale: 'Approved based on deterministic solver output.', humanApprover: { accountId: 'qm:commander-demo', displayName: 'Cmdr Demo' }
    }, null, { accountId: 'qm:commander-demo' });
    const ok: any = await publishAuditToConfluence({ decisionId: 'DEC-CONF-1', spaceKey: 'OPS' }, { customConfluenceClient: { async createPage(body: any) { (globalThis as any).__auditBody = body.body.storage.value; return { id: '123', _links: { webui: '/wiki/pages/123' } }; } } });
    expect(ok.success).toBe(true); expect(ok.pageId).toBe('123');
    const html = (globalThis as any).__auditBody as string;
    expect(html).toContain('<table'); expect(html).toContain('Scenario hash: hash-2'); expect(html).toContain('/browse/DEMO-20');
    await expect(publishAuditToConfluence({ decisionId: 'DEC-CONF-1', spaceKey: 'OPS' }, {})).rejects.toThrow(/No Confluence space available|requires a Forge runtime/);
  });

  it('Confluence export requires explicit space key and never silently picks first space', async () => {
    await recordDecision({
      decisionId: 'DEC-CONF-2', scenarioHash: 'hash-3', status: 'APPROVED', linkedIssueKey: 'DEMO-21',
      chosenPlan: { planId: 'plan-beta', name: 'Plan Beta' }, engineeringRationale: 'Approved based on deterministic solver output.', humanApprover: { accountId: 'qm:commander-demo', displayName: 'Cmdr Demo' }
    }, null, { accountId: 'qm:commander-demo' });
    const captured: any[] = [];
    const client = {
      async requestConfluence(url: string, opts: any = {}) {
        if (url.includes('/spaces')) return { results: [{ key: 'FRESH', name: 'Fresh Demo Space' }] };
        captured.push(opts.body);
        return { id: '999', _links: { base: 'https://example.atlassian.net', webui: '/wiki/spaces/FRESH/pages/999' } };
      }
    };
    await expect(publishAuditToConfluence({ decisionId: 'DEC-CONF-2' }, { customConfluenceClient: client })).rejects.toThrow(/No Confluence space key configured/);
    await expect(publishAuditToConfluence({ decisionId: 'DEC-CONF-2', spaceKey: 'DELTA' }, { customConfluenceClient: client })).rejects.toThrow(/was not found/);
    const explicitKey: any = await publishAuditToConfluence({ decisionId: 'DEC-CONF-2', spaceKey: 'FRESH' }, { customConfluenceClient: client });
    expect(explicitKey.success).toBe(true); expect(explicitKey.spaceKey).toBe('FRESH'); expect(explicitKey.spaceDiscovered).toBe(false); expect(explicitKey.pageUrl).toBe('https://example.atlassian.net/wiki/spaces/FRESH/pages/999');
    expect(captured[0].space.key).toBe('FRESH');
  });

  it('builds an absolute Confluence URL from the Forge site context when API links omit a base', async () => {
    await recordDecision({
      decisionId: 'DEC-CONF-CONTEXT',
      scenarioHash: 'hash-3',
      status: 'APPROVED',
      linkedIssueKey: 'DEMO-22',
      chosenPlan: { planId: 'plan-beta', name: 'Plan Beta' },
      engineeringRationale: 'Approved based on the stored simulation.',
      humanApprover: { accountId: 'qm:commander-demo', displayName: 'Cmdr Demo' }
    }, null, { accountId: 'qm:commander-demo' });
    const result: any = await publishAuditToConfluence(
      { decisionId: 'DEC-CONF-CONTEXT', spaceKey: 'OPS' },
      {
        context: { siteUrl: 'https://one-atlas-xttm.atlassian.net' },
        customConfluenceClient: {
          async listSpaces() { return [{ key: 'OPS', name: 'Operations' }]; },
          async createPage() { return { id: '1000', _links: { webui: '/spaces/OPS/pages/1000' } }; }
        }
      }
    );
    expect(result.pageUrl).toBe('https://one-atlas-xttm.atlassian.net/wiki/spaces/OPS/pages/1000');
  });

  it('manifest declares required scopes and excludes superseded broad configuration scopes', () => {
    const manifest = fs.readFileSync(path.resolve(__dirname, '../../manifest.yml'), 'utf8');
    expect(manifest).toContain('read:jira-user');
    expect(manifest).toContain('read:space:confluence');
    expect(manifest).toContain('write:page:confluence');
    expect(manifest).not.toContain('manage:jira-configuration');
    expect(manifest).not.toContain('write:confluence-content');
    expect(manifest).not.toContain('read:comment:confluence');
    expect(manifest).not.toContain('write:comment:confluence');
  });
});
