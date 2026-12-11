/**
 * DELTA Field Dispatcher for Jira Service Management (JSM) & Jira Core
 * 
 * Automatically formats and dispatches actionable incident response tickets via
 * Jira REST API v3 (/rest/api/3/issue) using Forge asApp() with write:jira-work scope.
 * 
 * Enforces:
 * 1. Authoritative dataset-derived coordinates (EPSG:26986 & WGS84 with domain validation)
 * 2. Pre-dispatch JQL Search-Before-Create reconciliation against durable operation ID
 * 3. State machine preventing duplicate creation under degraded/uncertain Jira states
 * 4. Server-side Incident Commander re-authorization before dispatch
 * 5. Safe recovery and state synchronization when KVS or Jira fail
 * 
 * NOTE: Forge KVS read-then-write does not provide atomic locking. Mutual exclusion
 * is bounded by application design and explicit human commander approval gates.
 */

import api, { route } from '@forge/api';
import { getDecision, getStorageClient } from './decisionStorage.js';
import { resolveDispatchLocation } from './coordinates.js';
import {
  verifyIncidentCommanderAuthorization,
  AUTHORIZATION_POLICY_NAME
} from './authPolicy.js';
import { resolveProjectForRecord, assertProjectBinding } from './projectContext.js';
import { resolveIssueTypeName, resolveSubtaskIssueTypeName } from './issueTypeResolver.js';
import {
  getAssignableUsersWithWorkload,
  getCrewRoster,
  getPlanEquipmentChecklist,
  getProjectComponents,
  recommendCrewForPlan,
  resolveNativeJiraRoutingForPlan
} from './crewRoster.js';

function buildIssueBrowseUrl(created) {
  if (!created?.key) return null;
  if (created.self && created.self.includes('/rest/api/3/issue/')) return created.self.replace(/\/rest\/api\/3\/issue\/[^/]+.*$/, `/browse/${created.key}`);
  return created.self || null;
}

async function persistDispatchDecisionLink(client, decision, issueKey, dispatchedAt, linkedByAccountId) {
  const pointerKey = `issue-decision:${issueKey}`;
  const existingDecisionId = await client.get(pointerKey);
  if (existingDecisionId && existingDecisionId !== decision.decisionId) {
    const err = new Error(`Jira issue '${issueKey}' is already linked to decision '${existingDecisionId}'.`);
    err.code = 'ISSUE_ALREADY_LINKED';
    throw err;
  }

  const updatedDecision = {
    ...decision,
    dispatchedIssueKey: issueKey,
    linkedIssueKey: issueKey,
    linkedAt: decision.linkedAt || dispatchedAt,
    linkedByAccountId: decision.linkedByAccountId || linkedByAccountId,
    dispatchedAt
  };
  await client.set(`decision:${decision.decisionId}`, updatedDecision);
  await client.set(pointerKey, decision.decisionId);
  return updatedDecision;
}

// Live dispatch is human-triggered only: createDispatchTicket is invoked from an
// authenticated Incident Commander action and succeeds only when Jira returns a real issue.

/**
 * Builds an Atlassian Document Format (ADF) document for Jira issue description.
 * Embeds exact authoritative coordinates, verified corridor, and equipment specs.
 */
