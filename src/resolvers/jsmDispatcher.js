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

function adfCell(contentNodes, isHeader = false) {
  return {
    type: isHeader ? 'tableHeader' : 'tableCell',
    content: [{ type: 'paragraph', content: contentNodes }]
  };
}

function adfTable(rows) {
  return {
    type: 'table',
    attrs: { isNumberColumnEnabled: false, layout: 'default' },
    content: rows.map((cells) => ({ type: 'tableRow', content: cells }))
  };
}

function formatWorkloadBadge(count) {
  if (typeof count !== 'number' || !Number.isFinite(count)) return 'Availability live';
  return count === 0 ? 'Available (0 open)' : `${count} open`;
}

function buildCrewMentionNodes(member) {
  const displayName = member?.user?.displayName || member?.user?.accountId || 'Task Force Leader';
  const accountId = member?.user?.accountId || '';
  const leadWorkload = formatWorkloadBadge(member?.openTicketCount ?? member?.activeTasks);
  const leadRoleLabel = member?.selectedVia === 'COMPONENT_LEAD' ? 'Component Lead' : 'Lead';
  const nodes = [
    ...(accountId
      ? [{ type: 'mention', attrs: { id: accountId, text: `@${displayName}` } }]
      : [{ type: 'text', text: displayName }]),
    { type: 'text', text: ` (${leadRoleLabel} · ${leadWorkload})` }
  ];
  const crewmates = Array.isArray(member?.crewMembers) ? member.crewMembers : [];
  for (const mate of crewmates) {
    const mateName = mate?.displayName || mate?.accountId || 'Crew Member';
    const mateWorkload = formatWorkloadBadge(mate?.openTicketCount ?? mate?.activeTasks);
    nodes.push({ type: 'text', text: '\n' });
    if (mate?.accountId) {
      nodes.push({ type: 'mention', attrs: { id: mate.accountId, text: `@${mateName}` } });
    } else {
      nodes.push({ type: 'text', text: mateName });
    }
    nodes.push({ type: 'text', text: ` (${mate?.role || 'Crew Member'} · ${mateWorkload})` });
  }
  return nodes;
}

function buildSubtaskChecklistItems(member, resolvedLocation) {
  const specialty = String(member?.specialty || '').toUpperCase();
  const site = resolvedLocation?.name || 'target site';
  if (specialty === 'MOBILE_PUMP') {
    return [
      `Verify ingress corridor to ${site} is clear & safe for trailer-mounted pump`,
      `Stage FEMA NIMS Type 1-2 diesel pump & lay-flat discharge hose at ${resolvedLocation?.gridCellFormatted || 'target coordinates'}`,
      'Start dewatering operation, confirm zero downstream diversion, & report to Incident Commander'
    ];
  }
  if (specialty === 'FLOOD_BARRIER') {
    return [
      `Verify hospital ingress perimeter & utility clearance at ${site}`,
      `Deploy modular flood barriers & sandbag seal kit at ${resolvedLocation?.gridCellFormatted || 'target alignment'}`,
      'Confirm barrier integrity & ambulance lane clearance; report to Incident Commander'
    ];
  }
  if (specialty === 'HYDRO_JETTING') {
    return [
      `Verify confined-space gas monitoring & traffic safety perimeter at ${site}`,
      `Clear culvert blockage with Vacuum Truck & hydro-jetting unit at ${resolvedLocation?.gridCellFormatted || 'culvert intake'}`,
      'Confirm restored culvert inflow & report clearance to Incident Commander'
    ];
  }
  return [
    `Verify ingress corridor clear at ${site} & establish Traffic-Control & Public Works barricades`,
    'Deploy hose ramps, cable crossovers, & hospital ambulance corridor signage',
    'Confirm emergency vehicle passability & report status to Incident Commander'
  ];
}

function buildSubtaskTaskListAdf(member, resolvedLocation, seed = 'subtask') {
  const items = buildSubtaskChecklistItems(member, resolvedLocation);
  return {
    type: 'taskList',
    attrs: { localId: `delta-checklist-${seed}` },
    content: items.map((text, idx) => ({
      type: 'taskItem',
      attrs: { localId: `delta-task-${seed}-${idx + 1}`, state: 'TODO' },
      content: [{ type: 'text', text }]
    }))
  };
}

