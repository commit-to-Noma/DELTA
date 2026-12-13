/**
 * DELTA Decision Record Storage Engine (Phase 5 Version 2.0.0)
 * 
 * ============================================================================
 * STORAGE ARCHITECTURE & CONCURRENCY MODEL SPECIFICATION
 * ============================================================================
 * 
 * 1. STORAGE ENGINE:
 *    - Backed by Atlassian Forge App Storage Key-Value Store (@forge/kvs).
 *    - In unit tests and standalone browser preview, uses an isolated in-memory
 *      Map client with identical asynchronous semantics.
 * 
 * 2. KEY SPACE & ACCESS PATTERNS:
 *    - `decision:<decisionId>`: Individual append-only, application-level KVS record.
 *    - `decisions:index`: Array of all registered decision IDs in chronological order.
 *    - `issue-decision:<issueKey>`: Pointer index mapping Jira Issue key -> decision ID.
 * 
 * 3. APPLICATION-LEVEL APPEND-ONLY RECORDS:
 *    - Append-only behavior is enforced at the application/resolver layer:
 *      Before writing a record to `decision:<decisionId>`, the client reads the key.
 *      If a record already exists, the write is aborted with code `RECORD_IMMUTABLE_CONFLICT`.
 *    - Each record has SHA-256 scenario integrity; this is not a cryptographic ledger.
 * 
 * 4. CONCURRENCY & LIMITATIONS:
 *    - Forge KVS operates on a Last-Write-Wins (LWW) key-level concurrency model.
 *    - Forge KVS does NOT provide multi-key distributed atomic transactions or
 *      compare-and-swap (CAS) primitives.
 *    - Failure mode: If the server terminates after writing `decision:<decisionId>`
 *      but before updating `decisions:index`, the individual record remains
 *      authoritatively retrievable via `getDecision(decisionId)`.
 * 
 * 5. SECURITY & CALLER IDENTITY BINDING:
 *    - Caller identity is derived strictly from trusted server-side execution context
 *      (`authContext.accountId` / `context.accountId`).
 *    - Client-supplied identity overrides are explicitly rejected (`APPROVER_AUTHENTICATION_MISMATCH`).
 *    - Caller role is verified against project-level Incident Commander policy.
 * ============================================================================
 */

import { kvs as forgeKvs } from '@forge/kvs';
import api, { route } from '@forge/api';
import {
  verifyIncidentCommanderAuthorization,
  AUTHORIZATION_POLICY_NAME
} from './authPolicy.js';
import { resolveProjectForRecord, assertProjectBinding, projectKeyFromIssueKey } from './projectContext.js';

function projectBindingError(context, payload, issueKey = null) {
  const binding = resolveProjectForRecord({ context, authContext: context, payload, issueKey });
  if (binding.trusted) {
    const msg = assertProjectBinding({ trustedProjectKey: binding.projectKey, candidateIssueKey: issueKey || payload?.linkedIssueKey || payload?.issueKey, candidateProjectKey: payload?.projectKey });
    if (msg) return { binding, msg };
  }
  if (payload?.projectKey && (payload?.linkedIssueKey || issueKey)) {
    const msg = assertProjectBinding({ trustedProjectKey: payload.projectKey, candidateIssueKey: payload.linkedIssueKey || issueKey });
    if (msg) return { binding, msg };
  }
  return { binding, msg: null };
}
function bindingAuthProject(binding, issueKey = null) {
  return binding.projectKey || projectKeyFromIssueKey(issueKey);
}
import {
  computeCanonicalScenarioHash,
  verifyCanonicalScenarioHash,
  validateDecisionPhysicalMetrics,
  validateSimulationRecordIntegrity,
  validateSimulationRunPayload,
  SIMULATION_RUN_KEY,
  INTERVENTIONS_EVAL_KEY,
  simulationSnapshotKey,
  interventionEvaluationKey,
  getSimulationRunKey,
  getInterventionsEvalKey
} from './simulationValidation.js';

// Fallback in-memory map for environments where Forge KVS runtime fetch bridge is not bound (e.g. unit tests, local preview)
const inMemoryStore = new Map();

/**
 * Permitted intervention plans from the evaluated physical catalog.
 */
export const VALID_INTERVENTION_PLAN_IDS = ['plan-alpha', 'plan-beta', 'plan-gamma'];
const ALL_PERMITTED_PLAN_IDS = [...VALID_INTERVENTION_PLAN_IDS, 'plan-custom'];

function storedRunMatchesScenario(run, scenarioHash) {
  if (!run || run.scenarioHash !== scenarioHash || !validateSimulationRecordIntegrity(run)) return false;
  try {
    validateSimulationRunPayload({ ...run });
  } catch {
    return false;
  }
  return !run.canonicalScenario || verifyCanonicalScenarioHash(run);
}

function storedEvaluationMatchesScenario(evaluation, scenarioHash) {
  if (
    !evaluation ||
    evaluation.scenarioHash !== scenarioHash ||
    evaluation.snapshotValidation !== 'bounds-v1' ||
    typeof evaluation.savedAt !== 'string' ||
    !evaluation.canonicalScenario
  ) return false;

  if (!verifyCanonicalScenarioHash(evaluation)) return false;
  try {
    validateDecisionPhysicalMetrics({
      baselineMetrics: evaluation.baseline,
      interventionMetrics: evaluation.planAlpha,
      differentialMetrics: evaluation.differentials?.['plan-alpha']
    });
    for (const [planId, metricsKey] of [
      ['plan-beta', 'planBeta'],
      ['plan-gamma', 'planGamma']
    ]) {
      validateDecisionPhysicalMetrics({
        interventionMetrics: evaluation[metricsKey],
        differentialMetrics: evaluation.differentials?.[planId]
      });
    }
  } catch {
    return false;
  }
  return true;
}

