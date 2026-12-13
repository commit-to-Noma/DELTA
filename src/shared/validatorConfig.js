export const DEFAULT_WORKFLOW_VALIDATOR_CONFIG = { commanderRole: 'Incident Commanders', allowAdminFallback: true, strictnessPolicy: 'standard', projectKey: '' };

const clean = (v, max, fallback) => {
  const s = typeof v === 'string' ? v.trim().slice(0, max) : '';
  return s || fallback;
};

export function validateWorkflowValidatorConfig(input = {}) {
  if (input.projectKey !== undefined && typeof input.projectKey !== 'string') {
    throw new Error('Project key must be a string.');
  }
  const projectKey = typeof input.projectKey === 'string' ? input.projectKey.trim().toUpperCase() : '';
  if (projectKey && !/^[A-Z][A-Z0-9_]{0,19}$/.test(projectKey)) {
    throw new Error('Project key must be a valid Jira project key.');
  }
  return {
    commanderRole: clean(input.commanderRole, 80, DEFAULT_WORKFLOW_VALIDATOR_CONFIG.commanderRole),
    allowAdminFallback: input.allowAdminFallback === undefined
      ? DEFAULT_WORKFLOW_VALIDATOR_CONFIG.allowAdminFallback
      : input.allowAdminFallback === true,
    strictnessPolicy: input.strictnessPolicy === 'strict' ? 'strict' : 'standard',
    projectKey
  };
}

export function parseWorkflowValidatorConfig(value) {
  let input = value;
  if (typeof input === 'string') {
    try {
      input = JSON.parse(input);
    } catch {
      return null;
    }
  }
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  if (
    typeof input.commanderRole !== 'string' || !input.commanderRole.trim() ||
    typeof input.allowAdminFallback !== 'boolean' ||
    !['standard', 'strict'].includes(input.strictnessPolicy) ||
    (input.projectKey !== undefined && typeof input.projectKey !== 'string') ||
    (typeof input.projectKey === 'string' && input.projectKey.trim() !== '' &&
      !/^[A-Z][A-Z0-9_]{0,19}$/i.test(input.projectKey.trim()))
  ) return null;
  return validateWorkflowValidatorConfig(input);
}