export function buildDispatchAdfDescription(dispatchOrder, decisionRecord, resolvedLocation, operationId, crewRecommendation = null) {
  const { equipment, priority, timeToCriticalInundation, deploymentWindow } = dispatchOrder;
  const approver = decisionRecord?.humanApprover;
  const plan = decisionRecord?.chosenPlan;
  const issuedAt = dispatchOrder.dispatchedAt || new Date().toISOString();
  const timingSummary = deploymentWindow || timeToCriticalInundation || 'Immediate deployment upon Incident Commander approval';
  const assignedCrew = Array.isArray(crewRecommendation?.recommendedCrew) ? crewRecommendation.recommendedCrew : [];
  const shortageWarnings = Array.isArray(crewRecommendation?.shortageWarnings) ? crewRecommendation.shortageWarnings : [];

  const locationBulletList = [
    {
      type: 'listItem',
      content: [{
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Site Name: ', marks: [{ type: 'strong' }] },
          { type: 'text', text: resolvedLocation.name }
        ]
      }]
    }
  ];

  if (resolvedLocation.provenanceNotice) {
    locationBulletList.push({
      type: 'listItem',
      content: [{
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Staging Provenance: ', marks: [{ type: 'strong' }] },
          { type: 'text', text: resolvedLocation.provenanceNotice }
        ]
      }]
    });
  }

  locationBulletList.push(
    {
      type: 'listItem',
      content: [{
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Geodetic (WGS84): ', marks: [{ type: 'strong' }] },
          { type: 'text', text: resolvedLocation.wgs84Formatted }
        ]
      }]
    },
    {
      type: 'listItem',
      content: [{
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Projected Grid (EPSG:26986 NAD83 Massachusetts): ', marks: [{ type: 'strong' }] },
          { type: 'text', text: resolvedLocation.epsg26986Formatted }
        ]
      }]
    },
    {
      type: 'listItem',
      content: [{
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Catchment Grid Cell: ', marks: [{ type: 'strong' }] },
          { type: 'text', text: resolvedLocation.gridCellFormatted }
        ]
      }]
    },
    {
      type: 'listItem',
      content: [{
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Designated Clear Access Corridor: ', marks: [{ type: 'strong' }] },
          { type: 'text', text: resolvedLocation.accessCorridor }
        ]
      }]
    }
  );

  return {
    type: 'doc',
    version: 1,
    content: [
      {
        type: 'heading',
        attrs: { level: 2 },
        content: [{ type: 'text', text: '🚨 CRITICAL HYDRAULIC DISPATCH ORDER' }]
      },
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Authorized by: ', marks: [{ type: 'strong' }] },
          { type: 'text', text: `${approver?.displayName || 'Incident Commander'} (${approver?.role || 'Authorized Incident Commander'})\n` },
          { type: 'text', text: 'Decision Audit ID: ', marks: [{ type: 'strong' }] },
          { type: 'text', text: `${decisionRecord?.decisionId || dispatchOrder.decisionId}\n` },
          { type: 'text', text: 'Dispatch Operation ID: ', marks: [{ type: 'strong' }] },
          { type: 'text', text: `${operationId}\n` },
          { type: 'text', text: 'Approved Mitigation Plan: ', marks: [{ type: 'strong' }] },
          { type: 'text', text: `${plan?.name || 'Hydraulic Mitigation Protocol'}` }
        ]
      },
      {
        type: 'heading',
        attrs: { level: 3 },
        content: [{ type: 'text', text: '📍 Target Coordinates & Staging Location' }]
      },
      {
        type: 'bulletList',
        content: locationBulletList
      },
      {
        type: 'heading',
        attrs: { level: 3 },
        content: [{ type: 'text', text: '🛠 Required Equipment & Response SLA' }]
      },
      {
        type: 'bulletList',
        content: (Array.isArray(equipment) && equipment.length > 0
          ? equipment
          : getPlanEquipmentChecklist(plan?.planId || dispatchOrder.planId)
        ).map((item) => ({
          type: 'listItem',
          content: [{
            type: 'paragraph',
            content: [{ type: 'text', text: item }]
          }]
        }))
      },
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Operational Priority: ', marks: [{ type: 'strong' }] },
          { type: 'text', text: `${priority || 'Highest'}\n` },
          { type: 'text', text: 'Issued At: ', marks: [{ type: 'strong' }] },
          { type: 'text', text: `${issuedAt}\n` },
          { type: 'text', text: 'Target Deployment Window: ', marks: [{ type: 'strong' }] },
          { type: 'text', text: `${timingSummary}` }
        ]
      },
      {
        type: 'heading',
        attrs: { level: 3 },
        content: [{ type: 'text', text: '👷 Auto-Assigned Specialist Crew & Tools to Bring' }]
      },
      ...(assignedCrew.length > 0
        ? [
            {
              type: 'bulletList',
              content: assignedCrew.map((member) => {
                const tools = Array.isArray(member.toolsToBring) && member.toolsToBring.length > 0
                  ? member.toolsToBring.join(', ')
                  : 'Standard field PPE';
                const displayName = member.user?.displayName || member.user?.accountId || 'Assigned Specialist';
                const accountId = member.user?.accountId || '';
                const paragraphContent = accountId
                  ? [
                      { type: 'mention', attrs: { id: accountId, text: `@${displayName}` } },
                      { type: 'text', text: ` — ${member.specialtyName || member.specialty} (${member.agency || 'Municipal EOC'})\n` },
                      { type: 'text', text: 'What to do: ', marks: [{ type: 'strong' }] },
                      { type: 'text', text: `${member.roleBrief || `Execute ${plan?.name || 'mitigation plan'} at ${resolvedLocation.name}`}\n` },
                      { type: 'text', text: 'Tools to bring: ', marks: [{ type: 'strong' }] },
                      { type: 'text', text: tools }
                    ]
                  : [
                      { type: 'text', text: `${displayName} — ${member.specialtyName || member.specialty}\n` },
                      { type: 'text', text: 'Tools to bring: ', marks: [{ type: 'strong' }] },
                      { type: 'text', text: tools }
                    ];
                return {
                  type: 'listItem',
                  content: [{ type: 'paragraph', content: paragraphContent }]
                };
              })
            }
          ]
        : [
            {
              type: 'paragraph',
              content: [{
                type: 'text',
                text: shortageWarnings.length > 0
                  ? `Jira auto-routing notice (${shortageWarnings.join('; ')}). Review Jira assignee and component swimlane.`
                  : 'Assigned via Jira project routing — review Jira assignee and component swimlane.'
              }]
            }
          ])
    ]
  };
}

/**
 * Builds a dedicated Atlassian Document Format (ADF) briefing for a single specialist's Jira Subtask:
 * What they are doing, Tools to bring, Where to deploy, and When.
 */
