import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const manifestPath = fileURLToPath(new URL('../../manifest.yml', import.meta.url));
const resolverDirectory = fileURLToPath(new URL('../../src/resolvers/', import.meta.url));

describe('Rovo read-only boundary', () => {
  it('exposes only GET actions and no plan-approval action', () => {
    const manifest = readFileSync(manifestPath, 'utf8');
    const actionSection = manifest.split('\n  action:\n')[1]?.split('\n  function:\n')[0];

    expect(actionSection).toBeDefined();
    expect(manifest).not.toContain('approve-plan-for-issue');
    expect(actionSection).not.toContain('actionVerb: UPDATE');

    const actionVerbs = [...(actionSection ?? '').matchAll(/actionVerb:\s*(\w+)/g)].map((match) => match[1]);
    expect(actionVerbs.length).toBeGreaterThan(0);
    expect(actionVerbs.every((verb) => verb === 'GET')).toBe(true);

    const resolverSources = readdirSync(resolverDirectory)
      .filter((file) => file.endsWith('.js'))
      .map((file) => readFileSync(new URL(`../../src/resolvers/${file}`, import.meta.url), 'utf8'));
    expect(resolverSources.join('\n')).not.toMatch(/approve-plan-for-issue|approvePlanForIssue|approvePlanGammaForIssue/);
  });
});
