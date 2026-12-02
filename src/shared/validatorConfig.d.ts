export const DEFAULT_WORKFLOW_VALIDATOR_CONFIG: {
  commanderRole: string;
  allowAdminFallback: boolean;
  strictnessPolicy: 'standard' | 'strict';
  projectKey: string;
};

export function validateWorkflowValidatorConfig(input?: any): {
  commanderRole: string;
  allowAdminFallback: boolean;
  strictnessPolicy: 'standard' | 'strict';
  projectKey: string;
};

export function parseWorkflowValidatorConfig(value: any): {
  commanderRole: string;
  allowAdminFallback: boolean;
  strictnessPolicy: 'standard' | 'strict';
  projectKey: string;
} | null;