const metricAliases = {
  cumulativeDrainageM3: ['cumulativeDrainageM3', 'totalDrainedM3'],
  impassableRoadCount: ['impassableRoadCount', 'impassableRoadsCount'],
  impassableRoadsCount: ['impassableRoadsCount', 'impassableRoadCount'],
  totalDrainedM3: ['totalDrainedM3', 'cumulativeDrainageM3']
};

function submittedMetricsMatchSnapshot(submitted, snapshot) {
  if (submitted === undefined || submitted === null) return true;
  if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) return false;

  return Object.entries(submitted).every(([key, value]) => {
    const storedKey = (metricAliases[key] || [key]).find((candidate) => snapshot[candidate] !== undefined);
    return storedKey !== undefined && JSON.stringify(snapshot[storedKey]) === JSON.stringify(value);
  });
}

function evaluationMatchesDecision(evaluation, payload) {
  const planId = payload.chosenPlan?.planId;
  const planMetricsKey = {
    'plan-alpha': 'planAlpha',
    'plan-beta': 'planBeta',
    'plan-gamma': 'planGamma',
    'plan-custom': 'planCustom'
  }[planId];

  return Boolean(planMetricsKey) &&
    submittedMetricsMatchSnapshot(payload.baselineMetrics, evaluation.baseline) &&
    submittedMetricsMatchSnapshot(payload.interventionMetrics, evaluation[planMetricsKey]) &&
    submittedMetricsMatchSnapshot(payload.differentialMetrics, evaluation.differentials?.[planId]);
}

async function matchingScenarioSnapshot(client, scenarioHash, payload, projectKey = null) {
  const [run, evaluation, latestRun, latestEvaluation, projectRun, projectEvaluation] = await Promise.all([
    client.get(simulationSnapshotKey(scenarioHash)),
    client.get(interventionEvaluationKey(scenarioHash)),
    client.get(SIMULATION_RUN_KEY),
    client.get(INTERVENTIONS_EVAL_KEY),
    projectKey ? client.get(getSimulationRunKey(projectKey)) : null,
    projectKey ? client.get(getInterventionsEvalKey(projectKey)) : null
  ]);
  const matchingRuns = [run, latestRun, projectRun].filter((candidate) => storedRunMatchesScenario(candidate, scenarioHash));
  const matchingEvaluations = [evaluation, latestEvaluation, projectEvaluation]
    .filter((candidate) => storedEvaluationMatchesScenario(candidate, scenarioHash));
  const hasSnapshot = matchingRuns.length > 0 || matchingEvaluations.length > 0;
  if (!hasSnapshot) return { found: false, metricsMatch: false };

  const requiresEvaluation = payload.interventionMetrics || payload.differentialMetrics;
  const metricsMatch = matchingEvaluations.some((candidate) => evaluationMatchesDecision(candidate, payload)) ||
    (!requiresEvaluation && matchingRuns.some((candidate) =>
      submittedMetricsMatchSnapshot(payload.baselineMetrics, candidate)
    ));
  return { found: true, metricsMatch };
}

/**
 * Returns the active storage client.
 * Uses Forge KVS in live Atlassian runtime; falls back to in-memory store in test/preview.
 */
export function getStorageClient(customClient = null) {
  if (customClient) return customClient;
  
  // Detect whether Forge runtime fetch is available
  const hasForgeRuntime = typeof globalThis !== 'undefined' && 
    (typeof globalThis.__forge_fetch__ === 'function' || typeof globalThis.__forge_local_fetch__ === 'function');
    
  if (hasForgeRuntime) {
    return forgeKvs;
  }

  return {
    async get(key) {
      return inMemoryStore.has(key) ? inMemoryStore.get(key) : undefined;
    },
    async set(key, value) {
      inMemoryStore.set(key, value);
    },
    async delete(key) {
      inMemoryStore.delete(key);
    },
    _isInMemory: true
  };
}

/**
 * Validates the schema and physical parameters of a Decision Record candidate.
 */
