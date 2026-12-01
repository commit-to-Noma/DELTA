import { describe, expect, it } from 'vitest';
import { handler } from '../src/resolvers/index.js';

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
    expect(storage.calls).toEqual(['simulation:latest-run']);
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

  it('derives and authorizes project scope from Jira context when projectKey is omitted', async () => {
    const storage = createStorage();
    const jiraCalls: string[] = [];
    const result = await handler(
      { action: { key: 'get-simulation-status' } },
      { extension: { project: { key: 'DEMO' } } },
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

    expect(jiraCalls[0]).toContain('/rest/api/3/project/DEMO');
    expect(storage.calls).toEqual(['simulation:latest-run']);
    expect(result.status).toBe('NO_RUN');
  });
});