export function buildSpecialistSubtaskAdf({
  member,
  decisionRecord,
  resolvedLocation,
  operationId,
  parentIssueKey,
  issuedAt,
  deploymentWindow,
  priority
}) {
  const plan = decisionRecord?.chosenPlan;
  const displayName = member?.user?.displayName || member?.user?.accountId || 'Assigned Specialist';
  const accountId = member?.user?.accountId || '';
  const specialtyLabel = member?.specialtyName || member?.specialty || 'Field Specialist';
  const tools = Array.isArray(member?.toolsToBring) && member.toolsToBring.length > 0
    ? member.toolsToBring
    : ['Standard field PPE'];
  const roleBrief = member?.roleBrief || `Execute ${plan?.name || 'mitigation plan'} at ${resolvedLocation.name}`;
  const timingSummary = deploymentWindow || 'Immediate deployment upon Incident Commander approval';

  const headerParagraph = [
    ...(accountId
      ? [{ type: 'mention', attrs: { id: accountId, text: `@${displayName}` } }]
      : [{ type: 'text', text: displayName, marks: [{ type: 'strong' }] }]),
    { type: 'text', text: ` — ${specialtyLabel} (${member?.agency || 'Municipal EOC'})\n` },
    { type: 'text', text: 'Parent Dispatch Ticket: ', marks: [{ type: 'strong' }] },
    { type: 'text', text: `${parentIssueKey}\n` },
    { type: 'text', text: 'Decision Audit ID: ', marks: [{ type: 'strong' }] },
    { type: 'text', text: `${decisionRecord?.decisionId || 'N/A'}\n` },
    { type: 'text', text: 'Dispatch Operation ID: ', marks: [{ type: 'strong' }] },
    { type: 'text', text: `${operationId}` }
  ];

  const whereBullets = [
    {
      type: 'listItem',
      content: [{
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Site Name: ', marks: [{ type: 'strong' }] },
          { type: 'text', text: resolvedLocation.name }
        ]
      }]
    },
    ...(resolvedLocation.provenanceNotice
      ? [{
          type: 'listItem',
          content: [{
            type: 'paragraph',
            content: [
              { type: 'text', text: 'Staging Provenance: ', marks: [{ type: 'strong' }] },
              { type: 'text', text: resolvedLocation.provenanceNotice }
            ]
          }]
        }]
      : []),
    {
      type: 'listItem',
      content: [{
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Geodetic (WGS84): ', marks: [{ type: 'strong' }] },
          { type: 'text', text: resolvedLocation.wgs84Formatted }
        ]
      }]
    },
    {
      type: 'listItem',
      content: [{
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Projected Grid (EPSG:26986): ', marks: [{ type: 'strong' }] },
          { type: 'text', text: resolvedLocation.epsg26986Formatted }
        ]
      }]
    },
    {
      type: 'listItem',
      content: [{
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Catchment Grid Cell: ', marks: [{ type: 'strong' }] },
          { type: 'text', text: resolvedLocation.gridCellFormatted }
        ]
      }]
    },
    {
      type: 'listItem',
      content: [{
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Designated Clear Access Corridor: ', marks: [{ type: 'strong' }] },
          { type: 'text', text: resolvedLocation.accessCorridor }
        ]
      }]
    }
  ];

  return {
    type: 'doc',
    version: 1,
    content: [
      {
        type: 'heading',
        attrs: { level: 2 },
        content: [{ type: 'text', text: `👷 SPECIALIST FIELD BRIEFING — ${specialtyLabel}` }]
      },
      {
        type: 'paragraph',
        content: headerParagraph
      },
      {
        type: 'heading',
        attrs: { level: 3 },
        content: [{ type: 'text', text: "📋 What You're Doing" }]
      },
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: `${roleBrief}\n` },
          { type: 'text', text: 'Approved Plan: ', marks: [{ type: 'strong' }] },
          { type: 'text', text: plan?.name || 'Hydraulic Mitigation Protocol' }
        ]
      },
      {
        type: 'heading',
        attrs: { level: 3 },
        content: [{ type: 'text', text: '🛠 Tools to Bring' }]
      },
      {
        type: 'bulletList',
        content: tools.map((tool) => ({
          type: 'listItem',
          content: [{
            type: 'paragraph',
            content: [{ type: 'text', text: tool }]
          }]
        }))
      },
      {
        type: 'heading',
        attrs: { level: 3 },
        content: [{ type: 'text', text: '📍 Where to Deploy' }]
      },
      {
        type: 'bulletList',
        content: whereBullets
      },
      {
        type: 'heading',
        attrs: { level: 3 },
        content: [{ type: 'text', text: '⏱ When & Priority' }]
      },
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Issued At: ', marks: [{ type: 'strong' }] },
          { type: 'text', text: `${issuedAt || new Date().toISOString()}\n` },
          { type: 'text', text: 'Target Deployment Window: ', marks: [{ type: 'strong' }] },
          { type: 'text', text: `${timingSummary}\n` },
          { type: 'text', text: 'Operational Priority: ', marks: [{ type: 'strong' }] },
          { type: 'text', text: priority || 'High' }
        ]
      }
    ]
  };
}

/**
 * Creates a Jira issue for an operational field dispatch with strict coordinate validation,
 * server-side authorization re-check, and Search-Before-Create reconciliation.
 * 
 * @param {object} dispatchOrder - Order parameters (decisionId, targetLocation, priority, etc.)
 * @param {object} [options] - Optional execution context { customJiraClient, storageOverride, caller, context, customAuthPolicy }
 */
