export interface WorkflowValidatorConfig {
  commanderRole: string;
  allowAdminFallback: boolean;
  strictnessPolicy: 'standard' | 'strict';
}

export function parseWorkflowValidatorConfig(value: unknown): WorkflowValidatorConfig | null;
export function validateWorkflowValidatorConfig(input?: Partial<WorkflowValidatorConfig>): WorkflowValidatorConfig;
