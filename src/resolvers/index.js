import ResolverModule from '@forge/resolver';
import { assertProjectBinding, normalizeProjectKey, projectKeyFromIssueKey, resolveReadProjectScope, verifyProjectReadAccess, resolveTrustedProject } from './projectContext.js';
import { verifyIncidentCommanderAuthorization } from './authPolicy.js';
import {
  recordDecision,
  getDecision,
  getDecisionForIssue,
  linkDecisionToIssue,
  listDecisions,
  validateDecisionPayload,
  saveWorkOrder,
  linkWorkOrderToIssue,
  getWorkOrder,
  listWorkOrders,
  getWorkOrderForIssue,
  getStorageClient,
  __resetInMemoryStore
} from './decisionStorage.js';
import {
  createDispatchTicket,
  buildDispatchAdfDescription
} from './jsmDispatcher.js';
import {
  resolveDispatchLocation,
  validateAndReconcileLocation,
  latLonToProjected,
  projectedToLatLon,
  AUTHORITATIVE_INTERVENTION_LOCATIONS,
  CATCHMENT_BOUNDS
} from './coordinates.js';
import {
  validateSimulationRunPayload,
  validateDecisionPhysicalMetrics,
  computeCanonicalScenarioHash,
  validateSimulationRecordIntegrity,
  isRecordStale,
  DEFAULT_STALENESS_THRESHOLD_MS,
  SIMULATION_RUN_KEY,
  INTERVENTIONS_EVAL_KEY,
  simulationSnapshotKey,
  interventionEvaluationKey,
  getSimulationRunKey,
  getInterventionsEvalKey
} from './simulationValidation.js';
import {
  buildRovoEngineeringExplanation
} from './rovoExplanation.js';
import {
  queryTeamworkGraph,
  queryFacilityDrainageDependencies,
  fetchTeamworkGraphContext,
  fetchRelatedContext,
  AUTHORITATIVE_GRAPH_NODES,
  AUTHORITATIVE_GRAPH_EDGES
} from './teamworkGraph.js';
import { publishAuditToConfluence } from './confluenceAudit.js';
import { getGovernanceSettings, saveGovernanceSettings, getSiteReadiness, createSampleFloodIncident } from './governanceSettings.js';
import { handleIssueCreatedTrigger, proactiveTriggerHandler, isFloodIncidentText } from './proactiveTrigger.js';
import { executeWhatIfSimulation } from './simulationHelper.js';
import {
  getCrewRoster,
  saveCrewRoster,
  getMyDeploymentStatus,
  recommendCrewForPlan,
  getAssignableUsersWithWorkload,
  getProjectComponents,
  resolveNativeJiraRoutingForPlan,
  CREW_SPECIALTIES
} from './crewRoster.js';
import {
  recordMissionOutcome,
  getMissionOutcome
} from './afterActionLog.js';

export {
  recordDecision,
  getDecision,
  getDecisionForIssue,
  linkDecisionToIssue,
  listDecisions,
  validateDecisionPayload,
  saveWorkOrder,
  linkWorkOrderToIssue,
  getWorkOrder,
  listWorkOrders,
  getWorkOrderForIssue,
  getStorageClient,
  __resetInMemoryStore,
  getCrewRoster,
  saveCrewRoster,
  getMyDeploymentStatus,
  recommendCrewForPlan,
  getAssignableUsersWithWorkload,
  CREW_SPECIALTIES,
  recordMissionOutcome,
  getMissionOutcome,
  createDispatchTicket,
  buildDispatchAdfDescription,
  resolveDispatchLocation,
  validateAndReconcileLocation,
  latLonToProjected,
  projectedToLatLon,
  AUTHORITATIVE_INTERVENTION_LOCATIONS,
  CATCHMENT_BOUNDS,
  validateSimulationRunPayload,
  validateDecisionPhysicalMetrics,
  computeCanonicalScenarioHash,
  validateSimulationRecordIntegrity,
  isRecordStale,
  DEFAULT_STALENESS_THRESHOLD_MS,
  SIMULATION_RUN_KEY,
  INTERVENTIONS_EVAL_KEY,
  simulationSnapshotKey,
  interventionEvaluationKey,
  buildRovoEngineeringExplanation,
  queryTeamworkGraph,
  queryFacilityDrainageDependencies,
  fetchTeamworkGraphContext, fetchRelatedContext,
  AUTHORITATIVE_GRAPH_NODES,
  AUTHORITATIVE_GRAPH_EDGES,
  publishAuditToConfluence,
  getGovernanceSettings, saveGovernanceSettings, createSampleFloodIncident,
  handleIssueCreatedTrigger, proactiveTriggerHandler, isFloodIncidentText
};

function resolveResolverConstructor(mod) {
  if (typeof mod === 'function') return mod;
  if (typeof mod?.default === 'function') return mod.default;
  if (typeof mod?.Resolver === 'function') return mod.Resolver;
  if (typeof mod?.default?.default === 'function') return mod.default.default;
  return mod;
}

const Resolver = resolveResolverConstructor(ResolverModule);
const resolver = new Resolver();

/**
 * Persists the latest real simulation run summary into Forge KVS.
 * Enforces strict schema validation, server-side canonical scenario hashing,
 * and authenticated session caller verification (without requiring incident commander approval).
 */