export async function createDispatchTicket(dispatchOrder, options = {}) {
  const { customJiraClient, storageOverride, caller, context, customAuthPolicy } = options;

  if (!dispatchOrder?.decisionId) {
    const err = new Error('JSM Dispatch Error: decisionId is required to issue a field dispatch ticket.');
    err.code = 'MISSING_DECISION_ID';
    throw err;
  }

  // 1. Authorisation Verification: Must hold Incident Commander authority on server
  const authenticatedCaller = caller || context?.accountId;

  if (!authenticatedCaller || typeof authenticatedCaller !== 'string' || authenticatedCaller === 'anonymous') {
    const err = new Error(
      'Dispatch authorization denied: Missing or unverified Jira user identity in server invocation context. Client-provided caller identities are strictly rejected.'
    );
    err.code = 'UNAUTHENTICATED_SESSION';
    throw err;
  }

  const binding = resolveProjectForRecord({ context: context || options.context, authContext: context || options.context, payload: dispatchOrder });
  if (binding.trusted) {
    const msg = assertProjectBinding({ trustedProjectKey: binding.projectKey, candidateProjectKey: dispatchOrder.projectKey, candidateIssueKey: dispatchOrder.linkedIssueKey });
    if (msg) { const err = new Error(msg); err.code = 'INVALID_PROJECT_SCOPE'; throw err; }
  }
  // Peek at the decision (no side effects) so its bound project can scope auth when context is absent.
  const peekClient = getStorageClient(storageOverride);
  const peekDecision = await getDecision(dispatchOrder.decisionId, peekClient);
  const projectKey = binding.projectKey || peekDecision?.data?.projectKey || peekDecision?.data?.linkedIssueKey?.split('-')[0] || dispatchOrder.projectKey;
  if (!projectKey) { const err = new Error('Project scope violation: No trusted Forge project, linked issue, or decision project binding could be established. Fail-closed.'); err.code = 'INVALID_PROJECT_SCOPE'; throw err; }
  if (dispatchOrder.projectKey && dispatchOrder.projectKey !== projectKey) { const err = new Error(`Project scope mismatch: Field dispatch is bound to project '${projectKey}' (attempted override to '${dispatchOrder.projectKey}').`); err.code = 'INVALID_PROJECT_SCOPE'; throw err; }

  const auth = await verifyIncidentCommanderAuthorization({
    accountId: authenticatedCaller,
    projectKey,
    projectId: binding.projectId,
    context,
    customAuthPolicy,
    customJiraClient: options.customRoleClient || null
  });

  if (!auth.isAuthorized) {
    const err = new Error(
      `Dispatch authorization denied for account '${authenticatedCaller}': ${auth.reason || 'User lacks Incident Commander role.'}`
    );
    err.code = 'UNAUTHORIZED_DISPATCH';
    err.details = auth;
    throw err;
  }

  // 2. Retrieve the Decision Record from KVS
  const client = getStorageClient(storageOverride);
  const decisionResult = await getDecision(dispatchOrder.decisionId, client);
  if (!decisionResult.success || !decisionResult.data) {
    const err = new Error(`JSM Dispatch Error: Decision Record '${dispatchOrder.decisionId}' was not found in KVS.`);
    err.code = 'DECISION_NOT_FOUND';
    throw err;
  }

  const decision = decisionResult.data;

  // 3. Approval Verification: Only APPROVED decisions may be dispatched
  if (decision.status !== 'APPROVED' && decision.status !== 'DISPATCHED') {
    const err = new Error(
      `Cannot dispatch decision '${decision.decisionId}': status is '${decision.status}'. Only 'APPROVED' decisions may be dispatched.`
    );
    err.code = 'UNAPPROVED_DECISION_DISPATCH';
    throw err;
  }

  const planId = decision.chosenPlan?.planId || dispatchOrder.planId || 'default-plan';
  
  // 4. Stable Operation ID & Searchable Tag
  const operationId = `delta-disp-${decision.decisionId.toLowerCase()}-${planId.toLowerCase()}`
    .replace(/[^a-z0-9-]/g, '-')
    .slice(0, 60);
  const idempotencyKey = `dispatch-record:${decision.decisionId}:${planId}`;

  // 5. Inspect KVS for existing dispatch state
  let existingKvsDispatch = await client.get(idempotencyKey);

  // 5a. Completed dispatch fast-path
  if (existingKvsDispatch && existingKvsDispatch.status === 'DISPATCHED') {
    let kvsSyncWarning;
    try {
      await persistDispatchDecisionLink(
        client,
        decision,
        existingKvsDispatch.issueKey,
        existingKvsDispatch.dispatchedAt || new Date().toISOString(),
        existingKvsDispatch.dispatchedBy || authenticatedCaller
      );
    } catch (storageErr) {
      kvsSyncWarning = `Ticket ${existingKvsDispatch.issueKey} exists, but its decision link could not be synchronized: ${storageErr.message}.`;
    }
    return {
      success: true,
      isExisting: true,
      issueKey: existingKvsDispatch.issueKey,
      issueId: existingKvsDispatch.issueId,
      self: existingKvsDispatch.self,
      issueUrl: buildIssueBrowseUrl(existingKvsDispatch),
      decisionId: decision.decisionId,
      planId,
      projectKey,
      status: 'DISPATCHED',
      operationId,
      dispatchedAt: existingKvsDispatch.dispatchedAt,
      coordinates: existingKvsDispatch.coordinates,
      ...(existingKvsDispatch.assignedCrew ? { assignedCrew: existingKvsDispatch.assignedCrew } : {}),
      ...(Array.isArray(existingKvsDispatch.specialistSubtasks) ? { specialistSubtasks: existingKvsDispatch.specialistSubtasks } : {}),
      ...(Array.isArray(existingKvsDispatch.subtaskWarnings) && existingKvsDispatch.subtaskWarnings.length
        ? { subtaskWarnings: existingKvsDispatch.subtaskWarnings }
        : {}),
      ...(kvsSyncWarning ? { kvsSyncWarning } : {}),
      message: `Dispatch already completed for decision '${decision.decisionId}' and plan '${planId}'. Returning existing ticket ${existingKvsDispatch.issueKey}.`
    };
  }

  // 6. Pre-Dispatch Jira Reconciliation (Search-Before-Create)
  let existingJiraIssues = [];
  const searchJql = `labels = "${operationId}"`;

  try {
    if (typeof customJiraClient?.searchJira === 'function') {
      existingJiraIssues = await customJiraClient.searchJira(searchJql);
    } else if (typeof customJiraClient?.requestJira === 'function') {
      const searchRes = await customJiraClient.requestJira('/rest/api/3/search/jql', {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({ jql: searchJql, maxResults: 50, fields: ['summary', 'status', 'priority', 'issuetype', 'created'] })
      });
      if (Array.isArray(searchRes?.issues)) {
        existingJiraIssues = searchRes.issues;
      }
    } else {
      const hasForgeRuntime = typeof globalThis !== 'undefined' &&
        (typeof globalThis.__forge_fetch__ === 'function' || typeof globalThis.__forge_local_fetch__ === 'function');

      if (hasForgeRuntime) {
        const searchResp = await api.asApp().requestJira(route`/rest/api/3/search/jql`, {
          method: 'POST',
          headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
          body: JSON.stringify({ jql: searchJql, maxResults: 50, fields: ['summary', 'status', 'priority', 'issuetype', 'created'] })
        });
        if (searchResp.ok) {
          const searchData = await searchResp.json();
          existingJiraIssues = searchData.issues || [];
        }
      }
    }
  } catch (searchErr) {
    // If search fails, log warning
    console.warn(`Jira search reconciliation warning: ${searchErr.message}`);
  }

  // Exclude specialist subtasks from parent dispatch reconciliation
  existingJiraIssues = (Array.isArray(existingJiraIssues) ? existingJiraIssues : []).filter((issue) => {
    if (issue?.fields?.issuetype?.subtask === true) return false;
    const labels = issue?.labels || issue?.fields?.labels || [];
    return !Array.isArray(labels) || !labels.includes('delta-specialist-task');
  });

  // 6a. Reconciliation Case A: Multiple matching issues detected
  if (existingJiraIssues.length > 1) {
    const conflictingKeys = existingJiraIssues.map((i) => i.key).join(', ');
    const err = new Error(
      `Reconciliation conflict: Found ${existingJiraIssues.length} existing Jira issues for operation '${operationId}' (${conflictingKeys}). Multiple dispatches detected. Manual resolution required.`
    );
    err.code = 'DUPLICATE_DISPATCH_CONFLICT';
    err.details = { operationId, conflictingKeys: existingJiraIssues.map((i) => i.key) };
    throw err;
  }

  // 6b. Reconciliation Case B: Exactly one matching issue found in Jira
  if (existingJiraIssues.length === 1) {
    const existingIssue = existingJiraIssues[0];
    const resolvedLocation = resolveDispatchLocation(decision.chosenPlan, dispatchOrder.targetLocation);
    const dispatchedAt = new Date().toISOString();
    const reconciledRecord = {
      status: 'DISPATCHED',
      issueKey: existingIssue.key,
      issueId: existingIssue.id,
      self: existingIssue.self,
      issueUrl: buildIssueBrowseUrl(existingIssue),
      decisionId: decision.decisionId,
      planId,
      operationId,
      dispatchedAt,
      dispatchedBy: authenticatedCaller,
      coordinates: resolvedLocation,
      reconciledFromJira: true
    };

    // Heal KVS index with discovered Jira ticket
    await client.set(idempotencyKey, reconciledRecord);
    await persistDispatchDecisionLink(client, decision, existingIssue.key, dispatchedAt, authenticatedCaller);

    return {
      success: true,
      isExisting: true,
      issueKey: existingIssue.key,
      issueId: existingIssue.id,
      self: existingIssue.self,
      issueUrl: buildIssueBrowseUrl(existingIssue),
      decisionId: decision.decisionId,
      planId,
      projectKey,
      status: 'DISPATCHED',
      operationId,
      dispatchedAt,
      coordinates: resolvedLocation,
      reconciledFromJira: true,
      message: `Reconciliation match: Adopted existing Jira issue ${existingIssue.key} for operation '${operationId}'. Duplicate creation prevented.`
    };
  }

  // 6c. Zero matching issues found in Jira: Inspect KVS state machine for in-flight lease or UNCERTAIN outcome
  if (existingKvsDispatch) {
    // If state is UNCERTAIN and JQL returned 0 issues:
    // CRITICAL: A zero-result JQL query does NOT prove ticket absence due to Jira search indexing lag.
    // An UNCERTAIN operation must NEVER automatically proceed to another POST!
    if (existingKvsDispatch.status === 'UNCERTAIN') {
      const err = new Error(
        `Dispatch operation '${operationId}' is in an UNCERTAIN state (${existingKvsDispatch.error || 'unconfirmed in-flight attempt'}). JQL search returned 0 issues, but search indexing lag prevents confirming ticket absence. Automated issue creation is strictly blocked to prevent duplicate tickets. Explicit reconciliation or administrative triage is required.`
      );
      err.code = 'DISPATCH_UNCERTAIN';
      err.details = existingKvsDispatch;
      throw err;
    }

    // Inspect in-flight lease:
    if (existingKvsDispatch.status === 'PENDING_CREATION') {
      const leaseAgeMs = Date.now() - new Date(existingKvsDispatch.initiatedAt).getTime();
      const LEASE_DURATION_MS = 60000; // 60-second in-flight lease
      if (leaseAgeMs < LEASE_DURATION_MS) {
        const err = new Error(
          `Concurrent dispatch in progress for operation '${operationId}'. Please wait for in-flight dispatch to complete.`
        );
        err.code = 'DISPATCH_IN_PROGRESS';
        throw err;
      }

      // Lease expired (> 60s): Transition to UNCERTAIN state.
      // An expired lease must NEVER automatically become available for another POST!
      const expiredRecord = {
        status: 'UNCERTAIN',
        operationId,
        decisionId: decision.decisionId,
        planId,
        error: `In-flight dispatch lease expired after ${Math.round(leaseAgeMs / 1000)}s without confirmation. Outcome ambiguous.`,
        initiatedAt: existingKvsDispatch.initiatedAt,
        expiredAt: new Date().toISOString()
      };
      await client.set(idempotencyKey, expiredRecord);
      const err = new Error(
        `Dispatch operation '${operationId}' lease expired after ${Math.round(leaseAgeMs / 1000)}s without confirmation. State transitioned to UNCERTAIN. Automated issue creation blocked to prevent duplicate tickets.`
      );
      err.code = 'DISPATCH_UNCERTAIN';
      err.details = expiredRecord;
      throw err;
    }
  }

  // 7. Strict Coordinate Resolution & Validation (Grounded in road/drainage features)
  const resolvedLocation = resolveDispatchLocation(decision.chosenPlan, dispatchOrder.targetLocation);

  // 8. Acquire In-Progress Lease
  await client.set(idempotencyKey, {
    status: 'PENDING_CREATION',
    decisionId: decision.decisionId,
    planId,
    operationId,
    initiatedAt: new Date().toISOString(),
    initiatedBy: authenticatedCaller
  });

  // 8b. Resolve native Jira routing (Components + Component Lead -> least-loaded assignable Jira user fallback)
  let crewRecommendation = dispatchOrder.crewRecommendation || null;
  if (!crewRecommendation) {
    try {
      let components = [];
      let usersWithWorkload = [];
      const hasForgeRuntime = typeof globalThis !== 'undefined' &&
        (typeof globalThis.__forge_fetch__ === 'function' || typeof globalThis.__forge_local_fetch__ === 'function');

      if (hasForgeRuntime && !customJiraClient) {
        const [compRes, workloadRes] = await Promise.all([
          getProjectComponents(projectKey, context || { accountId: authenticatedCaller }),
          getAssignableUsersWithWorkload(projectKey, context || { accountId: authenticatedCaller })
        ]);
        if (compRes?.success && Array.isArray(compRes.data)) components = compRes.data;
        if (workloadRes?.success && Array.isArray(workloadRes.data)) usersWithWorkload = workloadRes.data;
      } else if (customJiraClient) {
        if (typeof customJiraClient.requestJira === 'function') {
          const compRes = await getProjectComponents(projectKey, null, customJiraClient);
          if (compRes?.success && Array.isArray(compRes.data)) components = compRes.data;
        }
        if (typeof customJiraClient.getAssignableUsersWithWorkload === 'function') {
          const uRes = await customJiraClient.getAssignableUsersWithWorkload(projectKey);
          if (Array.isArray(uRes)) usersWithWorkload = uRes;
        }
      }

      crewRecommendation = resolveNativeJiraRoutingForPlan(planId, projectKey, {
        components,
        usersWithWorkload
      });

      if (!crewRecommendation?.recommendedCrew?.length) {
        const rosterRes = await getCrewRoster(projectKey, client);
        const roster = rosterRes?.success && Array.isArray(rosterRes.data) ? rosterRes.data : [];
        if (roster.length > 0) {
          const recRes = recommendCrewForPlan(planId, roster, usersWithWorkload);
          if (recRes?.success) {
            crewRecommendation = {
              ...crewRecommendation,
              ...recRes.data,
              matchedComponents: crewRecommendation?.matchedComponents || []
            };
          }
        }
      }
    } catch (crewErr) {
      console.warn('[DELTA] Native Jira routing skipped:', crewErr?.message || crewErr);
    }
  }

  const effectiveEquipment =
    Array.isArray(dispatchOrder.equipment) && dispatchOrder.equipment.length > 0
      ? dispatchOrder.equipment
      : crewRecommendation?.equipmentChecklist || getPlanEquipmentChecklist(planId);
  const matchedComponents = Array.isArray(crewRecommendation?.matchedComponents)
    ? crewRecommendation.matchedComponents
    : [];

  const leadSpecialist = crewRecommendation?.recommendedCrew?.[0] || null;
  const issueTypeName = await resolveIssueTypeName(projectKey, { customJiraClient: customJiraClient || null, preferred: dispatchOrder.issueType || 'Task' });
  const summary = dispatchOrder.summary ||
    `FIELD DISPATCH: ${decision.chosenPlan?.name || 'Hydraulic Mitigation'} [${decision.decisionId}]`;

  const adfDescription = buildDispatchAdfDescription(
    { ...dispatchOrder, equipment: effectiveEquipment },
    decision,
    resolvedLocation,
    operationId,
    crewRecommendation
  );

  const issuePayload = {
    fields: {
      project: { key: projectKey },
      summary: summary.slice(0, 250),
      issuetype: { name: issueTypeName },
      priority: { name: dispatchOrder.priority || 'High' },
      ...(matchedComponents.length > 0 ? { components: matchedComponents.map((c) => ({ id: c.id })) } : {}),
      ...(leadSpecialist?.user?.accountId ? { assignee: { accountId: leadSpecialist.user.accountId } } : {}),
      labels: ['delta-dispatch', operationId],
      description: adfDescription
    }
  };

  let createdIssue;

  try {
    // 9. Invoke Jira REST API v3
    if (!customJiraClient) {
      const hasForgeRuntime = typeof globalThis !== 'undefined' &&
        (typeof globalThis.__forge_fetch__ === 'function' || typeof globalThis.__forge_local_fetch__ === 'function');

      if (hasForgeRuntime) {
        const response = await api.asApp().requestJira(route`/rest/api/3/issue`, {
          method: 'POST',
          headers: {
            'Accept': 'application/json',
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(issuePayload)
        });

        if (!response.ok) {
          const status = response.status;
          const errText = await response.text();
          const err = new Error(`Jira API call failed with HTTP ${status}: ${errText}`);
          err.status = status;
          err.isClientError = status >= 400 && status < 500;
          err.isAmbiguous = status >= 500;
          throw err;
        }

        const created = await response.json();
        createdIssue = { key: created.key, id: created.id, self: created.self };
      } else {
        const err = new Error('Live dispatch requires a Forge runtime with Jira access. No Jira issue was created outside Forge.');
        err.code = 'DISPATCH_UNAVAILABLE_OUTSIDE_FORGE';
        throw err;
      }
    } else {
      // Injected mock client for unit testing
      const result = await customJiraClient.requestJira('/rest/api/3/issue', {
        method: 'POST',
        body: issuePayload
      });
      if (!result?.key) { const err = new Error('Jira did not return a created issue key. Dispatch cannot be confirmed.'); err.code = 'JIRA_API_FAILURE'; throw err; }
      createdIssue = { key: result.key, id: result.id, self: result.self };
    }
  } catch (jiraErr) {
    // Distinguish deterministic client rejections from ambiguous transport/gateway failures
    const isDeterministicClientError = jiraErr.status >= 400 && jiraErr.status < 500;
    const isAmbiguousTransportOrServer =
      !isDeterministicClientError && (
        jiraErr.isAmbiguous ||
        jiraErr.name === 'AbortError' ||
        jiraErr.name === 'TimeoutError' ||
        jiraErr.status >= 500 ||
        /timeout|timed out|ECONNRESET|ETIMEDOUT|ECONNREFUSED|ENOTFOUND|EPIPE|UND_ERR_|fetch failed|502|503|504|Gateway|Service Unavailable/i.test(
          jiraErr.message || ''
        )
      );

    if (isAmbiguousTransportOrServer) {
      // Mark state as UNCERTAIN so subsequent retries do not blindly duplicate
      await client.set(idempotencyKey, {
        status: 'UNCERTAIN',
        operationId,
        decisionId: decision.decisionId,
        planId,
        error: jiraErr.message || 'Ambiguous transport/gateway failure',
        timestamp: new Date().toISOString()
      });
      const err = new Error(
        `Jira dispatch request encountered an ambiguous network or gateway failure (${jiraErr.message}). Operation '${operationId}' marked UNCERTAIN to prevent duplicate creation.`
      );
      err.code = 'DISPATCH_UNCERTAIN';
      err.originalError = jiraErr;
      throw err;
    }

    // Deterministic API failure (e.g. HTTP 400 Bad Request, missing field): clean up in-progress lease
    try {
      await client.delete(idempotencyKey);
    } catch (_) {
      // Ignore cleanup error
    }
    if (jiraErr.code === 'DISPATCH_UNAVAILABLE_OUTSIDE_FORGE') throw jiraErr;
    const err = new Error(`JSM Dispatch Jira API Failure: ${jiraErr.message}`);
    err.code = 'JIRA_API_FAILURE';
    err.originalError = jiraErr;
    throw err;
  }

  const assignedCrew = crewRecommendation
    ? {
        leadAgency: crewRecommendation.leadAgency,
        crossAgencyRequest: crewRecommendation.crossAgencyRequest || null,
        leadAssigneeAccountId: leadSpecialist?.user?.accountId || null,
        recommendedCrew: crewRecommendation.recommendedCrew || [],
        shortageWarnings: crewRecommendation.shortageWarnings || []
      }
    : null;

  const dispatchedAt = new Date().toISOString();
  const specialistSubtasks = [];
  const subtaskWarnings = [];

  // 9b. Create a dedicated Jira Subtask for each picked on-duty specialist (non-fatal per specialist)
  if (assignedCrew && assignedCrew.recommendedCrew.length > 0) {
    const subtaskTypeName = await resolveSubtaskIssueTypeName(projectKey, { customJiraClient: customJiraClient || null });
    if (!subtaskTypeName) {
      subtaskWarnings.push(`Project '${projectKey}' has no Jira Subtask issue type enabled; skipped per-specialist subtask creation.`);
    } else {
      const deploymentWindow = dispatchOrder.deploymentWindow || dispatchOrder.timeToCriticalInundation || 'Immediate deployment upon Incident Commander approval';
      const priority = dispatchOrder.priority || 'High';

      for (const member of assignedCrew.recommendedCrew) {
        const displayName = member?.user?.displayName || member?.user?.accountId || 'Assigned Specialist';
        const specialtySlug = String(member?.specialty || 'crew').toLowerCase().replace(/[^a-z0-9_-]/g, '-');
        const subtaskPayload = {
          fields: {
            project: { key: projectKey },
            parent: { key: createdIssue.key },
            issuetype: { name: subtaskTypeName },
            summary: `[${member?.specialtyName || member?.specialty || 'Specialist'}] ${decision.chosenPlan?.name || 'Hydraulic Mitigation'} — ${resolvedLocation.name}`.slice(0, 250),
            priority: { name: priority },
            ...(matchedComponents.length > 0 ? { components: matchedComponents.map((c) => ({ id: c.id })) } : {}),
            ...(member?.user?.accountId ? { assignee: { accountId: member.user.accountId } } : {}),
            labels: ['delta-specialist-task', `parent-${operationId}`, specialtySlug],
            description: buildSpecialistSubtaskAdf({
              member,
              decisionRecord: decision,
              resolvedLocation,
              operationId,
              parentIssueKey: createdIssue.key,
              issuedAt: dispatchOrder.dispatchedAt || dispatchedAt,
              deploymentWindow,
              priority
            })
          }
        };

        try {
          let createdSubtask = null;
          if (!customJiraClient) {
            const hasForgeRuntime = typeof globalThis !== 'undefined' &&
              (typeof globalThis.__forge_fetch__ === 'function' || typeof globalThis.__forge_local_fetch__ === 'function');
            if (hasForgeRuntime) {
              const subResp = await api.asApp().requestJira(route`/rest/api/3/issue`, {
                method: 'POST',
                headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
                body: JSON.stringify(subtaskPayload)
              });
              if (!subResp.ok) {
                const subErrText = await subResp.text();
                throw new Error(`HTTP ${subResp.status}: ${subErrText}`);
              }
              createdSubtask = await subResp.json();
            }
          } else {
            createdSubtask = await customJiraClient.requestJira('/rest/api/3/issue', {
              method: 'POST',
              body: subtaskPayload
            });
          }

          if (createdSubtask?.key) {
            specialistSubtasks.push({
              issueKey: createdSubtask.key,
              issueId: createdSubtask.id,
              issueUrl: buildIssueBrowseUrl(createdSubtask),
              accountId: member?.user?.accountId || null,
              displayName,
              specialty: member?.specialty || null,
              specialtyName: member?.specialtyName || member?.specialty || 'Specialist',
              agency: member?.agency || null,
              toolsToBring: Array.isArray(member?.toolsToBring) ? member.toolsToBring : []
            });
          } else {
            subtaskWarnings.push(`Could not create Jira subtask for ${displayName}: Jira did not return a subtask key.`);
          }
        } catch (subErr) {
          subtaskWarnings.push(`Could not create Jira subtask for ${displayName}: ${subErr?.message || subErr}`);
        }
      }
    }
  }

  // 10. Persist Completed Dispatch Record into KVS
  const completedRecord = {
    status: 'DISPATCHED',
    issueKey: createdIssue.key,
    issueId: createdIssue.id,
    self: createdIssue.self,
    decisionId: decision.decisionId,
    planId,
    operationId,
    dispatchedAt,
    dispatchedBy: authenticatedCaller,
    coordinates: resolvedLocation,
    ...(assignedCrew ? { assignedCrew } : {}),
    ...(specialistSubtasks.length > 0 ? { specialistSubtasks } : {}),
    ...(subtaskWarnings.length > 0 ? { subtaskWarnings } : {})
  };

  try {
    await client.set(idempotencyKey, completedRecord);
    await persistDispatchDecisionLink(client, decision, createdIssue.key, dispatchedAt, authenticatedCaller);
  } catch (storageErr) {
    // CRITICAL: Jira ticket was successfully created!
    // Never fail with an unhandled error that triggers blind re-dispatch.
    // The operationId label in Jira guarantees that any retry will reconcile and adopt this issue.
    return {
      success: true,
      issueKey: createdIssue.key,
      issueId: createdIssue.id,
      self: createdIssue.self,
      issueUrl: buildIssueBrowseUrl(createdIssue),
      decisionId: decision.decisionId,
      planId,
      operationId,
      dispatchedAt,
      coordinates: resolvedLocation,
      ...(assignedCrew ? { assignedCrew } : {}),
      ...(specialistSubtasks.length > 0 ? { specialistSubtasks } : {}),
      ...(subtaskWarnings.length > 0 ? { subtaskWarnings } : {}),
      kvsSyncWarning: `Ticket ${createdIssue.key} created in Jira, but KVS record update failed: ${storageErr.message}. Ticket is preserved and searchable via operationId ${operationId}.`
    };
  }

  return {
    success: true,
    issueKey: createdIssue.key,
    issueId: createdIssue.id,
    self: createdIssue.self,
    issueUrl: buildIssueBrowseUrl(createdIssue),
    decisionId: decision.decisionId,
    planId,
    operationId,
    dispatchedAt,
    coordinates: resolvedLocation,
    ...(assignedCrew ? { assignedCrew } : {}),
    ...(specialistSubtasks.length > 0 ? { specialistSubtasks } : {}),
    ...(subtaskWarnings.length > 0 ? { subtaskWarnings } : {})
  };
}