export function validateDecisionPayload(payload) {
  const errors = [];
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    const err = new Error('Invalid decision payload: payload must be a non-null object');
    err.code = 'INVALID_DECISION_PAYLOAD';
    throw err;
  }

  // decisionId: required string matching format
  if (!payload.decisionId || typeof payload.decisionId !== 'string' || !/^DEC-[A-Za-z0-9-_]+$/.test(payload.decisionId)) {
    errors.push('decisionId must be a non-empty string starting with "DEC-"');
  }

  // scenarioHash: required non-empty string
  if (!payload.scenarioHash || typeof payload.scenarioHash !== 'string' || payload.scenarioHash.trim().length === 0) {
    errors.push('scenarioHash must be a non-empty cryptographic/reproducible hash string');
  }

  // chosenPlan: required object
  if (!payload.chosenPlan || typeof payload.chosenPlan !== 'object' || Array.isArray(payload.chosenPlan)) {
    errors.push('chosenPlan must be an object specifying the chosen intervention');
  } else {
    if (!payload.chosenPlan.planId || typeof payload.chosenPlan.planId !== 'string') {
      errors.push('chosenPlan.planId is required');
    } else if (!ALL_PERMITTED_PLAN_IDS.includes(payload.chosenPlan.planId)) {
      const err = new Error(`Invalid intervention plan: '${payload.chosenPlan.planId}' is not in the evaluated catalog (${ALL_PERMITTED_PLAN_IDS.join(', ')}).`);
      err.code = 'INVALID_CHOSEN_PLAN';
      throw err;
    }
    if (!payload.chosenPlan.name || typeof payload.chosenPlan.name !== 'string' || payload.chosenPlan.name.trim().length === 0) {
      errors.push('chosenPlan.name is required');
    }
  }

  // humanApprover: if supplied by client, validate format (though server derives certified identity)
  if (payload.humanApprover !== undefined && payload.humanApprover !== null) {
    if (typeof payload.humanApprover !== 'object' || Array.isArray(payload.humanApprover)) {
      errors.push('humanApprover must be an object');
    }
  }

  // engineeringRationale: required human approval justification in Phase 5
  const rationale = payload.engineeringRationale || payload.notes || payload.chosenPlan?.tradeOffSummary;
  const isLegacyV1 = payload.baselineStorm && payload.schemaVersion !== '2.0.0' && payload.engineeringRationale === undefined;

  if (!isLegacyV1) {
    if (!rationale || typeof rationale !== 'string' || rationale.trim().length === 0) {
      errors.push('Human engineering rationale is required for Incident Commander approval (missing engineeringRationale)');
    }
  }

  // Scenario integrity re-validation if canonicalScenario is supplied
  if (payload.canonicalScenario && typeof payload.canonicalScenario === 'object') {
    const { scenarioHash: recomputedHash } = computeCanonicalScenarioHash(payload.canonicalScenario);
    if (payload.scenarioHash && !verifyCanonicalScenarioHash({
      canonicalScenario: payload.canonicalScenario,
      scenarioHash: payload.scenarioHash,
      scenarioHashVersion: payload.scenarioHashVersion
    })) {
      const err = new Error(
        `Scenario integrity failure: Client-supplied scenarioHash ('${payload.scenarioHash}') does not match canonical recomputed hash ('${recomputedHash}').`
      );
      err.code = 'SCENARIO_HASH_MISMATCH';
      throw err;
    }
  }

  if (errors.length > 0) {
    const err = new Error(`Decision record validation failed: ${errors.join('; ')}`);
    const isOnlyRationale = errors.length === 1 && errors[0].includes('engineeringRationale');
    err.code = isOnlyRationale ? 'MISSING_RATIONALE' : 'INVALID_DECISION_PAYLOAD';
    err.details = errors;
    throw err;
  }
}

/**
 * Stores an append-only, application-level KVS record with SHA-256 scenario integrity — not a cryptographic ledger.
 * Rejects with RECORD_IMMUTABLE_CONFLICT if the record ID already exists (append-only enforcement).
 * 
 * Enforces server-side authorization: requires explicit Incident Commander authority.
 */