export async function saveSimulationRun(summary, storageOverride = null, authContext = null, projectKey = null) {
  // 1. Caller Session Authentication Guard
  const serverAccountId =
    authContext?.accountId ||
    authContext?.principal?.accountId ||
    authContext?.context?.accountId ||
    authContext?.context?.principal?.accountId;

  const isTestEnv = process.env.NODE_ENV === 'test' || Boolean(authContext?.isTestEnvironment);
  const effectiveAccountId = serverAccountId || (isTestEnv ? 'test-session-user' : null);

  if (!effectiveAccountId || effectiveAccountId === 'anonymous') {
    const err = new Error(
      'Authentication failure: Missing or unverified Jira user session. Caller must be an authenticated project user to persist simulation telemetry.'
    );
    err.code = 'UNAUTHENTICATED_SESSION';
    throw err;
  }

  // 2. Strict Payload Schema Validation & Size Limits
  validateSimulationRunPayload(summary);

  // 3. Server-side Canonical Scenario Hash Computation
  const { canonicalScenario, scenarioHash, scenarioHashVersion } = computeCanonicalScenarioHash(summary);

  // If client provided a scenarioHash, assert consistency with server-computed hash
  if (summary.scenarioHash && summary.scenarioHash !== scenarioHash) {
    const err = new Error(
      `Scenario integrity failure: Client-provided scenarioHash ('${summary.scenarioHash}') does not match authoritative server-computed hash ('${scenarioHash}').`
    );
    err.code = 'SCENARIO_HASH_MISMATCH';
    throw err;
  }

  const scopedProjectKey = normalizeProjectKey(projectKey) || resolveTrustedProject(authContext).projectKey;
  const runKey = scopedProjectKey ? getSimulationRunKey(scopedProjectKey) : SIMULATION_RUN_KEY;
  
  const client = getStorageClient(storageOverride);
  const record = {
    ...summary,
    scenarioHash,
    scenarioHashVersion,
    canonicalScenario,
    savedByAccountId: effectiveAccountId,
    savedAt: new Date().toISOString(),
    schemaVersion: '1.1.0',
    snapshotValidation: 'bounds-v1',
    projectKey: scopedProjectKey || null
  };

  await client.set(runKey, record);
  await client.set(simulationSnapshotKey(scenarioHash), record);
  console.info('[DELTA] saveSimulationRun', { status: 'COMPLETED_RUN', stormId: record.stormId, projectKey: scopedProjectKey });
  return { success: true, data: record };
}

export function normalizeSimulationSnapshot(snapshot = {}) {
  const stormId = String(snapshot.profileId || snapshot.stormId || 'simulation-snapshot')
    .replace(/[^A-Za-z0-9_-]/g, '-').slice(0, 64);
  const currentStorageM3 = snapshot.currentStorageM3 ?? 0;
  const totalDrainedM3 = snapshot.totalDrainedM3 ?? snapshot.cumulativeDrainageM3 ?? 0;
  const totalWaterVolumeM3 = snapshot.totalWaterVolumeM3 ?? currentStorageM3 + totalDrainedM3;
  return {
    sector: snapshot.sector || 'Boston Longwood Medical Area & Muddy River Catchment (EPSG:26986)',
    stormId,
    stormLabel: `Simulation snapshot (${stormId})`,
    elapsedSimulationSeconds: snapshot.elapsedSeconds ?? snapshot.elapsedSimulationSeconds ?? 0,
    totalWaterVolumeM3,
    totalDrainedM3,
    currentStorageM3,
    initialStorageM3: snapshot.initialStorageM3,
    cumulativeInfiltrationM3: snapshot.cumulativeInfiltrationM3,
    cumulativeBoundaryOutflowM3: snapshot.cumulativeBoundaryOutflowM3,
    massBalanceErrorM3: snapshot.massBalanceErrorM3,
    maxWaterDepthM: snapshot.peakDepthM ?? snapshot.maxWaterDepthM ?? 0,
    impassableRoadsCount: snapshot.impassableRoadsCount ?? 0,
    atRiskFacilities: Array.isArray(snapshot.atRiskFacilities) ? snapshot.atRiskFacilities : [],
    activeDisruptionIds: Array.isArray(snapshot.activeDisruptionIds) ? snapshot.activeDisruptionIds : [],
    stormDepthMm: snapshot.stormDepthMm,
    durationHours: snapshot.durationHours,
    cellResolutionM: snapshot.cellResolutionM,
    gridDimensions: snapshot.gridDimensions,
    infiltrationRateMmPerHour: snapshot.infiltrationRateMmPerHour,
    manningN: snapshot.manningN,
    snapshotTimestamp: snapshot.timestamp || null,
    source: 'saveSimulationSnapshot'
  };
}

export async function saveSimulationSnapshot(snapshot, storageOverride = null, authContext = null, projectKey = null) {
  return await saveSimulationRun(normalizeSimulationSnapshot(snapshot || {}), storageOverride, authContext, projectKey);
}

