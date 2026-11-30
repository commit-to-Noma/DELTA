import { describe, it, expect } from 'vitest';
// @ts-ignore JS resolver module
import { approvePlanGammaForIssue } from '../src/resolvers/approvePlan.js';
// @ts-ignore JS resolver module
import { getDecisionForIssue } from '../src/resolvers/decisionStorage.js';

describe('approvePlanGammaForIssue (Rovo UPDATE action)', () => {
  it('records, links, and publishes audit with new metrics table', async () => {
    let html = '';
    const res: any = await approvePlanGammaForIssue(
      { issueKey: 'TEST-900' },
      {
        context: { accountId: 'qm:commander-test' },
        customConfluenceClient: {
          async listSpaces() { return [{ key: 'EO', id: '99' }]; },
          async createPage(body: any) { html = body.body.storage.value; return { id: '555', _links: { webui: '/wiki/pages/555' } }; }
        }
      }
    );
    expect(res.success).toBe(true);
    expect(res.decisionId).toBeTruthy();
    expect(res.auditPageUrl).toContain('555');
    expect(html).toContain('<table');
    expect(html).toContain('/browse/TEST-900');
    expect(html).toContain('Scenario hash: sha256:');
    const linked: any = await getDecisionForIssue('TEST-900');
    expect(linked.success).toBe(true);
    expect(linked.data.decisionId).toBe(res.decisionId);
  });

  it('requires an issue key', async () => {
    const res: any = await approvePlanGammaForIssue({}, { context: { accountId: 'qm:x' } });
    expect(res.success).toBe(false);
    expect(res.error.code).toBe('MISSING_ISSUE_KEY');
  });
});
