import { describe, it, expect } from 'vitest';
import { pickIssueType, resolveIssueTypeName } from '../../src/resolvers/issueTypeResolver.js';

describe('Fresh-site issue type resolution', () => {
  it('prefers the configured type when the project has it', () => {
    expect(pickIssueType([{ name: 'Story' }, { name: 'Task' }], 'Task')).toBe('Task');
  });
  it('falls back to Incident on JSM-style projects without Task', () => {
    expect(pickIssueType([{ name: 'Incident' }, { name: 'Problem' }], 'Task')).toBe('Incident');
  });
  it('skips subtasks and defaults safely on empty/unknown projects', () => {
    expect(pickIssueType([{ name: 'Sub-task', subtask: true }, { name: 'Story' }], 'Epic')).toBe('Story');
    expect(pickIssueType([], 'Task')).toBe('Task');
    expect(pickIssueType(undefined as any, 'Incident')).toBe('Incident');
  });
  it('resolves via the project endpoint and fails soft to the preference', async () => {
    const client = { requestJira: async () => ({ issueTypes: [{ name: 'Incident' }] }) };
    await expect(resolveIssueTypeName('PLAT', { customJiraClient: client, preferred: 'Task' })).resolves.toBe('Incident');
    const failing = { requestJira: async () => { throw new Error('down'); } };
    await expect(resolveIssueTypeName('PLAT', { customJiraClient: failing, preferred: 'Task' })).resolves.toBe('Task');
  });
});
