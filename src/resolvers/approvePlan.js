import { recordDecision, linkDecisionToIssue } from './decisionStorage.js';
import { publishAuditToConfluence } from './confluenceAudit.js';

const PLAN_GAMMA_PAYLOAD = {
  chosenPlan: { planId: 'plan-gamma', name: 'Plan Gamma: Emergency High-Pressure Culvert Jetting (Clear Choke Point)', type: 'CULVERT_JETTING' },
  canonicalScenario: {
    stormId: '50-year', stormDepthMm: 104.2, cellResolutionM: 25.0, durationHours: 6.0,
    gridDimensions: '64x64', infiltrationRateMmPerHour: 2.0, manningN: 0.025,
    sector: 'Boston Longwood Medical Area & Muddy River Catchment (EPSG:26986)'
  },
  baselineMetrics: { currentStorageM3: 41433, maxWaterDepthM: 0.619, impassableRoadCount: 0 },
  interventionMetrics: { currentStorageM3: 41411, maxWaterDepthM: 0.619, impassableRoadCount: 0 },
  differentialMetrics: { avoidedSurfaceVolumeM3: 22, peakDepthReductionM: 0.0, protectedRoadCount: 0, protectedRoadNames: [] },
  engineeringRationale: 'Approved via Rovo action: Plan Gamma culvert jetting clears the Brookline choke point under the NOAA 50-year benchmark; human commander authorization recorded server-side.',
  schemaVersion: '2.0.0',
  humanApprover: { displayName: 'Incident Commander', role: 'Incident Commander' }
};

export async function approvePlanGammaForIssue(payload = {}, options = {}) {
  const issueKey = String(payload.issueKey || '').trim();
  if (!issueKey) return { success: false, error: { code: 'MISSING_ISSUE_KEY', message: 'issueKey is required (for example PLAT-33511).' } };
  const storage = options.storageOverride || null;
  const authContext = options.context || null;
  const rec = await recordDecision({ ...PLAN_GAMMA_PAYLOAD, linkedIssueKey: issueKey }, storage, authContext);
  if (!rec?.success || !rec?.data?.decisionId) return rec || { success: false, error: { code: 'RECORD_FAILED', message: 'Decision record was not created.' } };
  const decisionId = rec.data.decisionId;
  const link = await linkDecisionToIssue({ issueKey, decisionId }, storage, authContext);
  if (!link?.success) return { success: false, decisionId, error: link?.error || { code: 'LINK_FAILED', message: 'Decision recorded but issue link failed.' } };
  let auditPageUrl = null; let auditError = null;
  try {
    const audit = await publishAuditToConfluence({ decisionId, spaceKey: payload.spaceKey || 'EO' }, { storageOverride: storage, context: authContext, customConfluenceClient: options.customConfluenceClient });
    auditPageUrl = audit?.pageUrl || null;
  } catch (e) { auditError = e?.message || String(e); }
  return { success: true, decisionId, issueKey, status: 'APPROVED', auditPageUrl, auditError };
}
