#!/usr/bin/env node
import { readFileSync } from 'node:fs';

const manifest = readFileSync(new URL('../manifest.yml', import.meta.url), 'utf8');
const mcp = JSON.parse(readFileSync(new URL('../mcp/tools.json', import.meta.url), 'utf8'));
const mcpSkill = readFileSync(new URL('../mcp/SKILL.md', import.meta.url), 'utf8');
const advisorSkill = readFileSync(new URL('../skills/delta-hydraulic-advisor/SKILL.md', import.meta.url), 'utf8');

function requireMatch(match, label) {
  if (!match) throw new Error(`Could not read ${label} from manifest.yml`);
  return match[1];
}

function parseActions(section) {
  return section.split(/(?=^    - key: )/m).filter((block) => /^    - key: /m.test(block)).map((block) => {
    const key = block.match(/^    - key: ([\w-]+)/m)?.[1];
    const inputs = [];
    let inInputs = false;
    let current = null;
    for (const line of block.split('\n')) {
      if (/^      inputs:\s*$/.test(line)) {
        inInputs = true;
        continue;
      }
      if (!inInputs) continue;
      const property = line.match(/^        ([\w-]+):\s*$/);
      if (property) {
        current = { name: property[1], type: null, required: false };
        inputs.push(current);
        continue;
      }
      if (!current) continue;
      const type = line.match(/^          type: (\w+)/);
      if (type) current.type = type[1];
      if (/^          required: true\s*$/.test(line)) current.required = true;
    }
    return { key, inputs };
  });
}

function parseList(section, label) {
  if (!section) throw new Error(`Could not read ${label} from manifest.yml`);
  const entries = section
    .split('\n')
    .map((line) => line.match(/^\s*-\s+([\w-]+)\s*$/)?.[1])
    .filter(Boolean);
  if (!entries.length) throw new Error(`No entries found for ${label}`);
  return entries;
}

function assertEqual(actual, expected, label) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(`${label} mismatch.\nExpected: ${JSON.stringify(expected)}\nActual:   ${JSON.stringify(actual)}`);
  }
}

const actionSection = requireMatch(manifest.match(/^  action:\n([\s\S]*?)^  function:/m), 'action modules');
const actions = parseActions(actionSection);
const names = actions.map((action) => action.key);
if (names.length !== 8) throw new Error(`Expected eight Rovo actions; found ${names.length}`);

const mcpSection = requireMatch(manifest.match(/^  rovo:mcp:\n([\s\S]*?)^  trigger:/m), 'rovo:mcp tools');
const mcpManifestNames = parseList(mcpSection.match(/tools:\n([\s\S]*)/)?.[1], 'rovo:mcp tools');
const skillSection = requireMatch(manifest.match(/^  rovo:skill:\n([\s\S]*?)^  rovo:agent:/m), 'rovo:skill dependencies.tools');
const skillToolNames = parseList(skillSection.match(/tools:\n([\s\S]*)/)?.[1], 'rovo:skill dependencies.tools');
const agentSection = requireMatch(manifest.match(/^  rovo:agent:\n([\s\S]*?)^  action:/m), 'rovo:agent actions');
const agentNames = parseList(agentSection.match(/actions:\n([\s\S]*)/)?.[1], 'rovo:agent actions');
const mcpNames = mcp.tools.map((tool) => tool.name);

assertEqual(mcpManifestNames, names, 'rovo:mcp action names');
assertEqual(skillToolNames, names, 'rovo:skill dependencies.tools');
assertEqual(agentNames, names, 'rovo:agent action names');
assertEqual(mcpNames, names, 'mcp/tools.json tool names');

for (const action of actions) {
  const tool = mcp.tools.find((candidate) => candidate.name === action.key);
  const inputNames = action.inputs.map((input) => input.name);
  assertEqual(Object.keys(tool.parameters.properties || {}), inputNames, `${action.key} input names`);
  for (const input of action.inputs) {
    const schema = tool.parameters.properties[input.name];
    if (schema.type !== input.type) throw new Error(`${action.key}.${input.name} type differs from manifest.yml`);
  }
  assertEqual(
    [...(tool.parameters.required || [])].sort(),
    action.inputs.filter((input) => input.required).map((input) => input.name).sort(),
    `${action.key} required inputs`
  );
  const inputSummary = action.inputs
    .map(({ name, required, type }) => `\`${name}${required ? ':' : '?:'} ${type}\``)
    .join(', ');
  const expectedRow = `| \`${action.key}\` | ${inputSummary || '`no inputs`'} |`;
  for (const [label, content] of [['mcp/SKILL.md', mcpSkill], ['skills/delta-hydraulic-advisor/SKILL.md', advisorSkill]]) {
    if (!content.includes(expectedRow)) throw new Error(`${label} input schema is out of sync for ${action.key}`);
  }
}

console.log(`Rovo/MCP parity verified for ${names.length} actions and their input schemas.`);
const steps = [
  '1. On the development site, open DELTA Engine and run Phase 1 → Phase 3 so Forge KVS stores a run.',
  '2. Connect an external agent to the Atlassian MCP/Rovo endpoint for that site and confirm DELTA tools are listed.',
  '3. Supply the authorized projectKey and call get-simulation-status; expect COMPLETED_RUN or honestly NO_RUN.',
  '4. Call evaluate-interventions and explain rankings using only the returned differentials.',
  '5. Call query-related-context and query-teamwork-graph; report LIVE_* and *_UNAVAILABLE statuses honestly.',
  '6. Record the tool list, calls, and grounded answer for the demo evidence.',
];
console.log('\nDELTA rovo:mcp external verification\n' + steps.join('\n'));

