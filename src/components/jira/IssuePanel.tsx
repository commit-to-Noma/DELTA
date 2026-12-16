import React, { useState, useEffect } from 'react';
import { 
  AlertTriangle, 
  RefreshCw, 
  ExternalLink, 
  Link as LinkIcon, 
  CheckCircle2, 
  Waves, 
  Info,
  Lock,
  CheckSquare,
  Square,
  Ticket
} from 'lucide-react';
import { invokeSafe, getContextSafe } from '../../services/forgeBridge';
import { absoluteJiraIssueUrl } from '../../services/atlassianNavigation';
import { 
  OperationalWorkOrder, 
  prepareWorkOrderFromDecision, 
  getStoredWorkOrders, 
  saveStoredWorkOrder
} from '../../simulation/workOrderEngine';
import {
  buildPanelDecisionSummary,
  issuePanelState,
  simulationMatchesEvaluation,
  storedConfluenceAuditUrl
} from '../../simulation/phase2Ux';
import { HydraulicPayoffCard } from '../common/HydraulicPayoffCard';

interface IssuePanelProps {
  initialIssueKey?: string;
  onOpenFullApp?: () => void;
  darkTheme?: boolean;
  latestDispatchedIssueKey?: string;
}

interface LinkedDecision {
  decisionId: string;
  schemaVersion?: string;
  status: string;
  scenarioHash?: string;
  chosenPlan: {
    planId: string;
    name: string;
    type?: string;
    tradeOffSummary?: string;
  };
  baselineMetrics?: {
    currentStorageM3?: number;
    maxWaterDepthM?: number;
  };
  humanApprover?: {
    displayName: string;
    role: string;
    accountId?: string;
    authorizationPolicy?: string;
    approvalTimestamp?: string;
  };
  engineeringRationale?: string;
  notes?: string;
  createdAt?: string;
  differentialMetrics?: {
    avoidedSurfaceVolumeM3?: number;
    peakDepthReductionM?: number;
    protectedRoadCount?: number;
    protectedRoadNames?: string[];
  };
  linkedIssueKey?: string;
  linkedAt?: string;
}

