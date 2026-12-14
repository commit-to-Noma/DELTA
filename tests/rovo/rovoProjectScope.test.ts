import { describe, expect, it } from 'vitest';
import { handler } from '../../src/resolvers/index.js';

function createStorage() {
  const calls: string[] = [];
  return {
    calls,
    async get(key: string) {
      calls.push(key);
      return undefined;
    },
    async set() {},
    async delete() {}
  };
}

describe('Rovo project-scoped read authorization', () => {
  it('authorizes a supplied project as the caller before reading KVS', async () => {
    const storage = createStorage();
    const jiraCalls: string[] = [];
    const result = await handler(
      { action: { key: 'get-simulation-status' }, payload: { projectKey: 'demo' } },
      {},
      {
        asUserClient: {
          async requestJira(url: { value_?: string }) {
            jiraCalls.push(url.value_ || String(url));
            return { ok: true, status: 200 };
          }
        },
        storageOverride: storage
      }
    );

    expect(jiraCalls).toHaveLength(1);
    expect(jiraCalls[0]).toContain('/rest/api/3/project/DEMO');
    // With our security model, when a project key is specified and context is trusted,
    // we ONLY access the project-scoped key to prevent cross-project data leaks
    expect(storage.calls).toEqual(['simulation:latest-run:DEMO']);
    expect(result.status).toBe('NO_RUN');
  });

  it('fails closed on Jira denial without reading KVS', async () => {
    const storage = createStorage();
    const result = await handler(
      { action: { key: 'evaluate-interventions' }, payload: { projectKey: 'DEMO' } },
      {},
      {
        asUserClient: { async requestJira() { return { ok: false, status: 403 }; } },
        storageOverride: storage
      }
    );

    expect(result.error.code).toBe('PROJECT_SCOPE_DENIED');
    expect(storage.calls).toEqual([]);
  });

  it('rejects a project/issue mismatch before Jira authorization or KVS access', async () => {
    const storage = createStorage();
    let jiraCalls = 0;
    const result = await handler(
      {
        action: { key: 'get-simulation-status' },
        payload: { projectKey: 'DEMO', issueKey: 'OTHER-17' }
      },
      { extension: { project: { key: 'DEMO' } } },
      {
        asUserClient: { async requestJira() { jiraCalls += 1; return { ok: true }; } },
        storageOverride: storage
      }
    );

    expect(result.error.code).toBe('PROJECT_SCOPE_DENIED');
    expect(jiraCalls).toBe(0);
    expect(storage.calls).toEqual([]);
  });

  it('fails with PROJECT_KEY_REQUIRED when no project key or Jira UI context exists', async () => {
    const storage = createStorage();
    const jiraCalls: string[] = [];
    const result = await handler(
      { action: { key: 'get-simulation-status' } },
      {},
      {
        asUserClient: {
          async requestJira(url: { value_?: string }) {
            jiraCalls.push(url.value_ || String(url));
            return { ok: true, status: 200 };
          }
        },
        storageOverride: storage
      }
    );

    expect(result.error.code).toBe('PROJECT_KEY_REQUIRED');
    expect(result.error.message).toContain('for example, PLAT');
    expect(jiraCalls).toEqual([]);
    expect(storage.calls).toEqual([]);
  });

  it('requires the same user-authorized project scope for all seven read actions', async () => {
    const actions = [
      ['get-simulation-status', {}],
      ['evaluate-interventions', {}],
      ['get-decision-record', { decisionId: 'DEC-MISSING' }],
      ['list-decision-records', {}],
      ['query-teamwork-graph', {}],
      ['query-facility-dependencies', { facilityId: 'FACILITY-BWH' }],
      ['query-related-context', {}]
    ];

    for (const [actionKey, inputs] of actions) {
      const storage = createStorage();
      const jiraCalls: string[] = [];
      const result = await handler(
        { action: { key: actionKey }, payload: { ...inputs, projectKey: 'DEMO' } },
        {},
        {
          asUserClient: {
            async requestJira(url: { value_?: string } | string) {
              const normalizedUrl = typeof url === 'string' ? url : url.value_ || String(url);
              jiraCalls.push(normalizedUrl);
              return { ok: true, status: 200 };
            }
          },
          storageOverride: storage
        }
      );

      expect(jiraCalls[0]).toContain('/rest/api/3/project/DEMO');
      expect(result.error?.code).not.toBe('PROJECT_SCOPE_DENIED');
      expect(result.error?.code).not.toBe('PROJECT_KEY_REQUIRED');
    }
  });
});
