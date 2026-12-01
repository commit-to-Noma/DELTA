export interface WorkflowValidatorConfig {
  commanderRole: string;
  allowAdminFallback: boolean;
  strictnessPolicy: 'standard' | 'strict';
  projectKey: string;
}

export const GOVERNANCE_SETTINGS_KEY: string;
export const DEFAULT_GOVERNANCE_SETTINGS: {
  commanderRole: string;
  dispatchIssueType: string;
  confluenceSpaceKey: string;
  proactiveTriggerEnabled: boolean;
};
export const DEFAULT_WORKFLOW_VALIDATOR_CONFIG: WorkflowValidatorConfig;
export function validateGovernanceSettings(input?: Record<string, unknown>): typeof DEFAULT_GOVERNANCE_SETTINGS;
export function parseWorkflowValidatorConfig(value: unknown): WorkflowValidatorConfig | null;
export function validateWorkflowValidatorConfig(input?: Partial<WorkflowValidatorConfig>): WorkflowValidatorConfig;
export function getGovernanceSettings(storageOverride?: unknown): Promise<{
  success: true;
  data: typeof DEFAULT_GOVERNANCE_SETTINGS & Record<string, unknown>;
}>;
export function saveGovernanceSettings(
  input?: Record<string, unknown>,
  storageOverride?: unknown
): Promise<{ success: true; data: typeof DEFAULT_GOVERNANCE_SETTINGS }>;
export function getSiteReadiness(options?: Record<string, unknown>): Promise<{
  success: true;
  projectKey: string | null;
  commander: { status: string; role: string | null; requiredRole: string | null };
  confluence: { status: string; spaceKey: string | null; spaceName: string | null };
}>;
export function createSampleFloodIncident(
  payload?: Record<string, unknown>,
  options?: Record<string, unknown>
): Promise<Record<string, unknown>>;