export const IssuePanel: React.FC<IssuePanelProps> = ({
  initialIssueKey,
  onOpenFullApp,
  darkTheme = false,
  latestDispatchedIssueKey
}) => {
  const [issueKey, setIssueKey] = useState<string>(initialIssueKey || '');
  const [jiraSiteUrl, setJiraSiteUrl] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<any>(null);
  const [snapshotError, setSnapshotError] = useState<string | null>(null);

  const fetchSnapshot = async (targetIssueKey?: string, isMounted?: () => boolean) => {
    setSnapshotError(null);
    try {
      const payload = targetIssueKey ? { issueKey: targetIssueKey } : {};
      const result: any = await invokeSafe('getSimulationSnapshotForPanel', payload);
      if (isMounted && !isMounted()) return;
      if (!result?.success) throw new Error(result?.error?.message || 'Could not load the saved simulation snapshot.');
      setSnapshot(result);
    } catch (error) {
      if (isMounted && !isMounted()) return;
      setSnapshotError(error instanceof Error ? error.message : String(error));
    }
  };

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const ctx = await getContextSafe();
        if (!active) return;
        const targetIssueKey = initialIssueKey || ctx?.extension?.issue?.key || '';
        setJiraSiteUrl(ctx?.siteUrl || ctx?.extension?.siteUrl || null);
        if (targetIssueKey) setIssueKey(targetIssueKey);
        await fetchSnapshot(targetIssueKey || latestDispatchedIssueKey || undefined, () => active);
      } catch (error) {
        if (active) {
          setSnapshotError(error instanceof Error ? error.message : String(error));
        }
      }
    })();
    return () => { active = false; };
  }, [initialIssueKey]);
  const [linkedDecision, setLinkedDecision] = useState<LinkedDecision | null>(null);
  const [linkedWorkOrder, setLinkedWorkOrder] = useState<OperationalWorkOrder | null>(null);
  const [availableDecisions, setAvailableDecisions] = useState<LinkedDecision[]>([]);
  const [selectedDecisionId, setSelectedDecisionId] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isLinking, setIsLinking] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // 2. Fetch linked decision and operational work order for this issue
  const fetchLinkedDecision = async (targetKey: string) => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const res: any = await invokeSafe('getDecisionForIssue', { issueKey: targetKey });
      if (res && res.success && res.data) {
        setLinkedDecision(res.data);

        // Fetch associated work order
        try {
          const woRes: any = await invokeSafe('getWorkOrderForIssue', { issueKey: targetKey });
          if (woRes && woRes.success && woRes.data) {
            setLinkedWorkOrder(woRes.data);
          } else {
            // Check local store
            const stored = getStoredWorkOrders();
            const matched = stored.find(w => w.jiraIntegration?.linkedIssueKey === targetKey || w.decisionId === res.data.decisionId);
            if (matched) {
              setLinkedWorkOrder(matched);
            } else {
              const draft = prepareWorkOrderFromDecision(res.data, 'COMMANDER_STAGED');
              setLinkedWorkOrder(draft);
            }
          }
        } catch {
          const draft = prepareWorkOrderFromDecision(res.data, 'COMMANDER_STAGED');
          setLinkedWorkOrder(draft);
        }
      } else {
        setLinkedDecision(null);
        setLinkedWorkOrder(null);
        // If no decision linked, fetch available approved decisions for linking
        fetchAvailableDecisions();
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to retrieve linked decision record.');
      setLinkedDecision(null);
      setLinkedWorkOrder(null);
    } finally {
      setIsLoading(false);
    }
  };

  // 3. Fetch available approved decisions for linking
  const fetchAvailableDecisions = async () => {
    try {
      const res: any = await invokeSafe('listDecisions');
      if (res && res.success && Array.isArray(res.data)) {
        const visibleRecords = res.data.filter((d: any) => d.status === 'APPROVED' || d.status === 'DISPATCHED');
        setAvailableDecisions(visibleRecords);
        const linkable = visibleRecords.find((d: any) => d.status === 'APPROVED');
        if (linkable && !visibleRecords.some((d: any) => d.status === 'APPROVED' && d.decisionId === selectedDecisionId)) {
          setSelectedDecisionId(linkable.decisionId);
        }
      }
    } catch (e) {
      console.warn('[DELTA] Could not fetch available decisions:', e);
    }
  };

  useEffect(() => {
    if (issueKey) {
      fetchLinkedDecision(issueKey);
    }
  }, [issueKey]);

  // 4. Authorized link action
  const handleLinkDecision = async () => {
    if (!availableDecisions.some((decision) => decision.decisionId === selectedDecisionId && decision.status === 'APPROVED')) return;
    setIsLinking(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      const res: any = await invokeSafe('linkDecisionToIssue', {
        issueKey,
        decisionId: selectedDecisionId
      });

      if (res && res.success) {
        setSuccessMessage(`Successfully linked decision ${selectedDecisionId} to issue ${issueKey}!`);
        // Also stage and save the operational work order for this issue
        const targetDec = availableDecisions.find(d => d.decisionId === selectedDecisionId);
        if (targetDec) {
          const wo = prepareWorkOrderFromDecision(targetDec, 'JIRA_LINKED');
          wo.jiraIntegration.linkedIssueKey = issueKey;
          wo.jiraIntegration.linkedAt = new Date().toISOString();
          saveStoredWorkOrder(wo);
          invokeSafe('saveWorkOrder', { workOrder: wo }).catch(() => {});
        }
        await fetchLinkedDecision(issueKey);
      } else {
        setErrorMessage(res?.error?.message || 'Server rejected decision link authorization.');
      }
    } catch (err: any) {
      setErrorMessage(err?.message || String(err));
    } finally {
      setIsLinking(false);
    }
  };

  const panelState = issuePanelState({ issueKey, isLoading, linkedDecision });
  const panelSummary = buildPanelDecisionSummary(linkedDecision);
  const resolvedConfluenceUrl =
    (linkedDecision as any)?.confluencePageUrl ||
    (linkedDecision as any)?.confluenceAuditUrl ||
    storedConfluenceAuditUrl();

  const rationale = linkedDecision?.engineeringRationale || linkedDecision?.notes || linkedDecision?.chosenPlan?.tradeOffSummary;
  const avoidedVol = linkedDecision?.differentialMetrics?.avoidedSurfaceVolumeM3;
  const depthDelta = linkedDecision?.differentialMetrics?.peakDepthReductionM;
  const protectedRoads = linkedDecision?.differentialMetrics?.protectedRoadNames;
  const snapshotRun = snapshot?.simulation?.status === 'COMPLETED_RUN'
    ? snapshot.simulation.data
    : null;
  const snapshotEvaluation = snapshot?.evaluation?.data;
  const snapshotMatchesEvaluation = Boolean(
    snapshot?.evaluation?.status === 'COMPLETED_EVALUATION' &&
    simulationMatchesEvaluation(snapshotRun, snapshotEvaluation)
  );
  const evaluatedPlanDiff = snapshotMatchesEvaluation
    ? (snapshotEvaluation?.differentials?.['plan-custom'] || snapshotEvaluation?.differentials?.['plan-beta'])
    : null;

  return (
    <div className={`${darkTheme ? 'bg-onyx-950 text-storm-100 border-onyx-800' : 'bg-white text-gray-900 border-gray-200'} w-full border rounded-lg p-4 font-sans text-sm space-y-4 shadow-sm`}>
      {/* Top Banner / Header */}
      <div className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b ${darkTheme ? 'border-onyx-800' : 'border-gray-200'} pb-3`}>
        <div className="flex items-center gap-2">
          <div className={`p-1.5 rounded border ${darkTheme ? 'bg-safety-orange/15 text-safety-orange border-safety-orange/40' : 'bg-orange-50 text-orange-600 border-orange-200'}`}>
            <Waves className={`w-4 h-4 ${darkTheme ? 'text-safety-orange' : 'text-orange-600'}`} />
          </div>
          <div>
            <div className={`font-bold text-sm tracking-wide flex items-center gap-2 ${darkTheme ? 'text-white' : 'text-gray-900'}`}>
              <span>DELTA HYDRAULIC DECISION CONTEXT</span>
              {!issueKey && (
                <span className={`text-[10px] px-2 py-0.5 rounded border font-mono ${darkTheme ? 'bg-amber-950/70 border-amber-700 text-amber-300' : 'bg-amber-50 border-amber-200 text-amber-700'}`}>
                  PREVIEW
                </span>
              )}
              {issueKey && (
                <span className={`text-[10px] px-2 py-0.5 rounded border ${darkTheme ? 'bg-onyx-900 border-onyx-700 text-cyan-300' : 'bg-gray-50 border-gray-200 text-gray-600'}`}>
                  {issueKey}
                </span>
              )}
            </div>
            <div className={`text-[10px] font-sans ${darkTheme ? 'text-storm-300' : 'text-gray-500'}`}>
              {darkTheme && !issueKey
                ? 'Live Jira Issue Panel Preview (also embedded on every dispatched ticket under Apps -> DELTA Engine)'
                : '2D Diffusive-Wave Hydrodynamic Screening Ledger'}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => {
              fetchLinkedDecision(issueKey);
              fetchSnapshot(issueKey || undefined);
            }}
            disabled={isLoading}
            className={`px-2.5 py-1 rounded border flex items-center gap-1 transition-colors text-[11px] ${darkTheme ? 'bg-onyx-900 hover:bg-onyx-800 text-storm-200 border-onyx-700' : 'bg-gray-50 hover:bg-gray-100 text-gray-700 border-gray-200'}`}
            title="Refresh decision context"
          >
            <RefreshCw className={`w-3 h-3 ${isLoading ? 'animate-spin' : ''}`} />
            <span>REFRESH</span>
          </button>

          {latestDispatchedIssueKey && !issueKey && (
            <button
              type="button"
              onClick={async () => {
                try {
                  const context = await getContextSafe();
                  const url = absoluteJiraIssueUrl(
                    jiraSiteUrl || context?.siteUrl || context?.extension?.siteUrl,
                    latestDispatchedIssueKey
                  );
                  if (!url) throw new Error('The Jira site URL is unavailable; open this issue from its Atlassian site.');
                  const { router } = await import('@forge/bridge');
                  await router.open(url);
                } catch (error) {
                  setErrorMessage(error instanceof Error ? error.message : 'Could not open the Jira issue.');
                }
              }}
              className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white flex items-center gap-1 transition-colors text-[11px] font-bold"
            >
              <span>Open {latestDispatchedIssueKey} in Jira (Apps → DELTA Engine) ↗</span>
            </button>
          )}

          {onOpenFullApp && (
            <button
              onClick={onOpenFullApp}
              className={`px-2.5 py-1 rounded border flex items-center gap-1 transition-colors text-[11px] font-bold ${darkTheme ? 'bg-safety-orange/20 hover:bg-safety-orange/30 text-safety-orange border-safety-orange/50' : 'bg-orange-50 hover:bg-orange-100 text-orange-700 border-orange-200'}`}
            >
              <span>DELTA ENGINE</span>
              <ExternalLink className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Status Messages */}
      {errorMessage && (
        <div className="p-3 rounded bg-red-50 border border-red-200 text-red-700 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
          <div>
            <div className="font-bold">OPERATION REJECTED:</div>
            <div className="text-[11px]">{errorMessage}</div>
          </div>
        </div>
      )}

      {successMessage && (
        <div className="p-3 rounded bg-green-50 border border-green-200 text-green-700 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 flex-shrink-0 text-green-600" />
          <span>{successMessage}</span>
        </div>
      )}

      {linkedDecision ? (
        <HydraulicPayoffCard
          planName={linkedDecision.chosenPlan?.name}
          planLabel="Approved plan"
          baselineVolumeM3={linkedDecision.baselineMetrics?.currentStorageM3}
          baselinePeakDepthM={linkedDecision.baselineMetrics?.maxWaterDepthM}
          avoidedVolumeM3={avoidedVol}
          peakDepthReductionM={depthDelta}
          protectedRoadNames={protectedRoads}
          emptyMessage="This decision record does not contain a complete baseline and intervention comparison."
        />
      ) : (
        <div className={`rounded-lg border p-3 text-[11px] ${darkTheme ? 'border-cyan-800/60 bg-onyx-900 text-storm-200' : 'border-blue-200 bg-blue-50'}`} data-testid="flood-impact-snapshot">
          <div className={`mb-2 font-bold uppercase tracking-wider ${darkTheme ? 'text-cyan-300' : 'text-gray-800'}`}>Saved simulation snapshot</div>
          {snapshotRun ? (
            <>
              <div className={`mb-2 ${darkTheme ? 'text-storm-300' : 'text-gray-500'}`}>
                Saved at T+{Number.isFinite(snapshotRun.elapsedSimulationSeconds)
                  ? `${Math.round(snapshotRun.elapsedSimulationSeconds)}s`
                  : 'time unavailable'}
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <span>Saved-run peak (river channel cell)<br /><strong className={darkTheme ? 'text-cyan-300' : 'text-blue-700'}>
                  {Number.isFinite(snapshotRun.maxWaterDepthM) ? `${snapshotRun.maxWaterDepthM} m` : '—'}
                </strong></span>
                <span>Saved-run surface storage<br /><strong className={darkTheme ? 'text-cyan-300' : 'text-blue-700'}>
                  {Number.isFinite(snapshotRun.currentStorageM3)
                    ? `${Math.round(snapshotRun.currentStorageM3).toLocaleString()} m³`
                    : '—'}
                </strong></span>
                <span>Evaluated plan avoided volume<br /><strong className={evaluatedPlanDiff?.avoidedSurfaceVolumeM3 != null ? (darkTheme ? 'text-emerald-400' : 'text-green-700') : (darkTheme ? 'text-storm-400' : 'text-gray-500')}>
                  {evaluatedPlanDiff?.avoidedSurfaceVolumeM3 != null
                    ? `${Math.round(evaluatedPlanDiff.avoidedSurfaceVolumeM3).toLocaleString()} m³`
                    : issueKey
                      ? 'Not yet evaluated'
                      : 'Preview only · open a Jira issue'}
                </strong></span>
              </div>
            </>
          ) : (
            <div className={darkTheme ? 'text-storm-300' : 'text-gray-500'}>
              {snapshot?.simulation?.status === 'STALE_RUN'
                ? 'The saved simulation is stale. Run a fresh Golden Journey to refresh this snapshot.'
                : snapshotError || 'No stored simulation run yet. Open DELTA Engine and complete the Golden Journey.'}
            </div>
          )}
          {snapshotRun && !snapshotMatchesEvaluation && (
            <p className={`mt-1 text-[10px] ${darkTheme ? 'text-storm-300' : 'text-gray-500'}`}>
              Evaluated plan metrics are hidden until the saved run and evaluation share the same canonical scenario and disruption set.
            </p>
          )}
          <div className="flex flex-wrap gap-3 pt-2">
            <span className={darkTheme ? 'text-storm-300' : 'text-gray-600'}>Confluence audit link appears on the Decision &amp; Briefing screen after Publish.</span>
            {onOpenFullApp && <button type="button" onClick={onOpenFullApp} className={`underline ${darkTheme ? 'text-safety-orange' : 'text-orange-700'}`}>Open Ops Center</button>}
          </div>
        </div>
      )}

      {!issueKey ? <div className={`p-3 rounded border text-[11px] ${darkTheme ? 'bg-onyx-900 border-onyx-800 text-storm-300' : 'bg-gray-50 border-gray-200 text-gray-600'}`}>Open this panel from a real Jira issue to load its linked decision.</div> : isLoading ? (
        <div className="p-6 text-center text-gray-500 space-y-2">
          <RefreshCw className="w-5 h-5 animate-spin mx-auto text-orange-600" />
          <div>Querying Forge KVS for issue-linked decision records...</div>
        </div>
      ) : linkedDecision ? (
        /* State A: Decision Record Linked */
        <div className="space-y-3.5">
          {/* Card Summary Header */}
          <div className="p-3 rounded-lg bg-gray-50 border border-green-200 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-green-700 font-bold text-sm">{linkedDecision.decisionId}</span>
                <span className="px-2 py-0.5 rounded text-[10px] bg-green-100 text-green-700 border border-green-300 font-bold">
                  {linkedDecision.status}
                </span>
                {linkedDecision.schemaVersion && (
                  <span className="px-1.5 py-0.5 rounded bg-purple-100 text-purple-700 border border-purple-300 text-[9px]">
                    v{linkedDecision.schemaVersion}
                  </span>
                )}
              </div>
              <div className="text-[11px] text-gray-500">
                {linkedDecision.createdAt ? new Date(linkedDecision.createdAt).toLocaleString() : 'Timestamp Recorded'}
              </div>
            </div>

            <div className="font-sans text-sm text-gray-900 font-bold pt-1">
              {linkedDecision.chosenPlan?.name}
            </div>

            {/* Differential Outcomes Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-2 border-t border-gray-200 text-[11px]">
              <div className="bg-white p-2 rounded border border-gray-200">
                <span className="text-gray-500 block text-[9px] uppercase">AVOIDED FLOOD VOLUME</span>
                <span className="text-green-700 font-bold">
                  {avoidedVol !== undefined ? `+${avoidedVol.toLocaleString()} m³` : 'Evaluated'}
                </span>
              </div>

              <div className="bg-white p-2 rounded border border-gray-200">
                <span className="text-gray-500 block text-[9px] uppercase">PEAK Δ (RIVER CHANNEL CELL)</span>
                <span className="text-green-700 font-bold">
                  {depthDelta !== undefined ? `-${depthDelta.toFixed(3)} m` : 'Evaluated'}
                </span>
              </div>

              <div className="bg-white p-2 rounded border border-gray-200 col-span-2 sm:col-span-1">
                <span className="text-gray-500 block text-[9px] uppercase">RESTORED CORRIDORS</span>
                <span className="text-gray-800 font-bold">
                  {protectedRoads && protectedRoads.length > 0 ? `${protectedRoads.length} restored` : '0 restored'}
                </span>
              </div>
            </div>

            {protectedRoads && protectedRoads.length > 0 ? (
              <div className="text-[10px] text-gray-600 pt-1">
                <span className="text-gray-700 font-bold">Passable corridors:</span> {protectedRoads.join(', ')}
              </div>
            ) : (
              <div className="text-[10px] text-gray-600 pt-1">
                No road or hospital change attributable to placement
              </div>
            )}
          </div>

          {/* Decision + Metrics + Confluence + Dispatch card (Phase 2) */}
          {panelSummary && (
            <div className="p-3 rounded-lg bg-blue-50 border border-blue-200 space-y-2" data-testid="panel-dispatch-card" data-panel-state={panelState}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-[11px] uppercase tracking-wider text-gray-800">Decision · {panelSummary.decisionId}</span>
                <span className="text-[10px] text-gray-500">Signed: {panelSummary.approver}</span>
              </div>
              {linkedDecision.scenarioHash && (
                <div className="text-[10px] font-mono text-gray-600">
                  Scenario hash: <span className="text-gray-900 font-bold">{linkedDecision.scenarioHash}</span>
                </div>
              )}
              <div className="flex flex-wrap items-center gap-3 text-[11px]">
                {resolvedConfluenceUrl ? (
                  <a href={resolvedConfluenceUrl} target="_blank" rel="noreferrer" className="text-blue-700 underline font-bold">Confluence audit page</a>
                ) : (
                  <span className="text-gray-500">Confluence audit link appears when published with an explicit space key.</span>
                )}
                {linkedWorkOrder ? (
                  <span className="text-gray-800">Dispatch: <strong>{linkedWorkOrder.workOrderId}</strong> · {linkedWorkOrder.stage.replace(/_/g, ' ')}</span>
                ) : (
                  <span className="text-gray-500">Dispatch: work order stages after approval.</span>
                )}
                {onOpenFullApp && (
                  <button type="button" onClick={onOpenFullApp} className="text-orange-700 underline font-bold">Open Ops Center</button>
                )}
              </div>
            </div>
          )}

          {/* Human Engineering Rationale Callout */}
          {rationale && (
            <details className="rounded border border-gray-200 bg-gray-50 p-3">
              <summary className="cursor-pointer text-[10px] font-bold uppercase tracking-wider text-orange-700">
                Commander rationale
              </summary>
              <p className="mt-2 font-sans text-xs italic leading-relaxed text-gray-700">"{rationale}"</p>
            </details>
          )}

          <details className="rounded border border-gray-200 bg-gray-50 px-2.5 py-2 text-[10px] text-gray-700">
            <summary className="cursor-pointer">Approval and scenario provenance</summary>
            <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div>
                <span className="text-gray-500 block uppercase">Authorizing officer</span>
                <span className="text-gray-800 font-bold">
                  {linkedDecision.humanApprover?.displayName || 'Incident Commander'} [{linkedDecision.humanApprover?.role || 'Incident Commander'}]
                </span>
                <span className="text-gray-500 block pt-0.5">
                  Auth: {linkedDecision.humanApprover?.authorizationPolicy || 'Jira Project Role: Incident Commander'}
                </span>
              </div>
              <div>
                <span className="text-gray-500 block uppercase">Canonical scenario hash</span>
                <code className="block break-all pt-0.5 text-purple-700 font-mono">
                  {linkedDecision.scenarioHash || 'sha256:unspecified'}
                </code>
              </div>
            </div>
          </details>

          {/* Staged Operational Work Order (Workstream 4A) */}
          {linkedWorkOrder && (
            <details className="rounded-lg border border-blue-200 bg-blue-50" data-testid="staged-work-order-details">
              <summary className="flex cursor-pointer items-center justify-between border-b border-gray-200 p-3.5 list-none">
                <div className="flex items-center gap-2">
                  <Ticket className="w-4 h-4 text-blue-600" />
                  <span className="font-bold text-xs text-gray-900 uppercase tracking-wider">
                    Work order {linkedWorkOrder.workOrderId}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="px-1.5 py-0.5 rounded bg-red-100 border border-red-300 text-red-700 text-[9px] font-bold">
                    {linkedWorkOrder.urgency.replace(/_/g, ' ')}
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-green-100 border border-green-300 text-green-700 text-[9px] font-bold">
                    {linkedWorkOrder.stage.replace(/_/g, ' ')}
                  </span>
                </div>
              </summary>
              <div className="space-y-3 p-3.5">

              {/* Provenance Classification Pills */}
              <div className="flex flex-wrap gap-1.5 text-[9px] font-sans">
                <span className="px-1.5 py-0.5 rounded bg-purple-100 border border-purple-300 text-purple-700 font-bold">
                  LOCATION: {linkedWorkOrder.targetLocation?.locationClassification?.replace(/_/g, ' ') || 'PLANNING ASSUMPTION'}
                </span>
                <span className="px-1.5 py-0.5 rounded bg-yellow-100 border border-yellow-300 text-yellow-700 font-bold">
                  INGRESS: UNVERIFIED ROUTE
                </span>
                <span className="px-1.5 py-0.5 rounded bg-blue-100 border border-blue-300 text-blue-700 font-bold">
                  EVIDENCE: DERIVED (2D SOLVER)
                </span>
              </div>

              {/* Target Site Coordinates */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[10px]">
                <div className="bg-white p-2 rounded border border-gray-200">
                  <span className="text-gray-500 block uppercase">TARGET SITE &amp; RETICLE</span>
                  <span className="text-gray-800 font-bold block truncate">{linkedWorkOrder.targetLocation.name}</span>
                  <span className="text-blue-600 font-mono block">Grid Cell: [{linkedWorkOrder.targetLocation.gridCell[0]}, {linkedWorkOrder.targetLocation.gridCell[1]}]</span>
                </div>

                <div className="bg-white p-2 rounded border border-gray-200">
                  <span className="text-gray-500 block uppercase">GEODETIC / STATE PLANE</span>
                  <span className="text-gray-800 font-mono block">
                    {linkedWorkOrder.targetLocation.wgs84.lat.toFixed(5)}°N, {Math.abs(linkedWorkOrder.targetLocation.wgs84.lon).toFixed(5)}°W
                  </span>
                  <span className="text-purple-700 font-mono block">
                    EPSG:26986: ({linkedWorkOrder.targetLocation.projected.x.toFixed(1)}, {linkedWorkOrder.targetLocation.projected.y.toFixed(1)})
                  </span>
                </div>
              </div>

              {/* Adverse Consequence Callout (Plan Alpha) */}
              {linkedWorkOrder.adverseConsequenceAnalysis?.hasAdverseImpact && (
                <div className="bg-yellow-50 p-2.5 rounded border border-yellow-200 text-[10.5px] space-y-1">
                  <div className="text-yellow-700 font-bold uppercase text-[9.5px] flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-yellow-600" />
                    <span>LOCALIZED ADVERSE FLOODWATER DEFLECTION WARNING</span>
                  </div>
                  <p className="text-gray-700 font-sans leading-relaxed">
                    {linkedWorkOrder.adverseConsequenceAnalysis.description}
                  </p>
                </div>
              )}

              {/* Solver Abstraction Disclosure (Plan Gamma / Beta) */}
              {linkedWorkOrder.supportingSimulationEvidence?.solverAbstractionNotice && (
                <div className="bg-gray-50 p-2 rounded border border-blue-200 flex items-start gap-1.5 text-[10px] text-blue-700 font-sans">
                  <Info className="w-3.5 h-3.5 text-blue-600 flex-shrink-0 mt-0.5" />
                  <div>
                    <strong className="text-blue-700 uppercase">SOLVER NOTICE:</strong>{' '}
                    {linkedWorkOrder.supportingSimulationEvidence.solverAbstractionNotice}
                  </div>
                </div>
              )}

              {/* Access Route & Equipment Considerations */}
              <div className="bg-white p-2 rounded border border-gray-200 text-[10px] space-y-1">
                <div>
                  <span className="text-gray-500 font-bold uppercase">INGRESS ROUTE: </span>
                  <span className="text-green-700 font-mono">{linkedWorkOrder.targetLocation.accessCorridor}</span>
                </div>
                <div>
                  <span className="text-gray-500 font-bold uppercase">CREW SIZING ESTIMATE: </span>
                  <span className="text-gray-800">{linkedWorkOrder.crewRequirement}</span>
                </div>
                <div className="pt-1 flex flex-wrap gap-1">
                  {linkedWorkOrder.tacticalEquipment.slice(0, 3).map((eq, i) => (
                    <span key={i} className="px-1.5 py-0.5 bg-gray-100 border border-gray-200 rounded text-[9px] text-gray-700">
                      {eq}
                    </span>
                  ))}
                  {linkedWorkOrder.tacticalEquipment.length > 3 && (
                    <span className="px-1.5 py-0.5 bg-gray-100 border border-gray-200 rounded text-[9px] text-gray-500">
                      +{linkedWorkOrder.tacticalEquipment.length - 3} more planning units
                    </span>
                  )}
                </div>
              </div>

              {/* Protocol Checklist Summary */}
              <div className="space-y-1 text-[10px]">
                <div className="flex items-center justify-between text-gray-500 font-bold uppercase">
                  <span>TACTICAL PLANNING PROTOCOL ({linkedWorkOrder.operationalTasks.filter(t => t.isCompleted).length}/{linkedWorkOrder.operationalTasks.length} REVIEWED):</span>
                  <span className="text-yellow-600 text-[9px]">PLANNING REVIEW ONLY</span>
                </div>
                <div className="space-y-1">
                  {linkedWorkOrder.operationalTasks.slice(0, 3).map((t) => (
                    <div key={t.stepNumber} className="flex items-center gap-1.5 text-gray-700 bg-white p-1.5 rounded border border-gray-200">
                      {t.isCompleted ? <CheckSquare className="w-3 h-3 text-green-600" /> : <Square className="w-3 h-3 text-gray-400" />}
                      <span className="font-bold text-gray-500">Step {t.stepNumber}:</span>
                      <span className="truncate">{t.title}</span>
                    </div>
                  ))}
                </div>
                <div className="text-[9px] text-gray-500 italic pt-0.5">
                  * Desk-side operational review checklist. Does NOT represent physical field execution.
                </div>
              </div>

              {/* Live Dispatch Safety Boundary Callout */}
              <div className="bg-gray-50 p-2 rounded border border-yellow-200 flex items-start gap-2 text-[10px] text-yellow-700 font-sans">
                <Lock className="w-3.5 h-3.5 text-yellow-600 flex-shrink-0 mt-0.5" />
                <div>
                  <strong className="text-yellow-700">Manual Dispatch Policy:</strong> Autonomous live ticket dispatch is locked by server safety policy. Requires verbal Incident Commander radio order.
                </div>
              </div>
              </div>
            </details>
          )}
        </div>
      ) : (
        /* State B: No Decision Linked Yet */
        <div className="p-4 rounded-lg bg-yellow-50 border border-yellow-200 space-y-3.5">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-5 h-5 text-yellow-600 flex-shrink-0 mt-0.5" />
            <div>
              <div className="font-bold text-yellow-700 uppercase">NO DECISION RECORD LINKED</div>
              <p className="text-gray-700 text-[11px] font-sans pt-0.5">
                This Jira incident issue is not currently linked to an approved DELTA mitigation decision in Forge KVS.
                Review the saved simulation snapshot above, then link a decision or open the Ops Center to run the storm.
              </p>
              <p className="text-gray-700 text-[11px] font-sans pt-1">
                Open DELTA Engine, run a simulation, and click Save Snapshot to make the latest project run available in this panel.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2" data-testid="unlinked-ctas">
            {availableDecisions.some((decision) => decision.status === 'APPROVED') && selectedDecisionId && (
              <button type="button" onClick={handleLinkDecision} disabled={isLinking} className="px-3 py-1.5 rounded bg-orange-600 hover:bg-orange-700 disabled:opacity-50 text-white font-bold text-[11px]">
                {isLinking ? 'Linking…' : 'Link Decision'}
              </button>
            )}
            {onOpenFullApp && (
              <button type="button" onClick={onOpenFullApp} className="px-3 py-1.5 rounded bg-gray-100 border border-orange-300 text-orange-700 font-bold text-[11px]">
                Open Ops Center
              </button>
            )}
          </div>

          {availableDecisions.length > 0 ? (
            <div className="pt-2 border-t border-gray-200 space-y-2.5">
              <div className="text-[11px] font-bold text-gray-800">
                DECISION RECORDS IN THIS PROJECT:
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <select
                  value={selectedDecisionId}
                  onChange={(e) => setSelectedDecisionId(e.target.value)}
                  aria-label="Select an approved decision record to link"
                  className="bg-white border border-gray-300 rounded px-2.5 py-1.5 text-xs text-gray-900 flex-1 focus:outline-none focus:border-orange-500"
                >
                  {availableDecisions.map((d) => (
                    <option key={d.decisionId} value={d.decisionId} disabled={d.status !== 'APPROVED'}>
                      {d.decisionId} | {d.chosenPlan.name} ({d.humanApprover?.displayName || 'Commander'}) · {d.status}
                    </option>
                  ))}
                </select>

                <button
                  onClick={handleLinkDecision}
                  disabled={isLinking || !availableDecisions.some((decision) => decision.decisionId === selectedDecisionId && decision.status === 'APPROVED')}
                  className="px-3.5 py-1.5 rounded bg-orange-600 hover:bg-orange-700 disabled:opacity-50 text-white font-bold flex items-center justify-center gap-1.5 transition-colors shadow-sm whitespace-nowrap"
                >
                  <LinkIcon className={`w-3.5 h-3.5 ${isLinking ? 'animate-spin' : ''}`} />
                  <span>{isLinking ? 'LINKING...' : 'LINK TO THIS ISSUE'}</span>
                </button>
              </div>
              <div className="text-[10px] text-gray-500 font-sans">
                * Only approved records can be linked; dispatched records remain visible for traceability. Linking requires Incident Commander authority.
              </div>
            </div>
          ) : (
            <div className="rounded border-t border-gray-200 pt-3 text-[11px] text-gray-700" data-testid="decision-required-from-app">
              No approved server-validated decision is available to link. Complete the simulation and approval flow in DELTA Engine first.
            </div>
          )}
        </div>
      )}

      {/* Model Limitations Notice (Truth Gate) */}
      <div
        className={`p-2.5 rounded border flex items-start gap-2 text-[10px] ${
          darkTheme
            ? 'bg-storm-950/60 border-storm-800 text-storm-300'
            : 'bg-gray-50 border-gray-200 text-gray-600'
        }`}
      >
        <Info className={`w-3.5 h-3.5 flex-shrink-0 mt-0.5 ${darkTheme ? 'text-storm-400' : 'text-gray-500'}`} />
        <div>
          <span className={`font-bold ${darkTheme ? 'text-storm-200' : 'text-gray-700'}`}>
            SCIENTIFIC SCREENING NOTICE:
          </span>{' '}
          2D diffusive-wave screening model (64×64 dataset at 25 m; 50 m Compare Plans solve, EPSG:26986). Planning-level decision support for municipal coordination, not an official hydrodynamic floodway determination or live automated emergency dispatch.
        </div>
      </div>
    </div>
  );
};