/**
 * Retrieves the latest real simulation run summary.
 * Returns explicit structured statuses:
 * - NO_RUN: No record in KVS.
 * - MALFORMED_RUN: Corrupted, partial, or empty {} record.
 * - STALE_RUN: Valid record exceeding the staleness threshold.
 * - COMPLETED_RUN: Fresh, valid simulation telemetry.
 */
function formatSimulationStatusResponse(run, maxAgeMs) {
  // 1. Absent record
  if (!run) {
    return {
      success: true,
      status: 'NO_RUN',
      message: 'No saved run. Open DELTA Engine -> Compare Plans first.',
      fallbackAction: 'simulate-what-if',
      fallbackHint: 'You may call simulate-what-if (rainfallScale: 1.0, blockagePercentage: 100) for an immediate live 10-minute 2D screening burst, and disclose it is a screening burst rather than a saved full-storm run.'
    };
  }

  // 2. Malformed record check (reject empty {}, partial fields, invalid types)
  if (!validateSimulationRecordIntegrity(run)) {
    return {
      success: true,
      status: 'MALFORMED_RUN',
      message: 'Stored simulation run record is malformed, partial, or missing required metrics. Run a fresh simulation in the DELTA Engine UI.'
    };
  }

  // 3. Stale record check
  const savedTimestamp = Date.parse(run.savedAt);
  const ageMs = Date.now() - savedTimestamp;
  const ageHours = Math.round((ageMs / (3600 * 1000)) * 10) / 10;

  if (ageMs > maxAgeMs) {
    return {
      success: true,
      status: 'STALE_RUN',
      ageHours,
      savedAt: run.savedAt,
      message: `Stored simulation run is stale (${ageHours} hours old, threshold: ${Math.round(maxAgeMs / 3600000)}h). Run a fresh simulation for real-time situational awareness.`,
      data: run
    };
  }

  // 4. Completed fresh run
  return {
    success: true,
    status: 'COMPLETED_RUN',
    ageHours,
    data: run
  };
}

export async function getSimulationStatus(storageOverride = null, maxAgeMs = DEFAULT_STALENESS_THRESHOLD_MS, projectKey = null, contextTrustLevel = 'unknown') {
  const scopedProjectKey = normalizeProjectKey(projectKey) || null;
  const client = getStorageClient(storageOverride);
  
  // When a project key is explicitly requested and context is trusted, ONLY use project-scoped key
  if (scopedProjectKey && contextTrustLevel === 'trusted') {
    const scopedRunKey = getSimulationRunKey(scopedProjectKey);
    const run = await client.get(scopedRunKey);
    return formatSimulationStatusResponse(run, maxAgeMs);
  }
  
  // For backwards compatibility, use global key when no project key is specified
  const run = await client.get(SIMULATION_RUN_KEY);
  return formatSimulationStatusResponse(run, maxAgeMs);
}

/**
 * Persists the multi-scenario differential interventions evaluation into Forge KVS.
 * Enforces session authentication and structured validation.
 */
export async function saveInterventionsEvaluation(evaluation = null, storageOverride = null, authContext = null, projectKey = null) {
  if (!evaluation) {
    return {
      success: false,
      status: 'DORMANT_NEEDS_PHASE_3',
      message: 'saveInterventionsEvaluation is dormant without an active Phase 3 evaluation payload.'
    };
  }

  // 1. Caller Session Authentication Guard
  const serverAccountId =
    authContext?.accountId ||
    authContext?.principal?.accountId ||
    authContext?.context?.accountId ||
    authContext?.context?.principal?.accountId;

  const isTestEnv = process.env.NODE_ENV === 'test' || Boolean(authContext?.isTestEnvironment);
  const effectiveAccountId = serverAccountId || (isTestEnv ? 'test-session-user' : null);

  if (!effectiveAccountId || effectiveAccountId === 'anonymous') {
    const err = new Error(
      'Authentication failure: Missing or unverified Jira user session. Caller must be an authenticated project user to persist intervention evaluations.'
    );
    err.code = 'UNAUTHENTICATED_SESSION';
    throw err;
  }

  if (!evaluation || typeof evaluation !== 'object' || Array.isArray(evaluation)) {
    const err = new Error('Invalid evaluation payload: payload must be a non-null object');
    err.code = 'INVALID_EVALUATION_PAYLOAD';
    throw err;
  }

  if (!evaluation.differentials || typeof evaluation.differentials !== 'object') {
    const err = new Error('Invalid evaluation payload: missing differentials object');
    err.code = 'INVALID_EVALUATION_PAYLOAD';
    throw err;
  }

  if (evaluation.baseline) {
    validateDecisionPhysicalMetrics({ baselineMetrics: evaluation.baseline });
  }
  for (const [planId, metricsKey] of [
    ['plan-alpha', 'planAlpha'],
    ['plan-beta', 'planBeta'],
    ['plan-gamma', 'planGamma'],
    ['plan-custom', 'planCustom']
  ]) {
    if (evaluation[metricsKey]) {
      validateDecisionPhysicalMetrics({ interventionMetrics: evaluation[metricsKey] });
    }
    if (evaluation.differentials[planId]) {
      validateDecisionPhysicalMetrics({ differentialMetrics: evaluation.differentials[planId] });
    }
  }

  let scenarioHash = evaluation.scenarioHash;
  if (evaluation.canonicalScenario) {
    const computed = computeCanonicalScenarioHash(evaluation.canonicalScenario);
    if (scenarioHash && scenarioHash !== computed.scenarioHash) {
      const err = new Error('Evaluation scenarioHash does not match the canonical scenario.');
      err.code = 'SCENARIO_HASH_MISMATCH';
      throw err;
    }
    scenarioHash = computed.scenarioHash;
  } else if (scenarioHash) {
    const err = new Error('Evaluation scenarioHash cannot be stored without canonicalScenario inputs.');
    err.code = 'INVALID_EVALUATION_PAYLOAD';
    throw err;
  }
  if (scenarioHash !== undefined && (typeof scenarioHash !== 'string' || !scenarioHash.trim())) {
    const err = new Error('Evaluation scenarioHash must be a non-empty string when supplied.');
    err.code = 'INVALID_EVALUATION_PAYLOAD';
    throw err;
  }

  const scopedProjectKey = normalizeProjectKey(projectKey) || resolveTrustedProject(authContext).projectKey;
  const evalKey = scopedProjectKey ? getInterventionsEvalKey(scopedProjectKey) : INTERVENTIONS_EVAL_KEY;
  
  const client = getStorageClient(storageOverride);
  const record = {
    ...evaluation,
    ...(scenarioHash ? { scenarioHash } : {}),
    savedByAccountId: effectiveAccountId,
    savedAt: new Date().toISOString(),
    snapshotValidation: 'bounds-v1',
    schemaVersion: '1.0.0',
    projectKey: scopedProjectKey || null
  };

  await client.set(evalKey, record);
  if (scenarioHash) await client.set(interventionEvaluationKey(scenarioHash), record);
  return { success: true, data: record };
}