function defaultShiftEstimateForPlan(planId) {
  const id = String(planId || '').toLowerCase();
  if (id.includes('alpha') || id.includes('barrier') || id.includes('sandbag')) return '4h';
  if (id.includes('gamma') || id.includes('jetting') || id.includes('culvert')) return '5h';
  return '6h';
}

async function resolveOptionalScreenFields(projectKey, issueTypeName, planId, dispatchOrder, { customJiraClient, hasForgeRuntime }) {
  const today = dispatchOrder?.duedate || new Date().toISOString().slice(0, 10);
  const startDate = dispatchOrder?.startDate || today;
  const originalEstimate = dispatchOrder?.originalEstimate || defaultShiftEstimateForPlan(planId);
  let startDateFieldKey = dispatchOrder?.startDateFieldKey || null;
  let supportsTimeTracking = true;

  try {
    let metaData = null;
    if (customJiraClient?.requestJira) {
      metaData = await customJiraClient.requestJira(
        `/rest/api/3/issue/createmeta?projectKeys=${encodeURIComponent(projectKey)}&issuetypeNames=${encodeURIComponent(issueTypeName)}&expand=projects.issuetypes.fields`,
        { method: 'GET' }
      );
    } else if (hasForgeRuntime) {
      const resp = await api.asApp().requestJira(
        route`/rest/api/3/issue/createmeta?projectKeys=${projectKey}&issuetypeNames=${issueTypeName}&expand=projects.issuetypes.fields`
      );
      if (resp.ok) metaData = await resp.json();
    }
    const fields = metaData?.projects?.[0]?.issuetypes?.[0]?.fields;
    if (fields && typeof fields === 'object') {
      const startEntry = Object.entries(fields).find(([key, f]) =>
        key === 'customfield_10015' || /^start\s*date$/i.test(String(f?.name || ''))
      );
      if (startEntry) startDateFieldKey = startEntry[0];
      supportsTimeTracking = Boolean(fields.timetracking);
    }
  } catch (metaErr) {
    console.warn('[DELTA] Create-meta lookup skipped; using graceful screen defaults:', metaErr?.message || metaErr);
  }

  return {
    today,
    startDate,
    startDateFieldKey,
    originalEstimate,
    supportsTimeTracking
  };
}

function collectCrewAccountIds(recommendedCrew = []) {
  const ids = new Set();
  for (const member of recommendedCrew) {
    if (member?.user?.accountId) ids.add(member.user.accountId);
    if (Array.isArray(member?.crewMembers)) {
      for (const mate of member.crewMembers) {
        if (mate?.accountId) ids.add(mate.accountId);
      }
    }
  }
  return Array.from(ids);
}

