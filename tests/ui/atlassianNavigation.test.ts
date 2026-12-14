import { describe, expect, it } from 'vitest';
import { absoluteJiraIssueUrl } from '../../src/services/atlassianNavigation';

describe('absolute Jira issue navigation', () => {
  it('builds a full Jira URL from the Forge site URL', () => {
    expect(absoluteJiraIssueUrl('https://one-atlas-xttm.atlassian.net/wiki', 'PLAT-33522'))
      .toBe('https://one-atlas-xttm.atlassian.net/browse/PLAT-33522');
  });

  it('uses an absolute Jira API URL as fallback and rejects relative or CDN origins', () => {
    expect(absoluteJiraIssueUrl(undefined, 'PLAT-33522', 'https://one-atlas-xttm.atlassian.net/browse/PLAT-33522'))
      .toBe('https://one-atlas-xttm.atlassian.net/browse/PLAT-33522');
    expect(absoluteJiraIssueUrl(undefined, 'PLAT-33522', '/browse/PLAT-33522')).toBeNull();
    expect(absoluteJiraIssueUrl('https://forge.cdn.prod.atlassian-dev.net', 'PLAT-33522')).toBeNull();
    expect(absoluteJiraIssueUrl('https://one-atlas-xttm.atlassian.net', 'not-an-issue')).toBeNull();
  });
});
