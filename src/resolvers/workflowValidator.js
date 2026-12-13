/**
 * DELTA Jira Workflow Validator
 * 
 * Implements a proactive workflow gate that protects configured Jira transitions
 * unless a human-approved Decision Record exists in Forge KVS.
 * 
 * As noted by Atlassian Forge leadership (Adam Moore, GPM Forge), proactive workflow
 * validators enforce rigorous operational guardrails in enterprise contexts.
 */

import { getDecisionForIssue } from './decisionStorage.js';
import { normalizeProjectKey, projectKeyFromIssueKey, resolveTrustedProject } from './projectContext.js';
import { parseWorkflowValidatorConfig } from './governanceSettings.js';
import { verifyCanonicalScenarioHash } from './simulationValidation.js';

export const GATE_ERROR_MESSAGES = {
  CONFIGURATION_REQUIRED: 'DELTA Gate Blocked: This workflow validator has not been configured. A Jira administrator must configure an approver role and strictness policy.',
  NO_DECISION_RECORD: (issueKey) => 
    `DELTA Gate Blocked: Jira issue ${issueKey} cannot transition without an approved mitigation plan. An Incident Commander must evaluate hydraulic simulation scenarios and commit an approved Decision Record in the DELTA Engine before field dispatch.`,
  INVALID_STATUS: (issueKey, status) =>
    `DELTA Gate Blocked: Linked Decision Record for ${issueKey} has status '${status}'. Only 'APPROVED' decisions permit field dispatch.`,
  MISSING_APPROVER: (issueKey) =>
    `DELTA Gate Blocked: Decision Record for ${issueKey} lacks an authorized human Incident Commander signature. Autonomous AI dispatch is strictly prohibited.`,
  UNAUTHORIZED_APPROVER_ROLE: (issueKey, role) =>
    `DELTA Gate Blocked: Decision Record for ${issueKey} was approved by role '${role || 'unknown'}', which is not permitted by this workflow validator configuration.`,
  PROJECT_MISMATCH: (issueKey, decisionProject, trustedProject) =>
    `DELTA Gate Blocked: Decision Record for ${issueKey} is bound to project '${decisionProject || trustedProject}', which does not match the trusted Forge project '${trustedProject || decisionProject}' for this issue.`,
  PROJECT_BINDING_MISSING: (issueKey) =>
    `DELTA Gate Blocked: Decision Record for ${issueKey} is not bound to a Jira project.`,
  PROJECT_SCOPE_UNRESOLVED: (issueKey, targetProject) =>
    `DELTA Gate Blocked: Could not resolve the Jira project for ${issueKey}; this validator is scoped to project '${targetProject}'.`,
  SCENARIO_HASH_MISMATCH: (issueKey) =>
    `DELTA Gate Blocked: Decision Record for ${issueKey} failed SHA-256 scenario integrity verification (integrity mismatch).`
};

/**
 * Validates whether an issue transition is permitted by checking Forge KVS.
 * 
 * @param {object} event - Forge workflow validator payload containing issue and transition
 * @param {object} [storageOverride] - Optional mock storage client for testing
 * @returns {Promise<{ result: boolean, errorMessage?: string }>}
 */