async function addWatchersSafely(issueKey, accountIds, { customJiraClient, hasForgeRuntime }) {
  let added = 0;
  for (const accountId of accountIds) {
    if (!accountId) continue;
    try {
      if (customJiraClient?.requestJira) {
        await customJiraClient.requestJira(`/rest/api/3/issue/${issueKey}/watchers`, {
          method: 'POST',
          body: JSON.stringify(accountId)
        });
        added += 1;
      } else if (hasForgeRuntime) {
        const resp = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}/watchers`, {
          method: 'POST',
          headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
          body: JSON.stringify(accountId)
        });
        if (resp.ok) added += 1;
      }
    } catch (watchErr) {
      console.warn(`[DELTA] Watcher add skipped for ${issueKey}/${accountId}:`, watchErr?.message || watchErr);
    }
  }
  return added;
}

async function linkRelatedOpenIssuesSafely(projectKey, createdIssueKey, excludeKeys, { customJiraClient, hasForgeRuntime, decisionId, operationId }) {
  const linkedKeys = [];
  const jql = `project = "${projectKey}" AND statusCategory != Done AND (summary ~ "flood" OR summary ~ "drainage" OR summary ~ "culvert" OR labels = "delta-flood") ORDER BY updated DESC`;
  try {
    let issues = [];
    if (customJiraClient?.searchJira) {
      issues = await customJiraClient.searchJira(jql);
    } else if (customJiraClient?.requestJira) {
      const res = await customJiraClient.requestJira('/rest/api/3/search/jql', {
        method: 'POST',
        body: JSON.stringify({ jql, maxResults: 10, fields: ['summary', 'status', 'labels', 'issuetype'] })
      });
      issues = Array.isArray(res?.issues) ? res.issues : [];
    } else if (hasForgeRuntime) {
      const resp = await api.asApp().requestJira(route`/rest/api/3/search/jql`, {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({ jql, maxResults: 10, fields: ['summary', 'status', 'labels', 'issuetype'] })
      });
      if (resp.ok) {
        const parsed = await resp.json();
        issues = Array.isArray(parsed?.issues) ? parsed.issues : [];
      }
    }

    const excluded = new Set([createdIssueKey, ...excludeKeys]);
    const targets = issues
      .filter((issue) => {
        const key = issue?.key;
        if (!key || excluded.has(key)) return false;
        const fields = issue?.fields || {};
        if (fields.issuetype?.subtask) return false;
        const summary = String(fields.summary || '');
        const labels = Array.isArray(fields.labels) ? fields.labels : [];
        const sharesDecisionLabel = Boolean(
          (decisionId && labels.includes(decisionId)) ||
          (operationId && labels.includes(operationId))
        );
        if (sharesDecisionLabel) return true;
        if (labels.includes('delta-dispatch') || /^FIELD DISPATCH:/i.test(summary)) {
          return false;
        }
        return true;
      })
      .map((i) => i?.key)
      .slice(0, 3);

    for (const targetKey of targets) {
      try {
        const linkBody = {
          type: { name: 'Relates' },
          inwardIssue: { key: createdIssueKey },
          outwardIssue: { key: targetKey }
        };
        if (customJiraClient?.requestJira) {
          await customJiraClient.requestJira('/rest/api/3/issueLink', { method: 'POST', body: linkBody });
          linkedKeys.push(targetKey);
        } else if (hasForgeRuntime) {
          const linkResp = await api.asApp().requestJira(route`/rest/api/3/issueLink`, {
            method: 'POST',
            headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
            body: JSON.stringify(linkBody)
          });
          if (linkResp.ok) linkedKeys.push(targetKey);
        }
      } catch (linkErr) {
        console.warn(`[DELTA] IssueLink skipped for ${createdIssueKey} -> ${targetKey}:`, linkErr?.message || linkErr);
      }
    }
  } catch (searchErr) {
    console.warn('[DELTA] Related open issue search skipped:', searchErr?.message || searchErr);
  }
  return linkedKeys;
}

async function postIssueWithOptionalFieldFallback(issuePayload, optionalKeys, { customJiraClient, hasForgeRuntime }) {
  const sendPost = async (payload) => {
    if (!customJiraClient) {
      if (!hasForgeRuntime) {
        const err = new Error('Live dispatch requires a Forge runtime with Jira access. No Jira issue was created outside Forge.');
        err.code = 'DISPATCH_UNAVAILABLE_OUTSIDE_FORGE';
        throw err;
      }
      const response = await api.asApp().requestJira(route`/rest/api/3/issue`, {
        method: 'POST',
        headers: {
          'Accept': 'application/json',
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload)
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
      return { key: created.key, id: created.id, self: created.self };
    }
    const result = await customJiraClient.requestJira('/rest/api/3/issue', {
      method: 'POST',
      body: payload
    });
    if (!result?.key) {
      const err = new Error('Jira did not return a created issue key. Dispatch cannot be confirmed.');
      err.code = 'JIRA_API_FAILURE';
      throw err;
    }
    return { key: result.key, id: result.id, self: result.self };
  };

  try {
    return await sendPost(issuePayload);
  } catch (err) {
    const isFieldReject = err?.status === 400 || /cannot be set|not on the appropriate screen|timetracking|customfield_/i.test(err?.message || '');
    if (!isFieldReject || !optionalKeys.length) throw err;
    const strippedFields = { ...issuePayload.fields };
    let strippedAny = false;
    for (const key of optionalKeys) {
      if (key in strippedFields) {
        delete strippedFields[key];
        strippedAny = true;
      }
    }
    if (!strippedAny) throw err;
    return await sendPost({ ...issuePayload, fields: strippedFields });
  }
}

/**
 * Builds an Atlassian Document Format (ADF) document for Jira issue description
 * using native ADF panels and structured tables.
 */
export function buildDispatchAdfDescription(dispatchOrder, decisionRecord, resolvedLocation, operationId, crewRecommendation = null) {
  const { equipment, priority, timeToCriticalInundation, deploymentWindow, duedate } = dispatchOrder;
  const approver = decisionRecord?.humanApprover;
  const plan = decisionRecord?.chosenPlan;
  const issuedAt = dispatchOrder.dispatchedAt || new Date().toISOString();
  const dueDateStr = duedate || issuedAt.slice(0, 10);
  const timingSummary = deploymentWindow || timeToCriticalInundation || 'Immediate deployment upon Incident Commander approval';
  const assignedCrew = Array.isArray(crewRecommendation?.recommendedCrew) ? crewRecommendation.recommendedCrew : [];
  const effectiveEquipment = Array.isArray(equipment) && equipment.length > 0
    ? equipment
    : getPlanEquipmentChecklist(plan?.planId || dispatchOrder.planId);

  const siteRows = [
    [adfCell([{ type: 'text', text: 'Field', marks: [{ type: 'strong' }] }], true), adfCell([{ type: 'text', text: 'Value', marks: [{ type: 'strong' }] }], true)],
    [adfCell([{ type: 'text', text: 'Target Site' }]), adfCell([{ type: 'text', text: resolvedLocation.name }])],
    ...(resolvedLocation.provenanceNotice
      ? [[adfCell([{ type: 'text', text: 'Staging Provenance:' }]), adfCell([{ type: 'text', text: resolvedLocation.provenanceNotice }])]]
      : []),
    [adfCell([{ type: 'text', text: 'Geodetic (WGS84)' }]), adfCell([{ type: 'text', text: resolvedLocation.wgs84Formatted }])],
    [adfCell([{ type: 'text', text: 'Projected Grid (EPSG:26986)' }]), adfCell([{ type: 'text', text: resolvedLocation.epsg26986Formatted }])],
    [adfCell([{ type: 'text', text: 'Catchment Grid Cell' }]), adfCell([{ type: 'text', text: resolvedLocation.gridCellFormatted }])],
    [adfCell([{ type: 'text', text: 'Clear Access Corridor' }]), adfCell([{ type: 'text', text: resolvedLocation.accessCorridor }])],
    [adfCell([{ type: 'text', text: 'Priority & Due Date' }]), adfCell([{ type: 'text', text: `${priority || 'Highest'} · Due ${dueDateStr} (${timingSummary})` }])]
  ];

  const totalPersonnel = crewRecommendation?.totalPersonnel
    || assignedCrew.reduce((sum, m) => sum + (Number(m.crewSize) || 1), 0);
  const taskForceCount = crewRecommendation?.taskForceCount || assignedCrew.length;

  const crewRows = [
    [
      adfCell([{ type: 'text', text: 'Component / ICS Task Force', marks: [{ type: 'strong' }] }], true),
      adfCell([{ type: 'text', text: 'Jira Coordinators (Lead + Support)', marks: [{ type: 'strong' }] }], true),
      adfCell([{ type: 'text', text: 'Field Unit Template (ICS)', marks: [{ type: 'strong' }] }], true),
      adfCell([{ type: 'text', text: 'FEMA-Typed Equipment', marks: [{ type: 'strong' }] }], true)
    ],
    ...(assignedCrew.length > 0
      ? assignedCrew.map((member) => {
          const displayName = member.user?.displayName || member.user?.accountId || 'Task Force Leader';
          const accountId = member.user?.accountId || '';
          const tools = Array.isArray(member.toolsToBring) && member.toolsToBring.length > 0
            ? member.toolsToBring.join(', ')
            : effectiveEquipment.join(', ');
          const unitTitle = member.icsUnitName || member.specialtyName || member.specialty;
          const roleLabel = member.componentName ? `${member.componentName}: ${unitTitle}` : unitTitle;
          const crewInfo = member.crewSize
            ? `${member.crewSize} personnel (${member.personnelBreakdown || 'ICS Task Force'})`
            : 'ICS Task Force';
          const assigneeNodes = buildCrewMentionNodes(member);
          return [
            adfCell([{ type: 'text', text: roleLabel }]),
            adfCell(assigneeNodes),
            adfCell([{ type: 'text', text: crewInfo }]),
            adfCell([{ type: 'text', text: tools }])
          ];
        })
      : [[
          adfCell([{ type: 'text', text: plan?.name || 'Municipal ICS Task Force' }]),
          adfCell([{ type: 'text', text: 'Assigned via Jira Component Lead' }]),
          adfCell([{ type: 'text', text: '6-7 personnel per Task Force' }]),
          adfCell([{ type: 'text', text: effectiveEquipment.join(', ') }])
        ]])
  ];

  return {
    type: 'doc',
    version: 1,
    content: [
      {
        type: 'panel',
        attrs: { panelType: 'warning' },
        content: [
          {
            type: 'paragraph',
            content: [
              { type: 'text', text: 'CRITICAL HYDRAULIC DISPATCH ORDER (FEMA NIMS/ICS)\n', marks: [{ type: 'strong' }] },
              { type: 'text', text: `Plan: ${plan?.name || 'Hydraulic Mitigation Protocol'} · Decision: ${decisionRecord?.decisionId || dispatchOrder.decisionId} · Operation: ${operationId}\n` },
              ...(totalPersonnel > 0
                ? [{ type: 'text', text: `Total Mobilized: ${totalPersonnel} responders across ${taskForceCount} ICS Task Forces (FEMA NIMS span-of-control: 1 Jira Assignee = 1 Task Force Leader)\n` }]
                : []),
              { type: 'text', text: 'Command Chain: Incident Commander (' },
              ...(approver?.accountId
                ? [{ type: 'mention', attrs: { id: approver.accountId, text: `@${approver.displayName || 'Incident Commander'}` } }]
                : [{ type: 'text', text: approver?.displayName || 'Incident Commander' }]),
              { type: 'text', text: `) -> ${taskForceCount} Task Force Leads -> Jira Support Coordinators & Field Units\n` },
              { type: 'text', text: `Approver: ${approver?.displayName || 'Incident Commander'} (${approver?.role || 'Authorized Incident Commander'}) · Issued: ${issuedAt}` }
            ]
          }
        ]
      },
      {
        type: 'heading',
        attrs: { level: 3 },
        content: [{ type: 'text', text: 'Target Site, Coordinates & Schedule' }]
      },
      adfTable(siteRows),
      {
        type: 'heading',
        attrs: { level: 3 },
        content: [{ type: 'text', text: 'ICS Task Force Dispatch Split & FEMA-Typed Equipment' }]
      },
      adfTable(crewRows)
    ]
  };
}

/**
 * Builds a dedicated Atlassian Document Format (ADF) briefing for a single specialist's Jira Subtask
 * using native ADF panel + structured table.
 */
export function buildSpecialistSubtaskAdf({
  member,
  decisionRecord,
  resolvedLocation,
  operationId,
  parentIssueKey,
  issuedAt,
  deploymentWindow,
  priority,
  duedate
}) {
  const plan = decisionRecord?.chosenPlan;
  const displayName = member?.user?.displayName || member?.user?.accountId || 'Assigned Specialist';
  const accountId = member?.user?.accountId || '';
  const specialtyLabel = member?.icsUnitName || member?.specialtyName || member?.specialty || 'ICS Task Force';
  const crewBreakdown = member?.crewSize
    ? `${member.crewSize} personnel (${member.personnelBreakdown || 'ICS Task Force'})`
    : '6-7 personnel (ICS Task Force)';
  const tools = Array.isArray(member?.toolsToBring) && member.toolsToBring.length > 0
    ? member.toolsToBring
    : ['Standard field PPE'];
  const roleBrief = member?.roleBrief || `Execute ${plan?.name || 'mitigation plan'} at ${resolvedLocation.name}`;
  const timingSummary = deploymentWindow || 'Immediate deployment upon Incident Commander approval';
  const dueDateStr = duedate || (issuedAt ? String(issuedAt).slice(0, 10) : new Date().toISOString().slice(0, 10));

  const assigneeNodes = buildCrewMentionNodes(member);
  const checklistSeed = String(member?.specialty || operationId || 'subtask').toLowerCase().replace(/[^a-z0-9-]/g, '-');

  const detailRows = [
    [adfCell([{ type: 'text', text: 'Item', marks: [{ type: 'strong' }] }], true), adfCell([{ type: 'text', text: 'Details', marks: [{ type: 'strong' }] }], true)],
    [adfCell([{ type: 'text', text: 'Task Force & Crew Roster' }]), adfCell([...assigneeNodes, { type: 'text', text: `\nUnit: ${specialtyLabel}` }])],
    [adfCell([{ type: 'text', text: 'Crew Size & Breakdown' }]), adfCell([{ type: 'text', text: crewBreakdown }])],
    [adfCell([{ type: 'text', text: 'What Your Task Force Is Doing' }]), adfCell([{ type: 'text', text: roleBrief }])],
    [adfCell([{ type: 'text', text: 'FEMA-Typed Equipment' }]), adfCell([{ type: 'text', text: tools.join(', ') }])],
    [adfCell([{ type: 'text', text: 'Where to Deploy' }]), adfCell([{ type: 'text', text: `${resolvedLocation.name} · ${resolvedLocation.gridCellFormatted} · ${resolvedLocation.wgs84Formatted} (${resolvedLocation.accessCorridor})` }])],
    [adfCell([{ type: 'text', text: 'When & Priority' }]), adfCell([{ type: 'text', text: `${priority || 'Highest'} · Due ${dueDateStr} · ${timingSummary}` }])]
  ];

  return {
    type: 'doc',
    version: 1,
    content: [
      {
        type: 'panel',
        attrs: { panelType: 'info' },
        content: [
          {
            type: 'paragraph',
            content: [
              { type: 'text', text: `ICS TASK FORCE FIELD BRIEFING: ${specialtyLabel}\n`, marks: [{ type: 'strong' }] },
              { type: 'text', text: `Parent Ticket: ${parentIssueKey} · Decision: ${decisionRecord?.decisionId || 'N/A'} · Operation: ${operationId} · Approver: ${decisionRecord?.humanApprover?.displayName || 'Incident Commander'}` }
            ]
          }
        ]
      },
      adfTable(detailRows),
      {
        type: 'heading',
        attrs: { level: 3 },
        content: [{ type: 'text', text: 'Field Execution Checklist' }]
      },
      buildSubtaskTaskListAdf(member, resolvedLocation, checklistSeed)
    ]
  };
}

async function attachFloodMapPngSafely(issueKey, mapPngDataUrl, { customJiraClient, hasForgeRuntime }) {
  if (!issueKey || typeof mapPngDataUrl !== 'string' || !mapPngDataUrl.includes('base64,')) {
    return false;
  }
  try {
    const rawBase64 = mapPngDataUrl.split('base64,')[1];
    if (!rawBase64) return false;
    const buffer = Buffer.from(rawBase64, 'base64');
    if (buffer.length === 0) return false;
    const formData = new FormData();
    formData.append('file', new Blob([buffer], { type: 'image/png' }), 'delta-flood-impact-map.png');
    if (customJiraClient?.requestJira) {
      await customJiraClient.requestJira(`/rest/api/3/issue/${issueKey}/attachments`, {
        method: 'POST',
        headers: { 'X-Atlassian-Token': 'no-check' },
        body: formData
      });
      return true;
    }
    if (hasForgeRuntime) {
      const resp = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}/attachments`, {
        method: 'POST',
        headers: { 'X-Atlassian-Token': 'no-check', Accept: 'application/json' },
        body: /** @type {any} */ (formData)
      });
      return resp.ok;
    }
  } catch (attachErr) {
    console.warn(`[DELTA] Map PNG attachment skipped for ${issueKey}:`, attachErr?.message || attachErr);
  }
  return false;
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
        usersWithWorkload,
        commanderAccountId: decision?.humanApprover?.accountId || authenticatedCaller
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

  const hasForgeRuntime = typeof globalThis !== 'undefined' &&
    (typeof globalThis.__forge_fetch__ === 'function' || typeof globalThis.__forge_local_fetch__ === 'function');
  const screenFields = await resolveOptionalScreenFields(projectKey, issueTypeName, planId, dispatchOrder, {
    customJiraClient,
    hasForgeRuntime
  });
  const dueDateToday = screenFields.today;
  const effectivePriority = dispatchOrder.priority || 'Highest';

  const adfDescription = buildDispatchAdfDescription(
    { ...dispatchOrder, equipment: effectiveEquipment, priority: effectivePriority, duedate: dueDateToday },
    decision,
    resolvedLocation,
    operationId,
    crewRecommendation
  );

  const optionalParentKeys = ['duedate', 'timetracking'];
  if (screenFields.startDateFieldKey) optionalParentKeys.push(screenFields.startDateFieldKey);

  const issuePayload = {
    fields: {
      project: { key: projectKey },
      summary: summary.slice(0, 250),
      issuetype: { name: issueTypeName },
      priority: { name: effectivePriority },
      duedate: dueDateToday,
      ...(screenFields.startDateFieldKey ? { [screenFields.startDateFieldKey]: screenFields.startDate } : {}),
      ...(screenFields.supportsTimeTracking ? { timetracking: { originalEstimate: screenFields.originalEstimate } } : {}),
      ...(matchedComponents.length > 0 ? { components: matchedComponents.map((c) => ({ id: c.id })) } : {}),
      ...(leadSpecialist?.user?.accountId ? { assignee: { accountId: leadSpecialist.user.accountId } } : {}),
      labels: ['delta-dispatch', operationId],
      description: adfDescription
    }
  };

  let createdIssue;

  try {
    // 9. Invoke Jira REST API v3 with graceful optional-screen-field fallback
    createdIssue = await postIssueWithOptionalFieldFallback(issuePayload, optionalParentKeys, {
      customJiraClient,
      hasForgeRuntime
    });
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
  let watchersAddedCount = 0;

  // 9a-bis. Auto-add all assigned crewmates (leads + crewMembers) as Jira Watchers on parent ticket
  if (assignedCrew?.recommendedCrew?.length > 0) {
    watchersAddedCount += await addWatchersSafely(
      createdIssue.key,
      collectCrewAccountIds(assignedCrew.recommendedCrew),
      { customJiraClient, hasForgeRuntime }
    );
  }

  // 9a-ter. Attach Step 2 Signed Δh Flood Map PNG if provided (non-fatal)
  const mapAttachmentUploaded = dispatchOrder.mapPngDataUrl
    ? await attachFloodMapPngSafely(createdIssue.key, dispatchOrder.mapPngDataUrl, { customJiraClient, hasForgeRuntime })
    : false;

  // 9a. Attach Confluence Emergency SOP / Audit link onto the Jira ticket if present
  const confluenceUrl = dispatchOrder.confluenceUrl || decision?.confluencePageUrl || decision?.confluenceAuditUrl || null;
  if (confluenceUrl) {
    try {
      const remoteLinkBody = {
        object: {
          url: confluenceUrl,
          title: `DELTA Emergency SOP & Hydraulic Audit (${decision.decisionId})`
        }
      };
      if (!customJiraClient) {
        const hasForgeRuntime = typeof globalThis !== 'undefined' &&
          (typeof globalThis.__forge_fetch__ === 'function' || typeof globalThis.__forge_local_fetch__ === 'function');
        if (hasForgeRuntime) {
          await api.asApp().requestJira(route`/rest/api/3/issue/${createdIssue.key}/remotelink`, {
            method: 'POST',
            headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
            body: JSON.stringify(remoteLinkBody)
          });
        }
      } else if (typeof customJiraClient.requestJira === 'function') {
        await customJiraClient.requestJira(`/rest/api/3/issue/${createdIssue.key}/remotelink`, {
          method: 'POST',
          body: remoteLinkBody
        });
      }
    } catch (remoteErr) {
      console.warn('[DELTA] Confluence remote link skipped:', remoteErr?.message || remoteErr);
    }
  }

  // 9b. Create a dedicated Jira Subtask for each picked on-duty specialist (non-fatal per specialist)
  if (assignedCrew && assignedCrew.recommendedCrew.length > 0) {
    const subtaskTypeName = await resolveSubtaskIssueTypeName(projectKey, { customJiraClient: customJiraClient || null });
    if (!subtaskTypeName) {
      subtaskWarnings.push(`Project '${projectKey}' has no Jira Subtask issue type enabled; skipped per-specialist subtask creation.`);
    } else {
      const deploymentWindow = dispatchOrder.deploymentWindow || dispatchOrder.timeToCriticalInundation || 'Immediate deployment upon Incident Commander approval';
      const priority = effectivePriority;
      const subtaskScreenFields = await resolveOptionalScreenFields(projectKey, subtaskTypeName, planId, dispatchOrder, {
        customJiraClient,
        hasForgeRuntime
      });
      const optionalSubtaskKeys = ['duedate', 'timetracking'];
      if (subtaskScreenFields.startDateFieldKey) optionalSubtaskKeys.push(subtaskScreenFields.startDateFieldKey);

      for (const member of assignedCrew.recommendedCrew) {
        const displayName = member?.user?.displayName || member?.user?.accountId || 'Assigned Specialist';
        const specialtySlug = String(member?.specialty || 'crew').toLowerCase().replace(/[^a-z0-9_-]/g, '-');
        const memberComponents = member?.componentId
          ? [{ id: member.componentId }]
          : matchedComponents.length > 0
          ? matchedComponents.map((c) => ({ id: c.id }))
          : [];
        const planNameRaw = decision.chosenPlan?.name || 'Hydraulic Mitigation';
        const locNameRaw = resolvedLocation.name || '';
        const cleanPlan = /plan\s*custom/i.test(planNameRaw) ? 'Plan Custom' : planNameRaw;
        const cleanLoc = /custom\s*\/\s*auto-suggested/i.test(locNameRaw)
          ? locNameRaw.replace(/custom\s*\/\s*auto-suggested\s*/i, '').trim()
          : locNameRaw;
        const subtaskSummary = `[${member?.specialtyName || member?.specialty || 'Specialist'}] ${cleanPlan}${cleanLoc ? `: ${cleanLoc}` : ''}`.slice(0, 250);
        const subtaskPayload = {
          fields: {
            project: { key: projectKey },
            parent: { key: createdIssue.key },
            issuetype: { name: subtaskTypeName },
            summary: subtaskSummary,
            priority: { name: priority },
            duedate: dueDateToday,
            ...(subtaskScreenFields.startDateFieldKey ? { [subtaskScreenFields.startDateFieldKey]: subtaskScreenFields.startDate } : {}),
            ...(subtaskScreenFields.supportsTimeTracking ? { timetracking: { originalEstimate: subtaskScreenFields.originalEstimate } } : {}),
            ...(memberComponents.length > 0 ? { components: memberComponents } : {}),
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
              priority,
              duedate: dueDateToday
            })
          }
        };

        try {
          const createdSubtask = await postIssueWithOptionalFieldFallback(subtaskPayload, optionalSubtaskKeys, {
            customJiraClient,
            hasForgeRuntime
          });

          if (createdSubtask?.key) {
            // Every operational ticket resolves directly to the immutable decision record.
            await client.set(`issue-decision:${createdSubtask.key}`, decision.decisionId);
            watchersAddedCount += await addWatchersSafely(
              createdSubtask.key,
              collectCrewAccountIds([member]),
              { customJiraClient, hasForgeRuntime }
            );
            specialistSubtasks.push({
              issueKey: createdSubtask.key,
              issueId: createdSubtask.id,
              issueUrl: buildIssueBrowseUrl(createdSubtask),
              accountId: member?.user?.accountId || null,
              displayName,
              crewMembers: Array.isArray(member?.crewMembers) ? member.crewMembers : [],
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

  // 9c. Link originating field-report issues or issues sharing this decision label (never older DELTA dispatches or subtasks)
  const linkedWorkItems = await linkRelatedOpenIssuesSafely(
    projectKey,
    createdIssue.key,
    specialistSubtasks.map((s) => s.issueKey).filter(Boolean),
    { customJiraClient, hasForgeRuntime, decisionId: decision.decisionId, operationId }
  );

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
    ...(subtaskWarnings.length > 0 ? { subtaskWarnings } : {}),
    ...(linkedWorkItems.length > 0 ? { linkedWorkItems } : {}),
    watchersAddedCount,
    mapAttachmentUploaded,
    schedule: {
      startDate: screenFields.startDate,
      dueDate: dueDateToday,
      originalEstimate: screenFields.originalEstimate
    }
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
    ...(subtaskWarnings.length > 0 ? { subtaskWarnings } : {}),
    ...(linkedWorkItems.length > 0 ? { linkedWorkItems } : {}),
    watchersAddedCount,
    mapAttachmentUploaded,
    schedule: {
      startDate: screenFields.startDate,
      dueDate: dueDateToday,
      originalEstimate: screenFields.originalEstimate
    }
  };
}