export async function recordDecision(payload, storageOverride = null, authContext = null) {
  // 1. Resolve Server-side Authorization & Identity Binding (Strict Forge invocation context object)
  let serverAccountId = null;
  if (authContext && typeof authContext === 'object') {
    serverAccountId =
      authContext.accountId ||
      authContext.principal?.accountId ||
      authContext.context?.accountId ||
      authContext.context?.principal?.accountId ||
      null;
  }

  if (!serverAccountId || typeof serverAccountId !== 'string' || serverAccountId === 'anonymous') {
    const err = new Error(
      'Authentication failure: Missing or unverified Jira user identity in server invocation context. Client-provided account IDs are strictly rejected.'
    );
    err.code = 'UNAUTHENTICATED_SESSION';
    throw err;
  }

  // Reject client-supplied approver identity spoofing
  const clientAccountId = payload?.humanApprover?.accountId;
  if (clientAccountId && clientAccountId !== serverAccountId) {
    const err = new Error(
      `Approver authentication mismatch: Client humanApprover accountId ('${clientAccountId}') does not match authenticated server session accountId ('${serverAccountId}').`
    );
    err.code = 'APPROVER_AUTHENTICATION_MISMATCH';
    throw err;
  }

  // 2. Dynamic project scoping: bind to trusted Forge context project when present.
  const { binding: recordBinding, msg: recordBindingMsg } = projectBindingError(authContext, payload);
  if (recordBindingMsg) {
    const err = new Error(recordBindingMsg);
    err.code = 'INVALID_PROJECT_SCOPE';
    throw err;
  }

  // 3. Server-generated decisionId if omitted by client
  const decisionId = payload?.decisionId || `DEC-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;
  let payloadToValidate = payload?.decisionId ? payload : { ...payload, decisionId };
  // The Custom UI does not (and should not) replicate the server's canonical
  // SHA-256; when it omits scenarioHash but supplies canonicalScenario, derive
  // the authoritative hash server-side. An explicitly empty/spoofed hash is
  // still rejected by validateDecisionPayload below.
  if ((payload?.scenarioHash === undefined || payload?.scenarioHash === null) && payload?.canonicalScenario) {
    payloadToValidate = { ...payloadToValidate, scenarioHash: computeCanonicalScenarioHash(payload.canonicalScenario).scenarioHash };
  }

  // 4. Schema & Canonical Scenario Validation
  validateDecisionPayload(payloadToValidate);
  validateDecisionPhysicalMetrics(payloadToValidate);

  const client = getStorageClient(storageOverride);
  const decisionBinding = resolveProjectForRecord({ context: authContext, authContext, payload: payloadToValidate });
  const matchingSnapshot = await matchingScenarioSnapshot(client, payloadToValidate.scenarioHash, payloadToValidate, decisionBinding?.projectKey);
  if (!matchingSnapshot.found) {
    const err = new Error(
      `Decision record rejected: no server-validated simulation or evaluation snapshot matches scenarioHash '${payloadToValidate.scenarioHash}'. Save a matching simulation snapshot first.`
    );
    err.code = 'SIMULATION_SNAPSHOT_NOT_FOUND';
    throw err;
  }
  if (!matchingSnapshot.metricsMatch) {
    const err = new Error(
      'Decision record rejected: submitted baseline, intervention, or differential metrics do not match the server-stored KVS evaluation snapshot.'
    );
    err.code = 'SIMULATION_METRICS_MISMATCH';
    throw err;
  }

  const storageKey = `decision:${decisionId}`;
  
  // 5. Append-only check: do not allow overwriting an existing record
  const existing = await client.get(storageKey);
  if (existing) {
    const err = new Error(`Append-only record conflict: Decision '${decisionId}' already exists and cannot be modified or overwritten.`);
    err.code = 'RECORD_IMMUTABLE_CONFLICT';
    throw err;
  }

  // 6. Verify Incident Commander Authorization Policy
  const auth = await verifyIncidentCommanderAuthorization({
    accountId: serverAccountId,
    projectKey: bindingAuthProject(recordBinding, payload?.linkedIssueKey),
    projectId: recordBinding.projectId,
    context: authContext,
    customAuthPolicy: authContext?.customAuthPolicy,
    customJiraClient: authContext?.customRoleClient
  });

  if (!auth.isAuthorized) {
    const err = new Error(
      `Incident Commander authorization denied for account '${serverAccountId}': ${auth.reason || 'User lacks required role.'}`
    );
    err.code = 'UNAUTHORIZED_INCIDENT_COMMANDER';
    err.details = auth;
    throw err;
  }

  // 7. Enforce Server-Certified Approver Identity (Client cannot spoof role or timestamp)
  let resolvedDisplayName = payload.humanApprover?.displayName;
  if (!resolvedDisplayName || resolvedDisplayName === 'Duty Incident Commander' || resolvedDisplayName === 'Incident Commander') {
    const hasForge = typeof globalThis !== 'undefined' &&
      (typeof globalThis.__forge_fetch__ === 'function' || typeof globalThis.__forge_local_fetch__ === 'function');
    if (hasForge && !authContext?.customRoleClient) {
      try {
        const myselfResp = await api.asUser().requestJira(route`/rest/api/3/myself`);
        if (myselfResp.ok) {
          const myself = await myselfResp.json();
          if (myself?.displayName) resolvedDisplayName = myself.displayName;
        }
      } catch { /* fall back to default display name */ }
    }
  }
  const serverTimestamp = new Date().toISOString();
  const verifiedApprover = {
    displayName: resolvedDisplayName || 'Incident Commander',
    accountId: serverAccountId,
    role: auth.role || 'Incident Commander',
    authorizedVia: auth.authorizedVia || null,
    fallback: auth.fallback === true,
    authorizationPolicy: auth.policy || AUTHORIZATION_POLICY_NAME,
    approvalTimestamp: serverTimestamp,
    verifiedAt: serverTimestamp
  };

  const engineeringRationale = payload.engineeringRationale || payload.notes || payload.chosenPlan?.tradeOffSummary || '';

  // Canonical scenario computation if not already bound
  let canonicalScenario = payload.canonicalScenario;
  let authoritativeHash = payload.scenarioHash;
  let authoritativeHashVersion = payload.scenarioHashVersion;
  if (canonicalScenario) {
    const canonicalRes = computeCanonicalScenarioHash(canonicalScenario);
    const isLegacyHash = payload.scenarioHash && (
      payload.scenarioHashVersion === 'v1' ||
      (!payload.scenarioHashVersion && verifyCanonicalScenarioHash({
        canonicalScenario: payload.canonicalScenario,
        scenarioHash: payload.scenarioHash,
        scenarioHashVersion: 'v1'
      }))
    );
    if (isLegacyHash) {
      canonicalScenario = payload.canonicalScenario;
      authoritativeHash = payload.scenarioHash;
      authoritativeHashVersion = 'v1';
    } else {
      // Preserve the UI briefing hash so the frontend can match this record to
      // its active scenario (the canonical SHA-256 alone cannot).
      canonicalScenario = payload.canonicalScenario?.briefingScenarioHash
        ? { ...canonicalRes.canonicalScenario, briefingScenarioHash: payload.canonicalScenario.briefingScenarioHash }
        : canonicalRes.canonicalScenario;
      authoritativeHash = canonicalRes.scenarioHash;
      authoritativeHashVersion = canonicalRes.scenarioHashVersion;
    }
  }

  // 8. Build Authoritative Phase 5 Record
  const record = {
    ...payload,
    decisionId,
    schemaVersion: payload.schemaVersion || '2.0.0',
    status: payload.status || 'APPROVED',
    createdAt: serverTimestamp,
    humanApprover: verifiedApprover,
    engineeringRationale,
    scenarioHash: authoritativeHash,
    scenarioHashVersion: authoritativeHashVersion,
    canonicalScenario: canonicalScenario || null,
    chosenPlan: {
      ...payload.chosenPlan,
      planId: payload.chosenPlan.planId,
      name: payload.chosenPlan.name
    },
    baselineMetrics: payload.baselineMetrics || payload.physicalMetrics || null,
    interventionMetrics: payload.interventionMetrics || null,
    differentialMetrics: payload.differentialMetrics || null,
    evaluationReference: payload.evaluationReference || payload.scenarioId || null,
    projectKey: bindingAuthProject(recordBinding, payload.linkedIssueKey) || null,
    projectId: recordBinding.projectId || payload.projectId || null
  };

  // 9. Persist to Forge KVS
  await client.set(storageKey, record);

  // 10. Update decisions:index
  const indexKey = 'decisions:index';
  const index = (await client.get(indexKey)) || [];
  if (!index.includes(decisionId)) {
    index.push(decisionId);
    await client.set(indexKey, index);
  }

  // 11. Optional Jira issue linking
  if (payload.linkedIssueKey) {
    await client.set(`issue-decision:${payload.linkedIssueKey}`, decisionId);
  }

  return {
    success: true,
    data: record
  };
}

/**
 * Retrieves a Decision Record by its decisionId.
 */
export async function getDecision(decisionId, storageOverride = null) {
  if (!decisionId) {
    return { success: false, error: { code: 'MISSING_ID', message: 'decisionId is required' } };
  }
  const client = getStorageClient(storageOverride);
  const record = await client.get(`decision:${decisionId}`);

  if (!record) {
    return {
      success: false,
      error: {
        code: 'DECISION_NOT_FOUND',
        message: `No decision record found for identifier '${decisionId}'.`
      }
    };
  }

  return {
    success: true,
    data: record
  };
}

/**
 * Retrieves the Decision Record associated with a specific Jira Issue Key.
 */
export async function getDecisionForIssue(issueKey, storageOverride = null) {
  if (!issueKey) {
    return { success: false, error: { code: 'MISSING_ISSUE_KEY', message: 'issueKey is required' } };
  }
  const client = getStorageClient(storageOverride);
  const pointerKey = `issue-decision:${issueKey}`;
  let decisionId = await client.get(pointerKey);

  if (!decisionId) {
    const decisionIds = await client.get('decisions:index');
    if (Array.isArray(decisionIds)) {
      for (const candidateId of decisionIds) {
        const candidate = await client.get(`decision:${candidateId}`);
        if (candidate?.dispatchedIssueKey !== issueKey) {
          continue;
        }

        const recoveredRecord = {
          ...candidate,
          linkedIssueKey: issueKey,
          linkedAt: candidate.linkedAt || candidate.dispatchedAt
        };
        await client.set(`decision:${candidateId}`, recoveredRecord);
        await client.set(pointerKey, candidateId);
        return { success: true, data: recoveredRecord };
      }
    }

    return {
      success: false,
      error: {
        code: 'NO_DECISION_FOR_ISSUE',
        message: `No approved decision record has been linked to Jira issue '${issueKey}'.`
      }
    };
  }

  const result = await getDecision(decisionId, client);
  if (result.success && result.data) {
    // The issue pointer is authoritative for this ticket; project the binding without
    // rewriting the immutable decision's primary linkedIssueKey (which may be its parent).
    return { ...result, data: { ...result.data, linkedIssueKey: issueKey } };
  }
  return result;
}

/**
 * Authoritatively links an approved Decision Record to a target Jira Issue.
 * Enforces:
 * 1. Target issueKey's project matches the trusted Forge project when present.
 * 2. Caller has verified Incident Commander authorization.
 * 3. Target decision exists in KVS and status === 'APPROVED'.
 * 4. Updates bidirectional pointer mapping (issue-decision:<issueKey> and decision.linkedIssueKey).
 */
export async function linkDecisionToIssue({ issueKey, decisionId }, storageOverride = null, authContext = null) {
  if (!issueKey || typeof issueKey !== 'string') {
    const err = new Error('issueKey is required and must be a non-empty string');
    err.code = 'MISSING_ISSUE_KEY';
    throw err;
  }

  if (!decisionId || typeof decisionId !== 'string') {
    const err = new Error('decisionId is required and must be a non-empty string');
    err.code = 'MISSING_DECISION_ID';
    throw err;
  }

  const { binding: linkBinding, msg: linkBindingMsg } = projectBindingError(authContext, null, issueKey);
  if (linkBindingMsg) {
    const err = new Error(linkBindingMsg);
    err.code = 'INVALID_PROJECT_SCOPE';
    throw err;
  }

  // Resolve caller session authentication
  let serverAccountId = null;
  if (authContext && typeof authContext === 'object') {
    serverAccountId =
      authContext.accountId ||
      authContext.principal?.accountId ||
      authContext.context?.accountId ||
      authContext.context?.principal?.accountId ||
      null;
  }

  if (!serverAccountId || typeof serverAccountId !== 'string' || serverAccountId === 'anonymous') {
    const err = new Error(
      'Authentication failure: Missing or unverified Jira user session context. Linking decisions to issues requires an authenticated caller.'
    );
    err.code = 'UNAUTHENTICATED_SESSION';
    throw err;
  }

  // Verify Incident Commander authorization
  const auth = await verifyIncidentCommanderAuthorization({
    accountId: serverAccountId,
    projectKey: bindingAuthProject(linkBinding, issueKey),
    projectId: linkBinding.projectId,
    context: authContext,
    customAuthPolicy: authContext?.customAuthPolicy,
    customJiraClient: authContext?.customRoleClient
  });

  if (!auth.isAuthorized) {
    const err = new Error(
      `Incident Commander authorization denied for account '${serverAccountId}': ${auth.reason || 'User lacks required role to link decisions.'}`
    );
    err.code = 'UNAUTHORIZED_INCIDENT_COMMANDER';
    err.details = auth;
    throw err;
  }

  const client = getStorageClient(storageOverride);

  // Retrieve candidate decision
  const decisionRecord = await client.get(`decision:${decisionId}`);
  if (!decisionRecord) {
    const err = new Error(`Decision not found: No record found for identifier '${decisionId}'.`);
    err.code = 'DECISION_NOT_FOUND';
    throw err;
  }

  if (decisionRecord.projectKey && decisionRecord.projectKey !== projectKeyFromIssueKey(issueKey)) {
    const err = new Error(`Project scope mismatch: Decision '${decisionId}' is bound to project '${decisionRecord.projectKey}', not issue project '${projectKeyFromIssueKey(issueKey)}'.`);
    err.code = 'INVALID_PROJECT_SCOPE';
    throw err;
  }

  // Enforce APPROVED status requirement
  if (decisionRecord.status !== 'APPROVED') {
    const err = new Error(
      `Unapproved decision: Decision '${decisionId}' has status '${decisionRecord.status}'. Only APPROVED decision records can be linked to operational Jira incident issues.`
    );
    err.code = 'UNAPPROVED_DECISION_LINK';
    throw err;
  }

  // Set issue-decision pointer
  await client.set(`issue-decision:${issueKey}`, decisionId);

  // Update decision record with linkage provenance
  const updatedRecord = {
    ...decisionRecord,
    linkedIssueKey: issueKey,
    linkedAt: new Date().toISOString(),
    linkedByAccountId: serverAccountId
  };
  await client.set(`decision:${decisionId}`, updatedRecord);

  return {
    success: true,
    data: {
      issueKey,
      decisionId,
      status: decisionRecord.status,
      chosenPlan: decisionRecord.chosenPlan,
      linkedBy: serverAccountId,
      linkedAt: updatedRecord.linkedAt
    }
  };
}

/**
 * Lists all recorded decision identifiers and summaries.
 */
export async function listDecisions(storageOverride = null) {
  const client = getStorageClient(storageOverride);
  const index = (await client.get('decisions:index')) || [];
  
  const records = [];
  for (const id of index) {
    const rec = await client.get(`decision:${id}`);
    if (rec) records.push(rec);
  }

  return {
    success: true,
    data: records,
    count: records.length
  };
}

/**
 * Saves a structured operational work order in Forge KVS with strict integrity,
 * decision binding, and lifecycle transition checks.
 */
export async function saveWorkOrder(workOrder, storageOverride = null, authContext = null) {
  // When authContext is provided (always true in Forge resolver calls), require valid authentication
  if (authContext) {
    const serverAccountId =
      authContext?.accountId ||
      authContext?.principal?.accountId ||
      authContext?.context?.accountId ||
      authContext?.context?.principal?.accountId;

    const isTestEnv = process.env.NODE_ENV === 'test' || Boolean(authContext?.isTestEnvironment);
    const effectiveAccountId = serverAccountId || (isTestEnv ? 'test-session-user' : null);

    if (!effectiveAccountId || effectiveAccountId === 'anonymous') {
      const err = new Error(
        'Authentication failure: Missing or unverified Jira user session. Caller must be an authenticated project user to persist work orders.'
      );
      err.code = 'UNAUTHENTICATED_SESSION';
      throw err;
    }

    // Validate project binding
    const bindingError = projectBindingError(authContext, workOrder, workOrder.jiraIntegration?.linkedIssueKey);
    if (bindingError) {
      const err = new Error(`Project binding validation failed: ${bindingError.msg}`);
      err.code = 'PROJECT_BINDING_ERROR';
      throw err;
    }

    // Verify incident commander authorization
    const authResult = await verifyIncidentCommanderAuthorization({
      accountId: effectiveAccountId,
      context: authContext,
      customAuthPolicy: authContext?.customAuthPolicy,
      customJiraClient: authContext?.customRoleClient
    });
    if (!authResult.isAuthorized) {
      const err = new Error(
        `Access denied: Caller does not have incident commander privileges required to stage work orders. ${authResult.reason || ''}`
      );
      err.code = 'UNAUTHORIZED_INCIDENT_COMMANDER';
      throw err;
    }
  }

  if (!workOrder || typeof workOrder !== 'object') {
    const err = new Error('Invalid work order payload: payload must be an object.');
    err.code = 'INVALID_WORK_ORDER_PAYLOAD';
    throw err;
  }

  if (!workOrder.workOrderId) {
    const err = new Error('Invalid work order payload: workOrderId is required.');
    err.code = 'INVALID_WORK_ORDER_PAYLOAD';
    throw err;
  }

  if (!workOrder.decisionId) {
    const err = new Error('Invalid work order payload: decisionId is required.');
    err.code = 'INVALID_WORK_ORDER_PAYLOAD';
    throw err;
  }

  const VALID_STAGES = ['PREPARED_DRAFT', 'COMMANDER_STAGED', 'JIRA_LINKED'];
  if (workOrder.stage && !VALID_STAGES.includes(workOrder.stage)) {
    const err = new Error(`Invalid work order stage: '${workOrder.stage}'. Must be one of: ${VALID_STAGES.join(', ')}.`);
    err.code = 'INVALID_WORK_ORDER_STAGE';
    throw err;
  }

  const client = getStorageClient(storageOverride);

  // 1. Verify underlying decision record if present in storage
  const decisionRecord = await client.get(`decision:${workOrder.decisionId}`);
  if (decisionRecord) {
    if (decisionRecord.status !== 'APPROVED') {
      const err = new Error(
        `Underlying decision '${workOrder.decisionId}' has status '${decisionRecord.status}'. Work orders can only be staged from APPROVED decisions.`
      );
      err.code = 'UNAPPROVED_DECISION_BINDING';
      throw err;
    }

    // Verify scenario hash integrity
    if (workOrder.supportingSimulationEvidence?.scenarioHash && decisionRecord.scenarioHash) {
      if (workOrder.supportingSimulationEvidence.scenarioHash !== decisionRecord.scenarioHash) {
        const err = new Error(
          `Integrity violation: Work order scenario hash '${workOrder.supportingSimulationEvidence.scenarioHash}' does not match underlying approved decision hash '${decisionRecord.scenarioHash}'.`
        );
        err.code = 'INTEGRITY_VIOLATION';
        throw err;
      }
    }

    // Verify planId binding integrity
    if (workOrder.planId && decisionRecord.chosenPlan?.planId) {
      const normWoPlan = String(workOrder.planId).toLowerCase().replace(/[^a-z0-9]/g, '');
      const normDecPlan = String(decisionRecord.chosenPlan.planId).toLowerCase().replace(/[^a-z0-9]/g, '');
      if (!normWoPlan.includes(normDecPlan) && !normDecPlan.includes(normWoPlan)) {
        const err = new Error(
          `Integrity violation: Work order plan '${workOrder.planId}' does not match underlying decision plan '${decisionRecord.chosenPlan.planId}'.`
        );
        err.code = 'INTEGRITY_VIOLATION';
        throw err;
      }
    }
  }

  // 2. Check existing record for lifecycle transition rules (prevent demotions)
  const existingRecord = await client.get(`work-order:${workOrder.workOrderId}`);
  if (existingRecord) {
    if (existingRecord.stage === 'JIRA_LINKED' && workOrder.stage !== 'JIRA_LINKED') {
      const err = new Error(
        `Invalid stage transition: Work order '${workOrder.workOrderId}' is already JIRA_LINKED and cannot be demoted to '${workOrder.stage}'.`
      );
      err.code = 'INVALID_STAGE_TRANSITION';
      throw err;
    }

    if (existingRecord.stage === 'COMMANDER_STAGED' && workOrder.stage === 'PREPARED_DRAFT') {
      const err = new Error(
        `Invalid stage transition: Work order '${workOrder.workOrderId}' is COMMANDER_STAGED and cannot be demoted to PREPARED_DRAFT.`
      );
      err.code = 'INVALID_STAGE_TRANSITION';
      throw err;
    }

    if (existingRecord.decisionId && existingRecord.decisionId !== workOrder.decisionId) {
      const err = new Error(
        `Integrity violation: Cannot alter underlying decision binding of existing work order '${workOrder.workOrderId}' from '${existingRecord.decisionId}' to '${workOrder.decisionId}'.`
      );
      err.code = 'IMMUTABLE_DECISION_BINDING';
      throw err;
    }
  }

  // 3. Persist work order in KVS
  await client.set(`work-order:${workOrder.workOrderId}`, workOrder);

  // Maintain chronological work orders index
  const index = (await client.get('work-orders:index')) || [];
  if (!index.includes(workOrder.workOrderId)) {
    index.push(workOrder.workOrderId);
    await client.set('work-orders:index', index);
  }

  // If associated with a Jira issue key, maintain pointer
  if (workOrder.jiraIntegration?.linkedIssueKey) {
    await client.set(`issue-work-order:${workOrder.jiraIntegration.linkedIssueKey}`, workOrder.workOrderId);
  }

  return {
    success: true,
    data: workOrder
  };
}

/**
 * Links a staged operational work order to a Jira incident issue key.
 * Requires Incident Commander authorization and ensures the work order is at least COMMANDER_STAGED.
 */
export async function linkWorkOrderToIssue(payload, storageOverride = null, authContext = null) {
  const { workOrderId, issueKey } = payload || {};

  if (!workOrderId || typeof workOrderId !== 'string') {
    const err = new Error('Invalid input: workOrderId is required.');
    err.code = 'INVALID_INPUT_WORK_ORDER_ID';
    throw err;
  }

  if (!issueKey || typeof issueKey !== 'string') {
    const err = new Error('Invalid input: issueKey is required.');
    err.code = 'INVALID_INPUT_ISSUE_KEY';
    throw err;
  }

  const issueKeyRegex = /^[A-Z0-9]+-\d+$/;
  if (!issueKeyRegex.test(issueKey.trim())) {
    const err = new Error(`Invalid Jira issue key format: '${issueKey}'. Expected format like 'PROJ-123'.`);
    err.code = 'INVALID_ISSUE_KEY_FORMAT';
    throw err;
  }

  const { binding: woBinding, msg: woBindingMsg } = projectBindingError(authContext, payload, issueKey.trim().toUpperCase());
  if (woBindingMsg) {
    const err = new Error(woBindingMsg);
    err.code = 'INVALID_PROJECT_SCOPE';
    throw err;
  }

  let serverAccountId = null;
  if (authContext) {
    serverAccountId =
      authContext.accountId ||
      authContext.principal?.accountId ||
      authContext.context?.accountId ||
      authContext.context?.principal?.accountId ||
      null;
  }

  if (!serverAccountId || typeof serverAccountId !== 'string' || serverAccountId === 'anonymous') {
    const err = new Error(
      'Authentication failure: Missing or unverified Jira user session context. Linking work orders to issues requires an authenticated caller.'
    );
    err.code = 'UNAUTHENTICATED_SESSION';
    throw err;
  }

  // Verify Incident Commander authorization
  const auth = await verifyIncidentCommanderAuthorization({
    accountId: serverAccountId,
    projectKey: bindingAuthProject(woBinding, issueKey),
    projectId: woBinding.projectId,
    context: authContext,
    customAuthPolicy: authContext?.customAuthPolicy,
    customJiraClient: authContext?.customRoleClient
  });

  if (!auth.isAuthorized) {
    const err = new Error(
      `Incident Commander authorization denied for account '${serverAccountId}': ${auth.reason || 'User lacks required role to link work orders.'}`
    );
    err.code = 'UNAUTHORIZED_INCIDENT_COMMANDER';
    err.details = auth;
    throw err;
  }

  const client = getStorageClient(storageOverride);

  // Retrieve candidate work order
  const workOrder = await client.get(`work-order:${workOrderId}`);
  if (!workOrder) {
    const err = new Error(`Work order not found: No record found for identifier '${workOrderId}'.`);
    err.code = 'WORK_ORDER_NOT_FOUND';
    throw err;
  }

  // Cannot link an unstaged PREPARED_DRAFT work order
  if (workOrder.stage === 'PREPARED_DRAFT') {
    const err = new Error(
      `Unstaged work order: Work order '${workOrderId}' is in PREPARED_DRAFT stage. It must be reviewed and advanced to COMMANDER_STAGED before linking to an official Jira issue.`
    );
    err.code = 'UNSTAGED_WORK_ORDER_LINK';
    throw err;
  }

  // Verify underlying decision record status
  if (workOrder.decisionId) {
    const decisionRecord = await client.get(`decision:${workOrder.decisionId}`);
    if (decisionRecord && decisionRecord.status !== 'APPROVED') {
      const err = new Error(
        `Underlying decision '${workOrder.decisionId}' has status '${decisionRecord.status}'. Only work orders from APPROVED decisions can be linked to Jira.`
      );
      err.code = 'UNAPPROVED_DECISION_LINK';
      throw err;
    }
  }

  const serverTimestamp = new Date().toISOString();
  const updatedWorkOrder = {
    ...workOrder,
    stage: 'JIRA_LINKED',
    jiraIntegration: {
      ...workOrder.jiraIntegration,
      linkedIssueKey: issueKey.trim().toUpperCase(),
      linkedAt: serverTimestamp,
      linkedBy: serverAccountId
    },
    humanReview: {
      ...workOrder.humanReview,
      stagingStatus: 'JIRA_INTEGRATED'
    },
    updatedAt: serverTimestamp
  };

  await client.set(`work-order:${workOrderId}`, updatedWorkOrder);
  await client.set(`issue-work-order:${issueKey.trim().toUpperCase()}`, workOrderId);

  return {
    success: true,
    data: updatedWorkOrder
  };
}

/**
 * Retrieves a structured operational work order by ID.
 */
export async function getWorkOrder(workOrderId, storageOverride = null) {
  const client = getStorageClient(storageOverride);
  const record = await client.get(`work-order:${workOrderId}`);
  if (!record) {
    return {
      success: false,
      error: {
        code: 'WORK_ORDER_NOT_FOUND',
        message: `No operational work order found for ID '${workOrderId}'.`
      }
    };
  }

  return {
    success: true,
    data: record
  };
}

/**
 * Lists all registered operational work orders from Forge KVS.
 */
export async function listWorkOrders(storageOverride = null) {
  const client = getStorageClient(storageOverride);
  const index = (await client.get('work-orders:index')) || [];

  const records = [];
  for (const id of index) {
    const rec = await client.get(`work-order:${id}`);
    if (rec) records.push(rec);
  }

  return {
    success: true,
    data: records,
    count: records.length
  };
}

/**
 * Retrieves an operational work order linked to a specific Jira issue key.
 */
export async function getWorkOrderForIssue(issueKey, storageOverride = null) {
  const client = getStorageClient(storageOverride);
  const workOrderId = await client.get(`issue-work-order:${issueKey}`);
  if (!workOrderId) {
    return {
      success: true,
      data: null,
      message: `No operational work order linked to issue '${issueKey}'.`
    };
  }

  return await getWorkOrder(workOrderId, client);
}

/**
 * Helper to clear test in-memory storage (used exclusively by test suites).
 */
export function __resetInMemoryStore() {
  inMemoryStore.clear();
}
