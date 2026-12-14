import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const resolverDirectory = fileURLToPath(new URL('../../src/resolvers/', import.meta.url));
const operationalTicketsPath = fileURLToPath(new URL(
  '../../src/components/shell/views/OperationalTicketsView.tsx',
  import.meta.url
));

describe('project scope configuration', () => {
  it('does not pin resolver authorization or issue linking to EMERG', () => {
    const resolverSources = readdirSync(resolverDirectory)
      .filter((file) => file.endsWith('.js'))
      .map((file) => readFileSync(join(resolverDirectory, file), 'utf8'));
    const operationalTicketsSource = readFileSync(operationalTicketsPath, 'utf8');

    for (const source of [...resolverSources, operationalTicketsSource]) {
      expect(source).not.toContain('EMERG');
      expect(source).not.toContain('OPERATIONAL_PROJECT_KEY');
    }
  });
});