export async function validateTransition(event, storageOverride = null, context = null) {
  const issueKey = event?.issue?.key || 
                   event?.issueKey || 
                   event?.context?.issue?.key || 
                   context?.extension?.issue?.key ||
                   context?.issue?.key;

  if (!issueKey) {
    return {
      result: false,
      errorMessage: 'DELTA Gate Blocked: Transition event missing valid Jira issue key.'
    };
  }

  const configuration = parseWorkflowValidatorConfig(event?.configuration);
  if (!configuration) {
    return { result: false, errorMessage: GATE_ERROR_MESSAGES.CONFIGURATION_REQUIRED };
  }

  const issueProject = projectKeyFromIssueKey(issueKey);
  if (configuration.projectKey) {
    if (!issueProject) {
      return {
        result: false,
        errorMessage: GATE_ERROR_MESSAGES.PROJECT_SCOPE_UNRESOLVED(issueKey, configuration.projectKey)
      };
    }
    if (issueProject !== configuration.projectKey) return { result: true };
  }

  // Check Forge KVS for a Decision Record linked to this Jira issue
  const decisionResult = await getDecisionForIssue(issueKey, storageOverride);

  if (!decisionResult.success || !decisionResult.data) {
    return {
      result: false,
      errorMessage: GATE_ERROR_MESSAGES.NO_DECISION_RECORD(issueKey)
    };
  }

  const decision = decisionResult.data;

  const trusted = resolveTrustedProject(context, event);
  if (trusted.projectKey && issueProject && trusted.projectKey !== issueProject) {
    return { result: false, errorMessage: GATE_ERROR_MESSAGES.PROJECT_MISMATCH(issueKey, issueProject, trusted.projectKey) };
  }
  const decisionProject = normalizeProjectKey(decision.projectKey) || projectKeyFromIssueKey(decision.linkedIssueKey);
  if (!decisionProject) {
    return { result: false, errorMessage: GATE_ERROR_MESSAGES.PROJECT_BINDING_MISSING(issueKey) };
  }
  if (issueProject && decisionProject !== issueProject) {
    return { result: false, errorMessage: GATE_ERROR_MESSAGES.PROJECT_MISMATCH(issueKey, decisionProject, issueProject) };
  }
  if (decision.linkedIssueKey && decision.linkedIssueKey !== issueKey) {
    return { result: false, errorMessage: GATE_ERROR_MESSAGES.PROJECT_MISMATCH(issueKey, projectKeyFromIssueKey(decision.linkedIssueKey), issueProject) };
  }

  // Enforce SHA-256 canonical scenario integrity when canonicalScenario is present
  if (!verifyCanonicalScenarioHash(decision)) {
    return {
      result: false,
      errorMessage: GATE_ERROR_MESSAGES.SCENARIO_HASH_MISMATCH(issueKey)
    };
  }

  // Verify decision record approval status
  const allowedStatuses = configuration.strictnessPolicy === 'strict' ? ['APPROVED'] : ['APPROVED', 'DISPATCHED'];
  if (!allowedStatuses.includes(decision.status)) {
    return {
      result: false,
      errorMessage: GATE_ERROR_MESSAGES.INVALID_STATUS(issueKey, decision.status)
    };
  }

  // Verify mandatory human approver
  if (!decision.humanApprover?.displayName || !decision.humanApprover?.role) {
    return {
      result: false,
      errorMessage: GATE_ERROR_MESSAGES.MISSING_APPROVER(issueKey)
    };
  }

  const approverRole = decision.humanApprover.role.trim().toLowerCase();
  const configuredRole = configuration.commanderRole.trim().toLowerCase();
  const matchesConfiguredRole = approverRole === configuredRole ||
    (configuredRole === 'incident commanders' && approverRole === 'incident commander');
  const verifiedAdminPermissionFallback = configuration.allowAdminFallback &&
    decision.humanApprover.authorizedVia === 'administer-projects-fallback' &&
    decision.humanApprover.fallback === true;
  const verifiedAdministratorRoleFallback = configuration.allowAdminFallback &&
    /^administrators?$/i.test(approverRole) &&
    decision.humanApprover.fallback === true &&
    ['administrators-fallback', 'administer-projects-fallback'].includes(decision.humanApprover.authorizedVia);
  const matchesAdminFallback = verifiedAdminPermissionFallback || verifiedAdministratorRoleFallback;
  if (!matchesConfiguredRole && !matchesAdminFallback) {
    return {
      result: false,
      errorMessage: GATE_ERROR_MESSAGES.UNAUTHORIZED_APPROVER_ROLE(issueKey, decision.humanApprover.role)
    };
  }

  if (configuration.strictnessPolicy === 'strict' &&
      (!decision.humanApprover.accountId || !decision.humanApprover.approvalTimestamp)) {
    return {
      result: false,
      errorMessage: GATE_ERROR_MESSAGES.MISSING_APPROVER(issueKey)
    };
  }

  // All hydraulic and governance checks passed: allow transition
  return {
    result: true
  };
}

/**
 * Forge entrypoint for jira:workflowValidator module.
 */
export async function handler(event, context) {
  try {
    return await validateTransition(event, null, context);
  } catch (error) {
    return {
      result: false,
      errorMessage: `DELTA Gate Runtime Exception: ${error?.message || 'Unknown error'}`
    };
  }
}