/**
 * Retrieves candidate interventions evaluated against the baseline storm.
 * Returns { success: true, status: 'NO_RUN' } if multi-plan evaluation
 * has not been executed yet (Truth Gate).
 * When present, includes deterministic Rovo engineering explanations.
 */
export async function evaluateInterventions(storageOverride = null, projectKey = null, contextTrustLevel = 'unknown') {
  const scopedProjectKey = normalizeProjectKey(projectKey) || null;
  const client = getStorageClient(storageOverride);
  
  // When a project key is explicitly requested and context is trusted, ONLY use project-scoped key
  if (scopedProjectKey && contextTrustLevel === 'trusted') {
    const scopedEvalKey = getInterventionsEvalKey(scopedProjectKey);
    const evalData = await client.get(scopedEvalKey);
    if (evalData) {
      const rovoExplanation = buildRovoEngineeringExplanation(evalData);
      return {
        success: true,
        status: 'COMPLETED_EVALUATION',
        data: evalData,
        rovoExplanation
      };
    }
    // Return NO_RUN when project-scoped data not found
    return {
      success: true,
      status: 'NO_RUN',
      message: 'No saved run. Open DELTA Engine -> Compare Plans first.',
      fallbackAction: 'simulate-what-if',
      fallbackHint: 'You may call simulate-what-if (rainfallScale: 1.0, blockagePercentage: 100) for an immediate live 10-minute 2D screening burst, and disclose it is a screening burst rather than a saved full-storm run.'
    };
  }
  
  // For backwards compatibility, use global key when no project key is specified
  const evalData = await client.get(INTERVENTIONS_EVAL_KEY);
  if (!evalData) {
    return {
      success: true,
      status: 'NO_RUN',
      message: 'No saved run. Open DELTA Engine -> Compare Plans first.',
      fallbackAction: 'simulate-what-if',
      fallbackHint: 'You may call simulate-what-if (rainfallScale: 1.0, blockagePercentage: 100) for an immediate live 10-minute 2D screening burst, and disclose it is a screening burst rather than a saved full-storm run.'
    };
  }

  const rovoExplanation = buildRovoEngineeringExplanation(evalData);
  return {
    success: true,
    status: 'COMPLETED_EVALUATION',
    data: evalData,
    rovoExplanation
  };
}

// Register for Custom UI bridge calls (camelCase and kebab-case)
function resolveTrustedCustomUiScope(req) {
  const projectKey = resolveTrustedProject(req?.context).projectKey;
  return { projectKey, trustLevel: projectKey ? 'trusted' : 'unknown' };
}

resolver.define('getSimulationStatus', async (req) => {
  const { projectKey, trustLevel } = resolveTrustedCustomUiScope(req);
  return await getSimulationStatus(null, DEFAULT_STALENESS_THRESHOLD_MS, projectKey, trustLevel);
});
resolver.define('get-simulation-status', async (req) => {
  const { projectKey, trustLevel } = resolveTrustedCustomUiScope(req);
  return await getSimulationStatus(null, DEFAULT_STALENESS_THRESHOLD_MS, projectKey, trustLevel);
});
resolver.define('evaluateInterventions', async (req) => {
  const { projectKey, trustLevel } = resolveTrustedCustomUiScope(req);
  return await evaluateInterventions(null, projectKey, trustLevel);
});
resolver.define('evaluate-interventions', async (req) => {
  const { projectKey, trustLevel } = resolveTrustedCustomUiScope(req);
  return await evaluateInterventions(null, projectKey, trustLevel);
});
resolver.define('saveSimulationRun', async (req) => await saveSimulationRun(req?.payload || req, null, req?.context, resolveTrustedProject(req?.context).projectKey));
resolver.define('saveSimulationSnapshot', async (req) => await saveSimulationSnapshot(req?.payload || req, null, req?.context, resolveTrustedProject(req?.context).projectKey));
resolver.define('saveInterventionsEvaluation', async (req) => await saveInterventionsEvaluation(req?.payload || req, null, req?.context, resolveTrustedProject(req?.context).projectKey));

// Decision Record KVS operations (Custom UI Bridge)
resolver.define('recordDecision', async (req) => {
  try {
    const payload = req?.payload || req;
    const result = await recordDecision(payload, null, req?.context);
    console.info('[DELTA] recordDecision', { projectKey: result?.data?.projectKey || null, status: result?.data?.status || null, success: result?.success === true });
    return result;
  } catch (err) {
    return {
      success: false,
      error: {
        code: err.code || 'RECORD_DECISION_FAILED',
        message: err.message,
        details: err.details
      }
    };
  }
});

resolver.define('getDecision', async (req) => {
  const decisionId = req?.payload?.decisionId || req?.payload || req?.decisionId;
  return await getDecision(decisionId);
});

resolver.define('listDecisions', async (req) => {
  const result = await listDecisions();
  const projectKey = resolveTrustedProject(req?.context).projectKey;
  if (!projectKey) return result;
  const records = result.data.filter((decision) => decisionMatchesProjectScope(decision, projectKey));
  return { ...result, data: records, count: records.length };
});

resolver.define('getDecisionForIssue', async (req) => {
  const issueKey = req?.payload?.issueKey || req?.payload || req?.issueKey;
  return await getDecisionForIssue(issueKey);
});

resolver.define('linkDecisionToIssue', async (req) => {
  try {
    const payload = req?.payload || req;
    return await linkDecisionToIssue(payload, null, req?.context);
  } catch (err) {
    return {
      success: false,
      error: {
        code: err.code || 'LINK_DECISION_FAILED',
        message: err.message,
        details: err.details
      }
    };
  }
});

// Staged Operational Work Order Operations (Custom UI Bridge)
resolver.define('saveWorkOrder', async (req) => {
  try {
    const workOrder = req?.payload?.workOrder || req?.payload || req;
    return await saveWorkOrder(workOrder, null, req?.context);
  } catch (err) {
    return {
      success: false,
      error: {
        code: err.code || 'SAVE_WORK_ORDER_FAILED',
        message: err.message
      }
    };
  }
});

resolver.define('getWorkOrder', async (req) => {
  const workOrderId = req?.payload?.workOrderId || req?.payload || req?.workOrderId;
  return await getWorkOrder(workOrderId);
});

function workOrderMatchesProjectScope(workOrder, projectKey) {
  if (!projectKey) return true;
  const issueKey = workOrder?.jiraIntegration?.linkedIssueKey || workOrder?.linkedIssueKey || workOrder?.dispatchedIssueKey;
  const recordProjectKey = normalizeProjectKey(workOrder?.projectKey || workOrder?.jiraIntegration?.projectKey) ||
    projectKeyFromIssueKey(issueKey);
  if (!recordProjectKey) return false;
  return !assertProjectBinding({
    trustedProjectKey: projectKey,
    candidateProjectKey: workOrder?.projectKey || workOrder?.jiraIntegration?.projectKey,
    candidateIssueKey: issueKey
  });
}

resolver.define('listWorkOrders', async (req) => {
  const result = await listWorkOrders();
  const projectKey = resolveTrustedProject(req?.context).projectKey;
  if (!projectKey) return result;
  const records = result.data.filter((workOrder) => workOrderMatchesProjectScope(workOrder, projectKey));
  return { ...result, data: records, count: records.length };
});

resolver.define('getWorkOrderForIssue', async (req) => {
  const issueKey = req?.payload?.issueKey || req?.payload || req?.issueKey;
  return await getWorkOrderForIssue(issueKey);
});

resolver.define('linkWorkOrderToIssue', async (req) => {
  try {
    const payload = req?.payload || req;
    return await linkWorkOrderToIssue(payload, null, req?.context);
  } catch (err) {
    return {
      success: false,
      error: {
        code: err.code || 'LINK_WORK_ORDER_FAILED',
        message: err.message,
        details: err.details
      }
    };
  }
});

// JSM Field Dispatch Ticket Creation (Custom UI Bridge)
resolver.define('createDispatchTicket', async (req) => {
  const payload = req?.payload || req;
  const result = await createDispatchTicket(payload, {
    caller: req?.context?.accountId || req?.context?.principal?.accountId,
    context: req?.context
  });
  console.info('[DELTA] createDispatchTicket', { projectKey: result?.projectKey || null, status: result?.status || null, issueKey: result?.issueKey || null });
  return result;
});

resolver.define('dispatchFieldTeam', async (req) => {
  const payload = req?.payload || req;
  return await createDispatchTicket(payload, {
    caller: req?.context?.accountId || req?.context?.principal?.accountId,
    context: req?.context
  });
});

// Teamwork Graph Query operations (Custom UI Bridge & Backend)
resolver.define('queryTeamworkGraph', async (req) => {
  const result = await queryTeamworkGraph(req?.payload?.filterType || req?.filterType, { context: req?.context });
  console.info('[DELTA] queryTeamworkGraph', { projectKey: result?.projectKey || null, liveStatus: result?.liveStatus || null, nodeCount: result?.nodes?.length ?? 0 });
  return result;
});
resolver.define('queryFacilityDrainageDependencies', async (req) => await queryFacilityDrainageDependencies(req?.payload?.facilityId || req?.facilityId, { context: req?.context }));
resolver.define('queryRelatedContext', async (req) => { const projectKey = req?.context?.extension?.project?.key || null; const twg = await fetchTeamworkGraphContext({ context: req?.context }); const rel = await fetchRelatedContext(projectKey, { context: req?.context }); return { success: true, nodes: [...twg.nodes, ...rel.nodes], liveStatus: `${twg.liveStatus}+${rel.liveStatus}` }; });
resolver.define('publishAuditToConfluence', async (req) => {
  const result = await publishAuditToConfluence(req?.payload || req, { context: req?.context });
  console.info('[DELTA] publishAuditToConfluence', { spaceKey: result?.spaceKey || null, success: result?.success === true, pageId: result?.pageId || null });
  return result;
});

resolver.define('getGovernanceSettings', async () => await getGovernanceSettings());
resolver.define('saveGovernanceSettings', async (req) => {
  const authContext = req?.context || null;
  const accountId = authContext?.accountId || authContext?.principal?.accountId || null;
  const trusted = resolveTrustedProject(authContext);
  const auth = await verifyIncidentCommanderAuthorization({
    accountId,
    projectKey: trusted.projectKey,
    projectId: trusted.projectId,
    context: authContext
  });
  if (!auth.isAuthorized) {
    return {
      success: false,
      error: {
        code: 'UNAUTHORIZED_INCIDENT_COMMANDER',
        message: auth.reason || 'Incident Commander or Administrator authorization is required to update governance settings.'
      }
    };
  }
  return await saveGovernanceSettings(req?.payload || req);
});
resolver.define('getSiteReadiness', async (req) => await getSiteReadiness({ context: req?.context }));
resolver.define('createSampleFloodIncident', async (req) => await createSampleFloodIncident(req?.payload || req, { context: req?.context }));
resolver.define('getSimulationSnapshotForPanel', async (req) => {
  const contextProjectKey = resolveTrustedProject(req?.context).projectKey;
  const contextIssueKey = req?.context?.extension?.issue?.key;
  const requestedIssueKey = req?.payload?.issueKey;
  const issueKey = contextIssueKey || requestedIssueKey;
  const issueProjectKey = projectKeyFromIssueKey(issueKey);
  const scopeMismatch = assertProjectBinding({
    trustedProjectKey: contextProjectKey,
    candidateIssueKey: requestedIssueKey
  });
  if (scopeMismatch) {
    return { success: false, error: { code: 'INVALID_PROJECT_SCOPE', message: scopeMismatch } };
  }

  const projectKey = contextProjectKey || issueProjectKey;
  if (!contextProjectKey && projectKey) {
    const access = await verifyProjectReadAccess(projectKey);
    if (!access.allowed) {
      return {
        success: false,
        error: {
          code: 'PROJECT_READ_FORBIDDEN',
          message: `Caller does not have Jira read access to project '${projectKey}'.`
        }
      };
    }
  }
  const trustLevel = projectKey ? 'trusted' : 'unknown';
  const s = await getSimulationStatus(null, DEFAULT_STALENESS_THRESHOLD_MS, projectKey, trustLevel);
  const e = await evaluateInterventions(null, projectKey, trustLevel);
  return { success: true, simulation: s, evaluation: e };
});
resolver.define('getCrewRoster', async (req) => await getCrewRoster(resolveTrustedProject(req?.context).projectKey, null, req?.context));
resolver.define('saveCrewRoster', async (req) => await saveCrewRoster(req?.payload || req, resolveTrustedProject(req?.context).projectKey, null, req?.context));
resolver.define('getAssignableUsersWithWorkload', async (req) => await getAssignableUsersWithWorkload(resolveTrustedProject(req?.context).projectKey, req?.context));
resolver.define('getNativeJiraRouting', async (req) => {
  const projectKey = resolveTrustedProject(req?.context).projectKey;
  const planId = req?.payload?.planId || req?.planId || 'plan-beta';
  const commanderAccountId = req?.context?.accountId || null;
  const [compRes, usersRes] = await Promise.all([
    getProjectComponents(projectKey, req?.context),
    getAssignableUsersWithWorkload(projectKey, req?.context)
  ]);
  const components = compRes?.success ? compRes.data : [];
  const usersWithWorkload = usersRes?.success ? usersRes.data : [];
  return {
    success: true,
    data: {
      currentUserAccountId: commanderAccountId,
      components,
      usersWithWorkload,
      routing: resolveNativeJiraRoutingForPlan(planId, projectKey, { components, usersWithWorkload, commanderAccountId })
    }
  };
});
resolver.define('recordMissionOutcome', async (req) => await recordMissionOutcome(req?.payload || req, null, req?.context));
resolver.define('getMissionOutcome', async (req) => await getMissionOutcome(req?.payload?.workOrderId || req?.workOrderId, null));

const customUiHandler = resolver.getDefinitions();

/**
 * Universal Handler supporting both:
 * 1. Custom UI Bridge invocations (via @forge/bridge invoke())
 * 2. Rovo Agent Action invocations (via rovo:action modules in manifest.yml)
 */
function projectScopeDenied(message) {
  return { success: false, error: { code: 'PROJECT_SCOPE_DENIED', message } };
}

function projectKeyRequired() {
  return {
    success: false,
    error: {
      code: 'PROJECT_KEY_REQUIRED',
      message: 'Include a Jira project key (for example, PLAT) or issue key in the request, or run this action from a Jira project context.'
    }
  };
}

async function authorizeRovoRead(payload, context, dependencies) {
  const scope = resolveReadProjectScope({ context, authContext: context, payload });
  if (scope.denied) return { error: projectScopeDenied(scope.message) };
  if (!scope.projectKey) return { error: projectKeyRequired() };
  
  const access = await verifyProjectReadAccess(scope.projectKey, { asUserClient: dependencies.asUserClient });
  if (!access.allowed) {
    return { error: projectScopeDenied(`Caller does not have Jira read access to project '${scope.projectKey}'.`) };
  }
  
  // Authorization passed, so context is trusted for this project key
  return { projectKey: scope.projectKey, contextTrustLevel: 'trusted' };
}

function decisionMatchesProjectScope(decision, projectKey) {
  if (!projectKey) return true;
  const recordProjectKey = normalizeProjectKey(decision?.projectKey) ||
    projectKeyFromIssueKey(decision?.linkedIssueKey) ||
    projectKeyFromIssueKey(decision?.dispatchedIssueKey);
  if (!recordProjectKey) return false;
  return !assertProjectBinding({
    trustedProjectKey: projectKey,
    candidateProjectKey: decision?.projectKey,
    candidateIssueKey: decision?.linkedIssueKey || decision?.dispatchedIssueKey
  });
}

export async function handler(event, context, dependencies = {}) {
  // Case A: Custom UI bridge call
  if (event?.call && event.call.functionKey) {
    return await customUiHandler(event, context);
  }

  // Case B: Rovo Action or direct backend call
  const actionKey = event?.action?.key || event?.actionKey || event?.key ||
    event?.payload?.actionKey || event?.payload?.action?.key || event?.payload?.key ||
    context?.moduleKey || event?.context?.moduleKey || event?.moduleKey || 'unknown';
  console.info('[DELTA] handler', {
    actionKey,
    eventKeys: Object.keys(event || {}),
    payloadKeys: Object.keys(event?.payload || {}),
    contextKeys: Object.keys(event?.context || {}),
    ctxPayloadKeys: Object.keys(event?.context?.payload || event?.context?.inputs || {}),
    moduleKey: context?.moduleKey || event?.context?.moduleKey || null
  });
  // Forge Rovo/MCP inputs arrive as top-level event fields (e.g. event.decisionId), not under payload.
  const { context: _ctx, orgId: _orgId, contextToken: _token, call: _call, action: _action, ...eventInputs } = event || {};
  const payload = { ...eventInputs, ...(event?.payload?.inputs || event?.payload || {}) };
  const eventContext = event?.context || null;
  const effectiveContext = context || eventContext
    ? {
        ...(eventContext || {}),
        ...(context || {}),
        extension: {
          ...(eventContext?.extension || {}),
          ...(context?.extension || {})
        }
      }
    : null;

  switch (actionKey) {
    case 'get-simulation-status':
    case 'getSimulationStatus': {
      const scope = await authorizeRovoRead(payload, effectiveContext, dependencies);
      if (scope.error) return scope.error;
      return await getSimulationStatus(dependencies.storageOverride || null, DEFAULT_STALENESS_THRESHOLD_MS, scope.projectKey, scope.contextTrustLevel);
    }

    case 'evaluate-interventions':
    case 'evaluateInterventions': {
      const scope = await authorizeRovoRead(payload, effectiveContext, dependencies);
      if (scope.error) return scope.error;
      return await evaluateInterventions(dependencies.storageOverride || null, scope.projectKey, scope.contextTrustLevel);
    }

    case 'save-simulation-run':
    case 'saveSimulationRun': {
      const scope = await authorizeRovoRead(payload, effectiveContext, dependencies);
      if (scope.error) return scope.error;
      return await saveSimulationRun(payload, null, effectiveContext, scope.projectKey);
    }

    case 'save-simulation-snapshot':
    case 'saveSimulationSnapshot': {
      const scope = await authorizeRovoRead(payload, effectiveContext, dependencies);
      if (scope.error) return scope.error;
      return await saveSimulationSnapshot(payload, null, effectiveContext, scope.projectKey);
    }

    case 'get-decision-record':
    case 'getDecisionRecord':
    case 'getDecision': {
      const scope = await authorizeRovoRead(payload, effectiveContext, dependencies);
      if (scope.error) return scope.error;
      const result = await getDecision(payload.decisionId, dependencies.storageOverride || null);
      if (result.success && !decisionMatchesProjectScope(result.data, scope.projectKey)) {
        return projectScopeDenied(`Decision record '${payload.decisionId}' is not bound to the authorized project.`);
      }
      return result;
    }

    case 'list-decision-records':
    case 'listDecisions': {
      const scope = await authorizeRovoRead(payload, effectiveContext, dependencies);
      if (scope.error) return scope.error;
      const result = await listDecisions(dependencies.storageOverride || null);
      if (!scope.projectKey) return result;
      const records = result.data.filter((decision) => decisionMatchesProjectScope(decision, scope.projectKey));
      return { ...result, data: records, count: records.length };
    }

    case 'record-decision':
    case 'recordDecision':
      return await recordDecision(payload, null, effectiveContext);

    case 'dispatch-field-team':
    case 'createDispatchTicket':
      return await createDispatchTicket(payload, {
        caller: effectiveContext?.accountId || effectiveContext?.principal?.accountId,
        context: effectiveContext
      });

    case 'query-teamwork-graph':
    case 'queryTeamworkGraph': {
      const scope = await authorizeRovoRead(payload, effectiveContext, dependencies);
      if (scope.error) return scope.error;
      return await queryTeamworkGraph(payload.filterType, {
        context: effectiveContext,
        projectKey: scope.projectKey,
        customJiraClient: dependencies.asUserClient
      });
    }

    case 'query-facility-dependencies':
    case 'queryFacilityDrainageDependencies': {
      const scope = await authorizeRovoRead(payload, effectiveContext, dependencies);
      if (scope.error) return scope.error;
      return await queryFacilityDrainageDependencies(payload.facilityId, {
        context: effectiveContext,
        projectKey: scope.projectKey,
        customJiraClient: dependencies.asUserClient
      });
    }

    case 'query-related-context':
    case 'queryRelatedContext': {
      const scope = await authorizeRovoRead(payload, effectiveContext, dependencies);
      if (scope.error) return scope.error;
      const contextOptions = {
        context: effectiveContext,
        projectKey: scope.projectKey,
        customJiraClient: dependencies.asUserClient
      };
      const twg = await fetchTeamworkGraphContext(contextOptions);
      const related = await fetchRelatedContext(scope.projectKey, contextOptions);
      const nodes = [...twg.nodes, ...related.nodes];
      let facilityContext = null;
      if (payload.facilityId) {
        facilityContext = await queryFacilityDrainageDependencies(payload.facilityId, contextOptions);
        if (facilityContext.success && facilityContext.facility) {
          nodes.push(facilityContext.facility, ...facilityContext.drainingNodes, ...facilityContext.activeDispatches);
        }
      }
      return {
        success: true,
        projectKey: scope.projectKey,
        issueKey: payload.issueKey || null,
        nodes,
        ...(facilityContext ? { facilityContext } : {}),
        liveStatus: `${twg.liveStatus}+${related.liveStatus}`
      };
    }

    case 'simulate-what-if':
    case 'simulateWhatIf': {
      // Authorize read access
      const scope = await authorizeRovoRead(payload, effectiveContext, dependencies);
      if (scope.error) return scope.error;
      
      // Extract parameters from payload
      const { rainfallScale, blockagePercentage } = payload.parameters || payload;
      
      // Validate parameters
      if (typeof rainfallScale !== 'number' || rainfallScale < 0.1 || rainfallScale > 5.0) {
        return {
          success: false,
          error: {
            code: 'INVALID_PARAMETER',
            message: 'rainfallScale must be a number between 0.1 and 5.0'
          }
        };
      }
      
      if (typeof blockagePercentage !== 'number' || blockagePercentage < 0 || blockagePercentage > 100) {
        return {
          success: false,
          error: {
            code: 'INVALID_PARAMETER',
            message: 'blockagePercentage must be a number between 0 and 100'
          }
        };
      }
      
      // Execute the simulation
      const simulationResult = executeWhatIfSimulation(rainfallScale, blockagePercentage);
      
      if (!simulationResult.success) {
        return {
          success: false,
          error: {
            code: 'SIMULATION_ERROR',
            message: `Failed to execute simulation: ${simulationResult.error.message}`,
            details: simulationResult.error
          }
        };
      }
      
      // Return the results
      return {
        success: true,
        action: 'simulate-what-if',
        parameters: {
          rainfallScale,
          blockagePercentage
        },
        results: simulationResult.results,
        projectKey: scope.projectKey
      };
    }

    case 'publish-audit-to-confluence':
    case 'publishAuditToConfluence':
      return await publishAuditToConfluence(payload, { context: effectiveContext });

    default:
      return {
        success: false,
        error: {
          code: 'UNRECOGNIZED_ACTION',
          message: `Action key '${actionKey}' is not supported by DELTA Hydraulic Advisor.`,
          supportedActions: [
            'get-simulation-status',
            'evaluate-interventions',
            'get-decision-record',
            'list-decision-records',
            'record-decision',
            'dispatch-field-team',
            'query-teamwork-graph',
            'query-facility-dependencies',
            'query-related-context',
            'publish-audit-to-confluence',
            'simulate-what-if'
          ]
        }
      };
  }
}
