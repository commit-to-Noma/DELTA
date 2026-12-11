import React, { useState, useEffect } from 'react';
import { 
  Ticket, 
  Clock, 
  ExternalLink, 
  MapPin, 
  User, 
  Users,
  CheckCircle2, 
  ShieldCheck, 
  Lock, 
  AlertTriangle, 
  Wrench, 
  CheckSquare, 
  Square, 
  Navigation, 
  FileText, 
  Search, 
  Link as LinkIcon,
  Layers,
  ArrowRight,
  Info,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  BarChart
} from 'lucide-react';
import { 
  OperationalWorkOrder, 
  WorkOrderStage, 
  getStoredWorkOrders, 
  saveStoredWorkOrder, 
  linkWorkOrderToIssue 
} from '../../../simulation/workOrderEngine';
import { invokeSafe } from '../../../services/forgeBridge';
import { useIncidentWorkspace } from '../../../context/IncidentWorkspaceContext';
import { StageIntro } from '../../common/StageIntro';
import { Accordion } from '../../common/Accordion';
import { isDemoWorkOrder, partitionWorkOrders } from '../../../simulation/phase2Ux';

export const OperationalTicketsView: React.FC = () => {
  const {
    refreshGovernanceRecords,
    setSelectedCell,
    setSelectedPlanId,
    setSelectedWorkOrderId,
    setActiveStage
  } = useIncidentWorkspace();
  const [workOrders, setWorkOrders] = useState<OperationalWorkOrder[]>([]);
  const [selectedStage, setSelectedStage] = useState<'ALL' | WorkOrderStage>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [linkInputMap, setLinkInputMap] = useState<Record<string, string>>({});
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [expandedProvenanceIds, setExpandedProvenanceIds] = useState<Record<string, boolean>>({});
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [dispatchedLinks, setDispatchedLinks] = useState<Record<string, {
    issueKey: string;
    issueUrl?: string;
    specialistSubtasks?: Array<{
      issueKey: string;
      issueUrl?: string;
      displayName: string;
      specialtyName: string;
      toolsToBring?: string[];
    }>;
    subtaskWarnings?: string[];
  }>>({});
  const [dispatchState, setDispatchState] = useState<Record<string, { status: 'working' | 'error' | 'success'; message: string }>>({});
  
  // State for crew roster functionality
  const [crewRoster, setCrewRoster] = useState<any[]>([]);
  const [assignableUsers, setAssignableUsers] = useState<any[]>([]);
  const [crewLoading, setCrewLoading] = useState<boolean>(true);
  const [crewSaving, setCrewSaving] = useState<boolean>(false);
  const [rosterExpanded, setRosterExpanded] = useState<boolean>(false);
  
  // State for after-action review functionality
  const [afterActionForms, setAfterActionForms] = useState<Record<string, any>>({});
  const [afterActionLoading, setAfterActionLoading] = useState<Record<string, boolean>>({});
  const [afterActionSaved, setAfterActionSaved] = useState<Record<string, boolean>>({});

  const openJiraIssue = async (issueKey: string, fallbackUrl?: string) => {
    try {
      const { router } = await import('@forge/bridge');
      router.open(`/browse/${issueKey}`);
    } catch {
      window.open(fallbackUrl || `${window.location.origin}/browse/${issueKey}`, '_blank');
    }
  };
  
  const handleDispatchLive = async (wo: OperationalWorkOrder) => {
    setDispatchState(prev => ({ ...prev, [wo.workOrderId]: { status: 'working', message: 'Contacting Jira…' } }));
    setActionNotice(`Dispatching live Jira issue for ${wo.workOrderId}…`);
    try {
      const res: any = await invokeSafe('createDispatchTicket', { decisionId: wo.decisionId });
      if (res?.success && res.issueKey) {
        const specialistSubtasks = Array.isArray(res.specialistSubtasks) ? res.specialistSubtasks : [];
        const subtaskWarnings = Array.isArray(res.subtaskWarnings) ? res.subtaskWarnings : [];
        const subCount = specialistSubtasks.length;
        const subSuffix = subCount > 0 ? ` + ${subCount} specialist subtask${subCount === 1 ? '' : 's'}` : '';
        setDispatchedLinks(prev => ({
          ...prev,
          [wo.workOrderId]: {
            issueKey: res.issueKey,
            issueUrl: res.issueUrl || res.self,
            specialistSubtasks,
            subtaskWarnings
          }
        }));
        setDispatchState(prev => ({ ...prev, [wo.workOrderId]: { status: 'success', message: `Created ${res.issueKey}${subSuffix}` } }));
        setActionNotice(`Live Jira issue ${res.issueKey}${subSuffix} created for ${wo.workOrderId}.`);
        const optimisticLinkedWo: OperationalWorkOrder = {
          ...wo,
          stage: 'JIRA_LINKED',
          jiraIntegration: {
            ...wo.jiraIntegration,
            linkedIssueKey: res.issueKey,
            linkedAt: new Date().toISOString()
          }
        };
        saveStoredWorkOrder(optimisticLinkedWo);
        setWorkOrders(prev => prev.map(w => w.workOrderId === optimisticLinkedWo.workOrderId ? optimisticLinkedWo : w));
        try {
          const linkRes: any = await invokeSafe('linkWorkOrderToIssue', {
            workOrderId: wo.workOrderId,
            issueKey: res.issueKey
          });
          if (linkRes?.success && linkRes.data) {
            saveStoredWorkOrder(linkRes.data);
            setWorkOrders(prev => prev.map(w => w.workOrderId === linkRes.data.workOrderId ? linkRes.data : w));
          }
        } catch {
          // Non-fatal: Jira ticket is already created and linked in decision KVS
        }
        await refreshGovernanceRecords();
        setTimeout(() => setActionNotice(null), 12000);
      } else {
        const raw = res?.error?.message || res?.message || '';
        const friendly = /not found/i.test(raw)
          ? 'This work order is a demo seed — its decision was never approved on the server, so there is nothing to dispatch. Go to Step 2 → Approve Decision (a real work order is created automatically), then come back and dispatch that one. (Nothing was created.)'
          : raw || 'Live dispatch requires Forge Jira access; no ticket was created.';
        setDispatchState(prev => ({ ...prev, [wo.workOrderId]: { status: 'error', message: friendly } }));
        setActionNotice(friendly);
      }
    } catch (e: any) {
      const msg = e?.message || 'Live dispatch failed; no ticket confirmed.';
      setDispatchState(prev => ({ ...prev, [wo.workOrderId]: { status: 'error', message: msg } }));
      setActionNotice(msg);
    }
  };

  // Load stored work orders on mount
  useEffect(() => {
    refreshWorkOrders();
  }, []);

  // Load crew roster and assignable users on mount
  useEffect(() => {
    const loadCrewData = async () => {
      setCrewLoading(true);
      try {
        // Fetch crew roster from Forge KVS
        const rosterResult: any = await invokeSafe('getCrewRoster');
        if (rosterResult?.success && Array.isArray(rosterResult.data)) {
          setCrewRoster(rosterResult.data);
        }

        // Fetch assignable users from Jira
        const usersResult: any = await invokeSafe('getAssignableUsersWithWorkload');
        if (usersResult?.success && Array.isArray(usersResult.data)) {
          setAssignableUsers(usersResult.data);
        }
      } catch (error) {
        console.error('Error loading crew data:', error);
      } finally {
        setCrewLoading(false);
      }
    };

    loadCrewData();
  }, []);

  const handleSaveCrewRoster = async () => {
    setCrewSaving(true);
    try {
      const result: any = await invokeSafe('saveCrewRoster', { entries: crewRoster });
      if (result?.success) {
        console.log('Crew roster saved successfully');
      } else {
        console.error('Failed to save crew roster:', result?.error);
      }
    } catch (error) {
      console.error('Error saving crew roster:', error);
    } finally {
      setCrewSaving(false);
    }
  };

  const refreshWorkOrders = async () => {
    setIsLoading(true);
    // 1. Get locally stored work orders
    const local = getStoredWorkOrders();
    setWorkOrders(local);

    // 2. Fetch from Forge KVS if in Forge environment
    try {
      const res: any = await invokeSafe('listWorkOrders');
      if (res && res.success && Array.isArray(res.data) && res.data.length > 0) {
        // Merge Forge work orders with local
        const merged = [...res.data];
        for (const loc of local) {
          if (!merged.some(m => m.workOrderId === loc.workOrderId)) {
            merged.push(loc);
          }
        }
        setWorkOrders(merged);
      }
    } catch {
      // In standalone browser mode, fallback cleanly to local state
    } finally {
      setIsLoading(false);
    }
  };

  // Toggle provenance disclosure drawer
  const toggleProvenance = (workOrderId: string) => {
    setExpandedProvenanceIds(prev => ({
      ...prev,
      [workOrderId]: !prev[workOrderId]
    }));
  };

  // Toggle task desk-side review check
  const handleToggleTask = (workOrderId: string, stepNumber: number) => {
    const updated = workOrders.map((wo) => {
      if (wo.workOrderId !== workOrderId) return wo;
      const updatedTasks = wo.operationalTasks.map((task) => {
        if (task.stepNumber !== stepNumber) return task;
        const nextState = !task.isCompleted;
        return { 
          ...task, 
          isCompleted: nextState,
          reviewStatus: nextState ? ('REVIEWED_FOR_STAGING' as const) : ('PENDING_REVIEW' as const)
        };
      });
      const newWo: OperationalWorkOrder = { 
        ...wo, 
        operationalTasks: updatedTasks, 
        updatedAt: new Date().toISOString() 
      };
      saveStoredWorkOrder(newWo);
      invokeSafe('saveWorkOrder', { workOrder: newWo }).catch(() => {});
      return newWo;
    });
    setWorkOrders(updated);
  };

  // Advance work order to COMMANDER_STAGED
  const handleAdvanceToStaged = async (wo: OperationalWorkOrder) => {
    const updated: OperationalWorkOrder = {
      ...wo,
      stage: 'COMMANDER_STAGED',
      humanReview: {
        ...wo.humanReview,
        reviewedAt: new Date().toISOString(),
        stagingStatus: 'STAGED_BY_COMMANDER',
        stagingNotice: 'Staged by Duty Incident Commander for operational resource planning. Does NOT authorize field dispatch.'
      },
      updatedAt: new Date().toISOString()
    };
    saveStoredWorkOrder(updated);
    setWorkOrders(prev => prev.map(w => w.workOrderId === updated.workOrderId ? updated : w));
    setActionNotice(`Work order ${wo.workOrderId} advanced to COMMANDER_STAGED. Ready for Jira ticket assignment.`);
    try {
      await invokeSafe('saveWorkOrder', { workOrder: updated });
    } catch {}
    await refreshGovernanceRecords();
    setTimeout(() => setActionNotice(null), 5000);
  };

  // Bind work order to Jira issue key
  const handleBindJiraIssue = async (wo: OperationalWorkOrder) => {
    const issueKey = (linkInputMap[wo.workOrderId] || '').trim().toUpperCase();
    if (!issueKey) {
      setActionNotice('Enter a Jira issue key before linking this work order.');
      return;
    }

    try {
      const serverRes: any = await invokeSafe('linkWorkOrderToIssue', {
        workOrderId: wo.workOrderId,
        issueKey
      });

      if (serverRes && serverRes.success && serverRes.data) {
        saveStoredWorkOrder(serverRes.data);
        setWorkOrders(prev => prev.map(w => w.workOrderId === serverRes.data.workOrderId ? serverRes.data : w));
        setActionNotice(`Work order ${wo.workOrderId} linked to Jira incident ${issueKey}!`);
      } else if (serverRes && serverRes.success === false) {
        // Server explicitly rejected the request
        setActionNotice(serverRes.error?.message || 'Server rejected Jira issue link.');
        return;
      } else {
        // Fallback local update (only when running outside Forge)
        try {
          // Test if we're in Forge context
          await import('@forge/bridge');
          // If we get here, we're in Forge but the server didn't respond properly
          setActionNotice('Server did not respond properly to Jira issue link.');
          return;
        } catch {
          // We're outside Forge, so local fallback is acceptable
          const updated = linkWorkOrderToIssue(wo.workOrderId, issueKey);
          if (updated) {
            setWorkOrders(prev => prev.map(w => w.workOrderId === updated.workOrderId ? updated : w));
            setActionNotice(`Work order ${wo.workOrderId} bound to Jira issue ${issueKey}!`);
          }
        }
      }
    } catch {
      const updated = linkWorkOrderToIssue(wo.workOrderId, issueKey);
      if (updated) {
        setWorkOrders(prev => prev.map(w => w.workOrderId === updated.workOrderId ? updated : w));
        setActionNotice(`Work order ${wo.workOrderId} bound to Jira issue ${issueKey}!`);
      }
    }
    await refreshGovernanceRecords();
    setTimeout(() => setActionNotice(null), 5000);
  };

  const handleLocateOnMap = (wo: OperationalWorkOrder) => {
    const [row, col] = wo.targetLocation.gridCell;
    setSelectedPlanId(wo.planId);
    setSelectedWorkOrderId(wo.workOrderId);
    setSelectedCell({ row, col });
    setActiveStage('interventions');
  };

  const hasRealWorkOrders = workOrders.some((wo) => !isDemoWorkOrder(wo));
  const queueWorkOrders = hasRealWorkOrders
    ? workOrders.filter((wo) => !isDemoWorkOrder(wo))
    : workOrders;
  const filteredWorkOrders = queueWorkOrders.filter((wo) => {
    if (selectedStage !== 'ALL' && wo.stage !== selectedStage) {
      return false;
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchId = wo.workOrderId.toLowerCase().includes(q);
      const matchPlan = wo.planName.toLowerCase().includes(q);
      const matchSite = wo.targetLocation.name.toLowerCase().includes(q);
      const matchDecision = wo.decisionId.toLowerCase().includes(q);
      const matchIssue = (wo.jiraIntegration?.linkedIssueKey || '').toLowerCase().includes(q);
      return matchId || matchPlan || matchSite || matchDecision || matchIssue;
    }
    return true;
  });

  const countDraft = queueWorkOrders.filter(w => w.stage === 'PREPARED_DRAFT').length;
  const countStaged = queueWorkOrders.filter(w => w.stage === 'COMMANDER_STAGED').length;
  const countLinked = queueWorkOrders.filter(w => w.stage === 'JIRA_LINKED').length;

  const renderWorkOrderCard = (wo: OperationalWorkOrder) => {
            const reviewedCount = wo.operationalTasks.filter(t => t.isCompleted).length;
            const totalTasks = wo.operationalTasks.length;
            const progressPct = totalTasks > 0 ? Math.round((reviewedCount / totalTasks) * 100) : 0;
            const isProvenanceOpen = !!expandedProvenanceIds[wo.workOrderId];

            return (
              <div
                key={wo.workOrderId}
                className={`bg-onyx-900 rounded-lg border transition-all overflow-hidden shadow-tactical font-mono ${
                  wo.stage === 'JIRA_LINKED'
                    ? 'border-emerald-800/80 bg-gradient-to-b from-onyx-900 to-emerald-950/10'
                    : wo.stage === 'COMMANDER_STAGED'
                    ? 'border-amber-700/80 bg-gradient-to-b from-onyx-900 to-amber-950/10'
                    : 'border-onyx-800'
                }`}
              >
                {/* Work Order Top Bar */}
                <div className="p-4 bg-onyx-950 border-b border-onyx-800 flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="text-cyan-400 font-bold text-sm tracking-wider flex items-center gap-1.5">
                      <Ticket className="w-4 h-4 text-cyan-400" />
                      {wo.workOrderId}
                    </span>

                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                      wo.urgency === 'P1_CRITICAL'
                        ? 'bg-red-950/90 border border-red-700 text-red-300'
                        : 'bg-amber-950/90 border border-amber-700 text-amber-300'
                    }`}>
                      {wo.urgency.replace('_', ' ')}
                    </span>

                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider flex items-center gap-1 ${
                      wo.stage === 'JIRA_LINKED'
                        ? 'bg-emerald-950 border border-emerald-600 text-emerald-300'
                        : wo.stage === 'COMMANDER_STAGED'
                        ? 'bg-amber-950 border border-amber-600 text-amber-300'
                        : 'bg-slate-900 border border-slate-700 text-slate-300'
                    }`}>
                      {wo.stage === 'JIRA_LINKED' && <CheckCircle2 className="w-3 h-3 text-emerald-400" />}
                      {wo.stage === 'COMMANDER_STAGED' && <ShieldCheck className="w-3 h-3 text-amber-400" />}
                      {wo.stage === 'PREPARED_DRAFT' && <FileText className="w-3 h-3 text-slate-400" />}
                      {isDemoWorkOrder(wo)
                        ? 'EXAMPLE TEMPLATE — NOT A LIVE TICKET'
                        : wo.stage.replace('JIRA_LINKED', 'ISSUE LINKED').replace('_', ' ')}
                    </span>

                    {!isDemoWorkOrder(wo) && wo.jiraIntegration?.linkedIssueKey && (
                      <span className="px-2 py-0.5 rounded bg-cyan-950 border border-cyan-700 text-cyan-300 text-[10px] font-bold flex items-center gap-1">
                        <LinkIcon className="w-3 h-3 text-cyan-400" />
                        ISSUE: {wo.jiraIntegration.linkedIssueKey}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-storm-300 text-xs">
                    <span className="flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5 text-storm-200" />
                      {new Date(wo.createdAt).toLocaleDateString()} {new Date(wo.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                    <span className="text-storm-300">|</span>
                    <span className="text-storm-300">
                      DECISION: <strong className="text-storm-100">{wo.decisionId}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => handleLocateOnMap(wo)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-onyx-950 border border-onyx-700 hover:border-safety-orange text-[10px] font-mono text-cyan-300 hover:text-white transition-colors whitespace-nowrap shrink-0"
                    >
                      <MapPin className="w-3 h-3 text-safety-orange" />
                      <span>Locate [{wo.targetLocation.gridCell[0]}, {wo.targetLocation.gridCell[1]}] on Map</span>
                    </button>
                  </div>
                </div>

                <div className="p-5 space-y-4 text-xs">
                  {/* Compact action summary (Phase 2) */}
                  <div className="flex flex-wrap items-center gap-2 text-[11px]" data-testid="work-order-compact-summary">
                    <span className="px-2 py-1 rounded bg-onyx-900 border border-onyx-700 text-storm-200"><MapPin className="w-3 h-3 inline mr-1 text-safety-orange" />Target Site: <strong>{wo.targetLocation.name}</strong></span>
                    <span className="px-2 py-1 rounded bg-onyx-900 border border-onyx-700 text-storm-200"><Wrench className="w-3 h-3 inline mr-1 text-cyan-400" />Equipment: {wo.tacticalEquipment.length} item{wo.tacticalEquipment.length === 1 ? '' : 's'}{wo.tacticalEquipment.length > 0 ? ` — ${wo.tacticalEquipment.slice(0, 2).join(', ')}` : ''}</span>
                    {!isDemoWorkOrder(wo) && wo.jiraIntegration?.linkedIssueKey ? (
                      <button 
                        onClick={async () => {
                          try {
                            const { router } = await import('@forge/bridge');
                            router.open(`/browse/${wo.jiraIntegration.linkedIssueKey}`);
                          } catch {
                            // Fallback for non-Forge environments
                            window.open(`${window.location.origin}/browse/${wo.jiraIntegration.linkedIssueKey}`, '_blank');
                          }
                        }}
                        className="px-2 py-1 rounded bg-emerald-950 border border-emerald-700 text-emerald-300 font-bold underline hover:bg-emerald-800 transition-colors"
                      >
                        {wo.jiraIntegration.linkedIssueKey}
                      </button>
                    ) : isDemoWorkOrder(wo) ? (
                      <span className="px-2 py-1 rounded bg-onyx-800 border border-onyx-700 text-storm-300 font-bold">Demo example</span>
                    ) : wo.stage === 'PREPARED_DRAFT' ? (
                      <span className="px-2 py-1 rounded bg-onyx-800 border border-onyx-700 text-storm-300 font-bold">Stage for commander review to dispatch</span>
                    ) : (
                      <button type="button" onClick={() => handleDispatchLive(wo)} disabled={dispatchState[wo.workOrderId]?.status === 'working'} className="px-3 py-1 rounded bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white font-bold">{dispatchState[wo.workOrderId]?.status === 'working' ? 'DISPATCHING…' : 'Dispatch Live Jira Issue'}</button>
                    )}
                  </div>
                  {/* Plan Name & Strategic Rationale */}
                  <div>
                    <h3 className="text-sm font-bold text-storm-100 font-sans">
                      {wo.planName}
                    </h3>
                    <p className="text-storm-300 font-sans text-xs pt-1 leading-relaxed">
                      {wo.priorityRationale}
                    </p>
                  </div>

                  {/* Provenance Strip & Toggle */}
                  <div className="bg-onyx-950 p-2.5 rounded border border-onyx-800 flex flex-wrap items-center justify-between gap-2 text-[10.5px]">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-storm-200 uppercase font-bold text-[9.5px]">PROVENANCE CLASSIFICATIONS:</span>
                      <span className="px-1.5 py-0.5 rounded bg-purple-950/80 border border-purple-700 text-purple-300 text-[9px] font-bold">
                        LOCATION: {wo.targetLocation.locationClassification.replace(/_/g, ' ')}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-amber-950/80 border border-amber-700 text-amber-300 text-[9px] font-bold">
                        INGRESS: UNVERIFIED
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-cyan-950/80 border border-cyan-700 text-cyan-300 text-[9px] font-bold">
                        EVIDENCE: DERIVED (2D SOLVER)
                      </span>
                    </div>

                    <button
                      onClick={() => toggleProvenance(wo.workOrderId)}
                      className="text-cyan-400 hover:text-cyan-300 text-[10.5px] font-bold flex items-center gap-1 transition-colors"
                    >
                      <Info className="w-3 h-3 text-cyan-400" />
                      <span>{isProvenanceOpen ? 'HIDE PROVENANCE MANIFEST' : 'INSPECT PROVENANCE MANIFEST'}</span>
                      {isProvenanceOpen ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                    </button>
                  </div>

                  {/* Provenance Manifest Disclosure Drawer */}
                  {isProvenanceOpen && wo.provenanceManifest && (
                    <div className="p-3.5 bg-onyx-950/90 rounded border border-cyan-900/60 space-y-2.5 text-[11px] font-mono animate-fadeIn">
                      <div className="text-cyan-300 font-bold uppercase text-[10px] flex items-center gap-1.5 border-b border-onyx-800 pb-1">
                        <Layers className="w-3.5 h-3.5 text-cyan-400" />
                        <span>OPERATIONAL EVIDENCE &amp; PROVENANCE ARCHITECTURE MANIFEST</span>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                        <div className="bg-onyx-900 p-2 rounded border border-onyx-800 space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="text-storm-300 font-bold uppercase text-[10px]">1. Location Placement</span>
                            <span className="px-1.5 py-0.2 rounded bg-purple-950 text-purple-300 border border-purple-800 text-[9px]">
                              {wo.provenanceManifest.targetLocation.classification}
                            </span>
                          </div>
                          <p className="text-storm-300 text-[10px] font-sans">
                            {wo.provenanceManifest.targetLocation.disclosure}
                          </p>
                        </div>

                        <div className="bg-onyx-900 p-2 rounded border border-onyx-800 space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="text-storm-300 font-bold uppercase text-[10px]">2. Access Ingress</span>
                            <span className="px-1.5 py-0.2 rounded bg-amber-950 text-amber-300 border border-amber-800 text-[9px]">
                              {wo.provenanceManifest.ingressCorridor.classification}
                            </span>
                          </div>
                          <p className="text-storm-300 text-[10px] font-sans">
                            {wo.provenanceManifest.ingressCorridor.disclosure}
                          </p>
                        </div>

                        <div className="bg-onyx-900 p-2 rounded border border-onyx-800 space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="text-storm-300 font-bold uppercase text-[10px]">3. Hydraulic Rate / Sink</span>
                            <span className="px-1.5 py-0.2 rounded bg-purple-950 text-purple-300 border border-purple-800 text-[9px]">
                              {wo.provenanceManifest.hydraulicCapacityOrSink.classification}
                            </span>
                          </div>
                          <p className="text-storm-300 text-[10px] font-sans">
                            {wo.provenanceManifest.hydraulicCapacityOrSink.disclosure}
                          </p>
                        </div>

                        <div className="bg-onyx-900 p-2 rounded border border-onyx-800 space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="text-storm-300 font-bold uppercase text-[10px]">4. Adverse Consequences</span>
                            <span className="px-1.5 py-0.2 rounded bg-cyan-950 text-cyan-300 border border-cyan-800 text-[9px]">
                              {wo.provenanceManifest.adverseConsequences.classification}
                            </span>
                          </div>
                          <p className="text-storm-300 text-[10px] font-sans">
                            {wo.provenanceManifest.adverseConsequences.disclosure}
                          </p>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Plan Alpha Adverse Deflection Warning */}
                  {wo.adverseConsequenceAnalysis?.hasAdverseImpact && (
                    <div className="bg-amber-950/40 p-3 rounded border border-amber-700/70 space-y-1 text-xs">
                      <div className="text-amber-300 font-bold uppercase text-[10px] flex items-center gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
                        <span>LOCALIZED ADVERSE FLOODWATER DEFLECTION WARNING</span>
                        <span className="px-1.5 py-0.2 rounded bg-cyan-950 text-cyan-300 border border-cyan-700 text-[9px]">DERIVED</span>
                      </div>
                      <p className="text-storm-200 font-sans leading-relaxed">
                        {wo.adverseConsequenceAnalysis.description}
                      </p>
                      {wo.adverseConsequenceAnalysis.mitigationRecommendation && (
                        <div className="text-[11px] text-amber-200/90 font-sans pt-0.5">
                          <strong>Mitigation Recommendation:</strong> {wo.adverseConsequenceAnalysis.mitigationRecommendation}
                        </div>
                      )}
                    </div>
                  )}

                  <Accordion title="Engineering Evidence, Provenance & Field Tasks">
                    <div className="space-y-4 pt-2">
                  {/* Plan Gamma / Beta Solver Abstraction Disclosure */}
                  {wo.supportingSimulationEvidence?.solverAbstractionNotice && (
                    <div className="bg-onyx-950 p-2.5 rounded border border-cyan-900/50 flex items-start gap-2 text-[10.5px] text-cyan-200/90">
                      <Info className="w-3.5 h-3.5 text-cyan-400 flex-shrink-0 mt-0.5" />
                      <div>
                        <strong className="text-cyan-300 uppercase">SOLVER ABSTRACTION DISCLOSURE:</strong>{' '}
                        {wo.supportingSimulationEvidence.solverAbstractionNotice}
                      </div>
                    </div>
                  )}

                  {/* Target Coordinates and Ingress Grid */}
                  <div className="bg-onyx-950 rounded-lg p-3.5 border border-onyx-800 space-y-2.5">
                    <div className="flex items-center justify-between text-storm-300 font-bold text-[10px] uppercase tracking-wider border-b border-onyx-850 pb-1.5">
                      <span className="flex items-center gap-1.5 text-cyan-400">
                        <MapPin className="w-3.5 h-3.5 text-safety-orange" />
                        TARGET FACILITY &amp; GEOSPATIAL COORDINATES
                      </span>
                      <span className="text-storm-200">
                        GRID CELL: [{wo.targetLocation.gridCell[0]}, {wo.targetLocation.gridCell[1]}]
                      </span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-2.5 text-[11px]">
                      <div className="bg-onyx-900/80 p-2 rounded border border-onyx-800">
                        <span className="text-storm-200 block text-[9px] uppercase">TARGET SITE</span>
                        <span className="text-storm-200 font-bold block truncate" title={wo.targetLocation.name}>
                          {wo.targetLocation.name}
                        </span>
                      </div>

                      <div className="bg-onyx-900/80 p-2 rounded border border-onyx-800">
                        <span className="text-storm-200 block text-[9px] uppercase">WGS84 GEODETIC</span>
                        <span className="text-cyan-300 font-mono font-bold block">
                          {wo.targetLocation.wgs84.lat.toFixed(5)}°N, {Math.abs(wo.targetLocation.wgs84.lon).toFixed(5)}°W
                        </span>
                      </div>

                      <div className="bg-onyx-900/80 p-2 rounded border border-onyx-800">
                        <span className="text-storm-200 block text-[9px] uppercase">EPSG:26986 STATE PLANE</span>
                        <span className="text-purple-300 font-mono font-bold block">
                          X: {wo.targetLocation.projected.x.toFixed(2)}, Y: {wo.targetLocation.projected.y.toFixed(2)}
                        </span>
                      </div>

                      <div className="bg-onyx-900/80 p-2 rounded border border-onyx-800">
                        <span className="text-storm-200 block text-[9px] uppercase">INGRESS ROUTE</span>
                        <span className="text-emerald-300 font-mono font-bold block truncate" title={wo.targetLocation.accessCorridor}>
                          <Navigation className="w-3 h-3 inline mr-1 text-emerald-400" />
                          {wo.targetLocation.accessCorridor}
                        </span>
                      </div>
                    </div>

                    {wo.targetLocation.provenanceNotice && (
                      <div className="text-[10px] text-storm-300 italic pt-0.5">
                        * {wo.targetLocation.provenanceNotice}
                      </div>
                    )}
                  </div>

                  {/* Tactical Equipment & Crew Requirements */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="bg-onyx-950 p-3 rounded-lg border border-onyx-800 space-y-1.5">
                      <div className="text-[10px] font-bold text-amber-400 uppercase tracking-wider flex items-center justify-between">
                        <span className="flex items-center gap-1.5">
                          <User className="w-3.5 h-3.5" />
                          <span>TACTICAL CREW SIZING CONSIDERATION</span>
                        </span>
                        <span className="px-1.5 py-0.2 rounded bg-purple-950 text-purple-300 border border-purple-800 text-[8.5px]">PLANNING ASSUMPTION</span>
                      </div>
                      <div className="text-xs text-storm-200 font-sans">
                        {wo.crewRequirement}
                      </div>
                    </div>

                    <div className="bg-onyx-950 p-3 rounded-lg border border-onyx-800 space-y-1.5">
                      <div className="text-[10px] font-bold text-cyan-400 uppercase tracking-wider flex items-center justify-between">
                        <span className="flex items-center gap-1.5">
                          <Wrench className="w-3.5 h-3.5" />
                          <span>EQUIPMENT PLANNING CONSIDERATIONS</span>
                        </span>
                        <span className="px-1.5 py-0.2 rounded bg-purple-950 text-purple-300 border border-purple-800 text-[8.5px]">PLANNING ASSUMPTION</span>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {wo.tacticalEquipment.map((eq, i) => (
                          <span key={i} className="px-1.5 py-0.5 bg-onyx-900 border border-onyx-700 rounded text-[10px] text-storm-300">
                            {eq}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Chronological Tactical Task Protocol Checklist */}
                  <div className="bg-onyx-950 rounded-lg p-3.5 border border-onyx-800 space-y-2.5">
                    <div className="flex items-center justify-between text-storm-300 font-bold text-[10px] uppercase tracking-wider border-b border-onyx-850 pb-1.5">
                      <span className="flex items-center gap-1.5 text-storm-200">
                        <CheckSquare className="w-3.5 h-3.5 text-cyan-400" />
                        OPERATIONAL PLANNING REVIEW CHECKLIST ({reviewedCount}/{totalTasks} REVIEWED)
                      </span>
                      <span className="text-cyan-400">{progressPct}% STAGING COMPLETE</span>
                    </div>

                    {/* Progress Bar */}
                    <div className="w-full bg-onyx-900 rounded-full h-1.5 overflow-hidden">
                      <div 
                        className={`h-1.5 rounded-full transition-all duration-300 ${
                          progressPct === 100 ? 'bg-emerald-500' : 'bg-cyan-500'
                        }`}
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>

                    <div className="space-y-2 pt-1">
                      {wo.operationalTasks.map((t) => (
                        <div
                          key={t.stepNumber}
                          onClick={() => handleToggleTask(wo.workOrderId, t.stepNumber)}
                          className={`p-2.5 rounded border transition-colors cursor-pointer flex items-start gap-2.5 ${
                            t.isCompleted 
                              ? 'bg-emerald-950/20 border-emerald-800/60 text-storm-200' 
                              : 'bg-onyx-900/80 border-onyx-800 hover:bg-onyx-850/60 text-storm-300'
                          }`}
                        >
                          <button
                            type="button"
                            className="mt-0.5 text-cyan-400 hover:text-cyan-300 flex-shrink-0"
                          >
                            {t.isCompleted ? (
                              <CheckSquare className="w-4 h-4 text-emerald-400" />
                            ) : (
                              <Square className="w-4 h-4 text-storm-200" />
                            )}
                          </button>

                          <div className="space-y-1 flex-1">
                            <div className="flex items-center gap-2">
                              <span className="text-[10px] font-bold px-1.5 py-0.2 bg-onyx-950 border border-onyx-700 rounded text-storm-300">
                                STEP {t.stepNumber}
                              </span>
                              <span className={`font-bold text-xs ${t.isCompleted ? 'text-emerald-300' : 'text-storm-100'}`}>
                                {t.title}
                              </span>
                            </div>

                            <p className="text-[11px] font-sans text-storm-300 leading-relaxed">
                              {t.instruction}
                            </p>

                            {t.safetyCaution && (
                              <div className="mt-1 p-1.5 rounded bg-amber-950/40 border border-amber-800/60 text-[10px] text-amber-300 flex items-start gap-1.5">
                                <AlertTriangle className="w-3.5 h-3.5 text-amber-400 flex-shrink-0 mt-0.5" />
                                <span><strong>SAFETY NOTE:</strong> {t.safetyCaution}</span>
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="text-[10px] text-storm-200 italic pt-1">
                      * Note: Checkbox indicates desk-side operational planning review for staging. Does NOT represent physical field execution or safety certification.
                    </div>
                  </div>

                  {/* Supporting Hydraulic Simulation Evidence */}
                  <div className="bg-onyx-950 p-3 rounded-lg border border-onyx-800 space-y-2">
                    <div className="text-[10px] font-bold text-cyan-400 uppercase tracking-wider flex items-center justify-between">
                      <span className="flex items-center gap-1.5">
                        <Layers className="w-3.5 h-3.5" />
                        SUPPORTING HYDRAULIC SIMULATION EVIDENCE
                      </span>
                      <span className="text-storm-200 font-mono text-[9px]">
                        HASH: {wo.supportingSimulationEvidence.scenarioHash.slice(0, 15)}...
                      </span>
                    </div>

                    <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-[10px]">
                      <div className="p-2 bg-onyx-900 rounded border border-onyx-800">
                        <span className="text-storm-200 block uppercase">AVOIDED STORAGE</span>
                        <strong className="text-emerald-400 text-xs">+{wo.supportingSimulationEvidence.avoidedSurfaceVolumeM3} m³</strong>
                      </div>

                      <div className="p-2 bg-onyx-900 rounded border border-onyx-800">
                        <span className="text-storm-200 block uppercase">PEAK DEPTH REDUCTION</span>
                        <strong className="text-cyan-300 text-xs">{wo.supportingSimulationEvidence.peakDepthReductionM.toFixed(2)} m</strong>
                      </div>

                      <div className="p-2 bg-onyx-900 rounded border border-onyx-800">
                        <span className="text-storm-200 block uppercase">STORM PROFILE</span>
                        <strong className="text-storm-200 truncate block">{wo.supportingSimulationEvidence.stormScenario}</strong>
                      </div>

                      <div className="p-2 bg-onyx-900 rounded border border-onyx-800">
                        <span className="text-storm-200 block uppercase">PROTECTED CORRIDORS</span>
                        <strong className="text-storm-200 truncate block">
                          {wo.supportingSimulationEvidence.protectedRoadCount === 0
                            ? 'None improved in this screening run'
                            : wo.supportingSimulationEvidence.protectedRoadCount == null
                              ? 'Not verified in this work order'
                              : wo.supportingSimulationEvidence.protectedRoads.length > 0
                                ? wo.supportingSimulationEvidence.protectedRoads.join(', ')
                                : `${wo.supportingSimulationEvidence.protectedRoadCount} improved; corridor names unavailable`}
                        </strong>
                      </div>
                    </div>
                  </div>
                    </div>
                  </Accordion>

                  {/* Recommended Crew & Equipment */}
                  {(() => {
                    const SPECIALTY_CATALOG: Record<string, { name: string; agency: string; brief: string; tools: string[] }> = {
                      FLOOD_BARRIER: {
                        name: 'Flood Barrier Crew',
                        agency: 'Boston PWD / OEM',
                        brief: 'Deploy rapid-modular flood barriers & sandbag weirs to protect critical access',
                        tools: ['Rapid-deployable modular flood barriers', '500× sandbag pallet', 'Road-closure barricades', 'High-visibility detour signage']
                      },
                      MOBILE_PUMP: {
                        name: 'Mobile Pump Operators',
                        agency: 'BWSC',
                        brief: 'Stage and operate 2.0 m³/s trailer-mounted diesel suction pump to draw down ponding',
                        tools: ['2.0 m³/s trailer-mounted diesel suction pump', '150 m discharge lay-flat hose', 'Suction strainer basket', 'Fuel transfer drum']
                      },
                      HYDRO_JETTING: {
                        name: 'Culvert Jet-Truck Operators',
                        agency: 'BWSC',
                        brief: 'Clear blocked drainage inlet using high-pressure Vactor hydro-jetting truck',
                        tools: ['High-pressure Vactor hydro-jetting truck', 'CCTV pipe camera system', 'Catch-basin grapple attachment', 'Confined-space gas monitor']
                      }
                    };
                    const planMeta = wo.planId === 'plan-custom'
                      ? { leadAgency: 'Boston PWD / BWSC Unified', crossAgency: 'Multi-Agency Dewatering & Barrier', reqSpecialties: ['MOBILE_PUMP', 'FLOOD_BARRIER'] }
                      : wo.planId === 'plan-alpha'
                      ? { leadAgency: 'Boston PWD / OEM', crossAgency: 'BWSC Coordination', reqSpecialties: ['FLOOD_BARRIER'] }
                      : wo.planId === 'plan-beta'
                      ? { leadAgency: 'BWSC', crossAgency: 'Boston PWD / OEM Coordination', reqSpecialties: ['MOBILE_PUMP'] }
                      : { leadAgency: 'BWSC', crossAgency: 'Boston PWD / OEM Coordination', reqSpecialties: ['HYDRO_JETTING'] };

                    const onDuty = crewRoster
                      .filter((m) => m.onDuty)
                      .map((m) => {
                        const user = assignableUsers.find((u) => u.accountId === m.accountId);
                        return { ...m, displayName: user?.displayName || m.displayName || m.accountId, openTicketCount: user?.openTicketCount || 0 };
                      });

                    const primaryMatches = onDuty
                      .filter((m) => planMeta.reqSpecialties.includes(m.specialty || ''))
                      .sort((a, b) => a.openTicketCount - b.openTicketCount);
                    const pickedPrimary = primaryMatches[0] || null;
                    const specDef = SPECIALTY_CATALOG[pickedPrimary?.specialty || planMeta.reqSpecialties[0]];

                    const crossKeyword = planMeta.crossAgency.split(/\s+/)[0];
                    const crossMatches = onDuty
                      .filter((m) => m.agency && m.agency.includes(crossKeyword) && m.accountId !== pickedPrimary?.accountId)
                      .sort((a, b) => a.openTicketCount - b.openTicketCount);
                    const pickedCross = crossMatches[0] || null;

                    return (
                      <div className="bg-onyx-950 p-3 rounded-lg border border-onyx-800 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="text-[10px] font-bold text-blue-400 uppercase tracking-wider flex items-center gap-1.5">
                            <Users className="w-3.5 h-3.5" />
                            AUTO-ASSIGNED SPECIALISTS, TOOLS &amp; DEPLOYMENT BRIEF
                          </div>
                          <span className="text-[10px] font-mono text-storm-300">
                            Target: {wo.urgency === 'P1_CRITICAL' ? 'Immediate deployment' : 'Priority staging'} · {wo.targetLocation.name}
                          </span>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                          <div className="bg-onyx-900 p-2 rounded border border-onyx-800">
                            <div className="text-[9px] font-bold text-storm-300 uppercase mb-1">LEAD AGENCY</div>
                            <div className="text-xs text-storm-200">{planMeta.leadAgency}</div>
                          </div>

                          <div className="bg-onyx-900 p-2 rounded border border-onyx-800">
                            <div className="text-[9px] font-bold text-storm-300 uppercase mb-1">CROSS-AGENCY REQUEST</div>
                            <div className="text-xs text-storm-200">{planMeta.crossAgency}</div>
                          </div>
                        </div>

                        {/* Auto-Picked Specialists with Per-Role Tool Reminders */}
                        <div className="bg-onyx-900 p-2.5 rounded border border-onyx-800 space-y-2">
                          <div className="text-[9px] font-bold text-storm-300 uppercase">
                            AUTO-PICKED ON-DUTY SPECIALISTS (LOWEST JIRA WORKLOAD)
                          </div>
                          {pickedPrimary || pickedCross ? (
                            <div className="space-y-2">
                              {pickedPrimary && specDef && (
                                <div className="p-2 rounded bg-onyx-950 border border-emerald-800/60 space-y-1.5">
                                  <div className="flex flex-wrap items-center justify-between gap-1 text-[11px]">
                                    <span className="font-bold text-emerald-300">
                                      @{pickedPrimary.displayName} <span className="text-storm-300 font-normal">· {specDef.name} ({pickedPrimary.agency})</span>
                                    </span>
                                    <span className="text-[10px] font-mono text-cyan-300">
                                      Lead Assignee + Jira Subtask · {pickedPrimary.openTicketCount} open tickets
                                    </span>
                                  </div>
                                  <div className="text-[11px] text-storm-200">{specDef.brief}</div>
                                  <div className="flex flex-wrap gap-1 pt-0.5">
                                    {specDef.tools.map((tool, i) => (
                                      <span key={i} className="px-1.5 py-0.5 bg-cyan-950/30 border border-cyan-700 rounded text-[10px] text-cyan-300">
                                        {tool}
                                      </span>
                                    ))}
                                  </div>
                                </div>
                              )}
                              {pickedCross && (
                                <div className="p-2 rounded bg-onyx-950 border border-blue-800/60 space-y-1.5">
                                  <div className="flex flex-wrap items-center justify-between gap-1 text-[11px]">
                                    <span className="font-bold text-blue-300">
                                      @{pickedCross.displayName} <span className="text-storm-300 font-normal">· Cross-Agency Coordination Liaison ({pickedCross.agency})</span>
                                    </span>
                                    <span className="text-[10px] font-mono text-cyan-300">
                                      Auto-creates Jira Subtask + @mention · {pickedCross.openTicketCount} open tickets
                                    </span>
                                  </div>
                                  <div className="text-[11px] text-storm-200">Coordinate cross-agency access, traffic control, and radio handoffs at the staging perimeter.</div>
                                  <div className="flex flex-wrap gap-1 pt-0.5">
                                    {['Two-way radio kit', 'Emergency response beacon', 'Agency liaison contact list'].map((tool, i) => (
                                      <span key={i} className="px-1.5 py-0.5 bg-cyan-950/30 border border-cyan-700 rounded text-[10px] text-cyan-300">
                                        {tool}
                                      </span>
                                    ))}
                                  </div>
                                </div>
                              )}
                            </div>
                          ) : (
                            <div className="text-[11px] text-amber-300">
                              No on-duty {specDef?.name || 'specialist'} found in the Crew Roster above. Add an on-duty specialist to enable automatic Jira assignment &amp; @mention briefing on dispatch.
                            </div>
                          )}
                        </div>

                        <div className="bg-onyx-900 p-2 rounded border border-onyx-800">
                          <div className="text-[9px] font-bold text-storm-300 uppercase mb-1">PLAN EQUIPMENT CHECKLIST</div>
                          <div className="flex flex-wrap gap-1">
                            {(wo.tacticalEquipment || []).map((item, idx) => (
                              <span
                                key={idx}
                                className="px-1.5 py-0.5 bg-cyan-950/30 border border-cyan-700 rounded text-[10px] text-cyan-300"
                              >
                                {item}
                              </span>
                            ))}
                          </div>
                        </div>
                      </div>
                    );
                  })()}

                  {/* Incident Commander Review & Decision Linkage */}
                  <div className="bg-onyx-950 p-3 rounded-lg border border-onyx-800 space-y-1.5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-[10px]">
                      <span className="text-storm-300 font-bold uppercase flex items-center gap-1">
                        <ShieldCheck className="w-3.5 h-3.5 text-safety-orange" />
                        DECISION AUTHORIZATION PROVENANCE:
                      </span>
                      <span className="text-storm-200 font-bold">
                        {wo.humanReview.reviewedBy} [{wo.humanReview.role}]
                      </span>
                    </div>
                    <p className="text-xs font-sans text-storm-300 italic">
                      "{wo.humanReview.engineeringRationale}"
                    </p>
                  </div>

                  {/* Staged Execution & Jira Linking Bar */}
                  <div className="pt-2 border-t border-onyx-800 flex flex-col gap-3">
                    <div className="flex flex-wrap items-center gap-2 w-full">
                      {wo.stage === 'PREPARED_DRAFT' && (
                        <button
                          onClick={() => handleAdvanceToStaged(wo)}
                          className="px-3 py-1.5 bg-amber-600 hover:bg-amber-500 text-white rounded font-bold text-xs flex items-center gap-1.5 transition-colors shadow-tactical"
                        >
                          <ShieldCheck className="w-3.5 h-3.5" />
                          <span>STAGE FOR COMMANDER REVIEW</span>
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      )}

                      {wo.stage === 'COMMANDER_STAGED' && (
                        <div className="flex items-center gap-2 w-full sm:w-auto">
                          <input
                            type="text"
                            value={linkInputMap[wo.workOrderId] || ''}
                            onChange={(e) => setLinkInputMap({ ...linkInputMap, [wo.workOrderId]: e.target.value })}
                            placeholder="Jira key (e.g. PLAT-1234)"
                            className="bg-onyx-950 border border-onyx-700 rounded px-2.5 py-1 text-xs text-storm-100 placeholder-storm-600 focus:outline-none focus:border-cyan-500 w-56 font-mono"
                          />
                          <button
                            onClick={() => handleBindJiraIssue(wo)}
                            className="px-3 py-1 bg-cyan-600 hover:bg-cyan-500 text-white rounded font-bold text-xs flex items-center gap-1.5 transition-colors shadow-tactical whitespace-nowrap"
                          >
                            <LinkIcon className="w-3.5 h-3.5" />
                            <span>BIND TO JIRA ISSUE</span>
                          </button>
                        </div>
                      )}

                      {wo.stage === 'JIRA_LINKED' && (
                        <div className="flex items-center gap-2 text-emerald-300 font-bold text-xs">
                          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                          <span>
                            {isDemoWorkOrder(wo)
                              ? 'EXAMPLE TEMPLATE — NOT A LIVE TICKET'
                              : `LIVE JIRA ISSUE BINDING: ${wo.jiraIntegration?.linkedIssueKey || ''}`}
                          </span>
                          {!isDemoWorkOrder(wo) && <ExternalLink className="w-3.5 h-3.5 text-storm-200" />}
                        </div>
                      )}
                      {(wo.stage === 'COMMANDER_STAGED' || wo.stage === 'JIRA_LINKED') && (
                        ['DEC-2026-079', 'DEC-2026-080', 'DEC-2026-081'].includes(wo.decisionId)
                          ? <span className="px-3 py-1 rounded bg-onyx-800 border border-onyx-700 text-storm-300 font-bold text-xs whitespace-nowrap">EXAMPLE TEMPLATE — NOT A LIVE TICKET — approve in Step 2 to create a dispatchable work order</span>
                          : <button onClick={() => handleDispatchLive(wo)} disabled={dispatchState[wo.workOrderId]?.status === 'working'} className="px-3 py-1 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white rounded font-bold text-xs whitespace-nowrap">{dispatchState[wo.workOrderId]?.status === 'working' ? 'DISPATCHING…' : 'DISPATCH LIVE JIRA ISSUE'}</button>
                      )}
                      {dispatchState[wo.workOrderId] && (
                        <span className={`text-xs font-bold ${dispatchState[wo.workOrderId].status === 'error' ? 'text-red-300' : dispatchState[wo.workOrderId].status === 'success' ? 'text-emerald-300' : 'text-cyan-300'}`}>{dispatchState[wo.workOrderId].message}</span>
                      )}
                      {dispatchedLinks[wo.workOrderId] && (
                        <button
                          type="button"
                          onClick={() => openJiraIssue(dispatchedLinks[wo.workOrderId].issueKey, dispatchedLinks[wo.workOrderId].issueUrl)}
                          className="text-cyan-300 underline font-bold text-xs hover:text-cyan-200"
                        >
                          {dispatchedLinks[wo.workOrderId].issueKey}
                        </button>
                      )}
                    </div>

                    {dispatchedLinks[wo.workOrderId]?.specialistSubtasks && dispatchedLinks[wo.workOrderId].specialistSubtasks!.length > 0 && (
                      <div className="w-full p-2.5 rounded bg-emerald-950/30 border border-emerald-800/70 space-y-1.5">
                        <div className="text-[10px] font-bold text-emerald-300 uppercase tracking-wider">
                          CREATED SPECIALIST SUBTASKS ({dispatchedLinks[wo.workOrderId].specialistSubtasks!.length})
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {dispatchedLinks[wo.workOrderId].specialistSubtasks!.map((sub) => (
                            <button
                              key={sub.issueKey}
                              type="button"
                              onClick={() => openJiraIssue(sub.issueKey, sub.issueUrl)}
                              className="px-2 py-1 rounded bg-onyx-950 border border-emerald-700/80 hover:border-cyan-400 text-[11px] text-emerald-200 flex items-center gap-1.5 transition-colors"
                            >
                              <span className="font-bold text-cyan-300 underline">{sub.issueKey}</span>
                              <span>· @{sub.displayName}</span>
                              <span className="text-storm-300">({sub.specialtyName})</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {dispatchedLinks[wo.workOrderId]?.subtaskWarnings && dispatchedLinks[wo.workOrderId].subtaskWarnings!.length > 0 && (
                      <div className="w-full p-2 rounded bg-amber-950/30 border border-amber-800/70 text-[11px] text-amber-200">
                        {dispatchedLinks[wo.workOrderId].subtaskWarnings!.join(' ')}
                      </div>
                    )}

                    {/* After-Action Review Form */}
                    {wo.stage === 'JIRA_LINKED' && (
                      <div className="pt-3 border-t border-onyx-800">
                        <Accordion
                          title="Log Mission Outcome (After-Action Review)"
                          testId={`after-action-${wo.workOrderId}`}
                        >
                          <div className="p-3 bg-onyx-950 rounded-lg border border-onyx-800 space-y-4">
                            {afterActionSaved[wo.workOrderId] && (
                              <div className="flex items-center gap-2 p-2 bg-emerald-950/40 border border-emerald-800 rounded">
                                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                                <span className="text-emerald-300 text-[11px] font-bold">After-action review saved successfully!</span>
                              </div>
                            )}
                            
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                              <div>
                                <label className="block text-[11px] font-bold text-storm-300 mb-1">
                                  Predicted Peak Depth (m)
                                </label>
                                <input
                                  type="number"
                                  step="0.001"
                                  value={afterActionForms[wo.workOrderId]?.predictedPeakDepthM || wo.supportingSimulationEvidence.peakDepthReductionM || ''}
                                  onChange={(e) => setAfterActionForms(prev => ({
                                    ...prev,
                                    [wo.workOrderId]: { 
                                      ...(prev[wo.workOrderId] || {}), 
                                      predictedPeakDepthM: parseFloat(e.target.value) || 0 
                                    }
                                  }))}
                                  className="w-full bg-onyx-900 border border-onyx-700 rounded px-2.5 py-1.5 text-xs text-storm-100 focus:outline-none focus:border-purple-500"
                                  placeholder="Enter predicted depth"
                                />
                              </div>
                              
                              <div>
                                <label className="block text-[11px] font-bold text-storm-300 mb-1">
                                  Actual Observed Depth (m)
                                </label>
                                <input
                                  type="number"
                                  step="0.001"
                                  value={afterActionForms[wo.workOrderId]?.actualObservedDepthM || ''}
                                  onChange={(e) => setAfterActionForms(prev => ({
                                    ...prev,
                                    [wo.workOrderId]: { 
                                      ...(prev[wo.workOrderId] || {}), 
                                      actualObservedDepthM: parseFloat(e.target.value) || 0 
                                    }
                                  }))}
                                  className="w-full bg-onyx-900 border border-onyx-700 rounded px-2.5 py-1.5 text-xs text-storm-100 focus:outline-none focus:border-purple-500"
                                  placeholder="Enter actual depth"
                                />
                              </div>
                              
                              <div>
                                <label className="block text-[11px] font-bold text-storm-300 mb-1">
                                  Deployment Time (minutes)
                                </label>
                                <input
                                  type="number"
                                  value={afterActionForms[wo.workOrderId]?.deploymentMinutes || ''}
                                  onChange={(e) => setAfterActionForms(prev => ({
                                    ...prev,
                                    [wo.workOrderId]: { 
                                      ...(prev[wo.workOrderId] || {}), 
                                      deploymentMinutes: parseInt(e.target.value) || 0 
                                    }
                                  }))}
                                  className="w-full bg-onyx-900 border border-onyx-700 rounded px-2.5 py-1.5 text-xs text-storm-100 focus:outline-none focus:border-purple-500"
                                  placeholder="Enter minutes"
                                />
                              </div>
                              
                              <div>
                                <label className="block text-[11px] font-bold text-storm-300 mb-1">
                                  Effectiveness Rating
                                </label>
                                <select
                                  value={afterActionForms[wo.workOrderId]?.outcomeRating || ''}
                                  onChange={(e) => setAfterActionForms(prev => ({
                                    ...prev,
                                    [wo.workOrderId]: { 
                                      ...(prev[wo.workOrderId] || {}), 
                                      outcomeRating: e.target.value 
                                    }
                                  }))}
                                  className="w-full bg-onyx-900 border border-onyx-700 rounded px-2.5 py-1.5 text-xs text-storm-100 focus:outline-none focus:border-purple-500"
                                >
                                  <option value="">Select rating</option>
                                  <option value="EFFECTIVE">Effective</option>
                                  <option value="PARTIALLY_EFFECTIVE">Partially Effective</option>
                                  <option value="INEFFECTIVE">Ineffective</option>
                                </select>
                              </div>
                            </div>
                            
                            <div>
                              <label className="block text-[11px] font-bold text-storm-300 mb-1">
                                Crew Feedback
                              </label>
                              <textarea
                                value={afterActionForms[wo.workOrderId]?.crewFeedback || ''}
                                onChange={(e) => setAfterActionForms(prev => ({
                                  ...prev,
                                  [wo.workOrderId]: { 
                                    ...(prev[wo.workOrderId] || {}), 
                                    crewFeedback: e.target.value 
                                  }
                                }))}
                                rows={2}
                                className="w-full bg-onyx-900 border border-onyx-700 rounded px-2.5 py-1.5 text-xs text-storm-100 focus:outline-none focus:border-purple-500"
                                placeholder="Feedback from field crew..."
                              />
                            </div>
                            
                            <div>
                              <label className="block text-[11px] font-bold text-storm-300 mb-1">
                                Lessons Learned
                              </label>
                              <textarea
                                value={afterActionForms[wo.workOrderId]?.lessonsLearned || ''}
                                onChange={(e) => setAfterActionForms(prev => ({
                                  ...prev,
                                  [wo.workOrderId]: { 
                                    ...(prev[wo.workOrderId] || {}), 
                                    lessonsLearned: e.target.value 
                                  }
                                }))}
                                rows={2}
                                className="w-full bg-onyx-900 border border-onyx-700 rounded px-2.5 py-1.5 text-xs text-storm-100 focus:outline-none focus:border-purple-500"
                                placeholder="Key lessons for future missions..."
                              />
                            </div>
                            
                            {/* Accuracy Delta Display */}
                            {afterActionForms[wo.workOrderId]?.predictedPeakDepthM && afterActionForms[wo.workOrderId]?.actualObservedDepthM && (
                              <div className="bg-purple-950/20 border border-purple-800 rounded p-2.5">
                                <div className="flex items-center gap-2 mb-1">
                                  <BarChart className="w-4 h-4 text-purple-400" />
                                  <span className="font-bold text-[11px] text-purple-300">Accuracy Delta</span>
                                </div>
                                <div className="text-[11px] text-storm-200">
                                  {(() => {
                                    const predicted = parseFloat(afterActionForms[wo.workOrderId]?.predictedPeakDepthM) || 0;
                                    const actual = parseFloat(afterActionForms[wo.workOrderId]?.actualObservedDepthM) || 0;
                                    const delta = +(actual - predicted).toFixed(3);
                                    return (
                                      <span>
                                        {delta >= 0 ? '+' : ''}{delta} m predicted vs. actual depth (
                                        {Math.abs(delta) < 0.05 ? 'Highly Accurate' : 
                                         Math.abs(delta) < 0.1 ? 'Reasonably Accurate' : 
                                         'Significant Deviation'})
                                      </span>
                                    );
                                  })()}
                                </div>
                              </div>
                            )}
                            
                            <div className="flex items-center justify-end gap-2 pt-2">
                              <button
                                onClick={() => setAfterActionForms(prev => ({
                                  ...prev,
                                  [wo.workOrderId]: {}
                                }))}
                                className="px-3 py-1.5 rounded bg-onyx-800 hover:bg-onyx-700 text-storm-300 font-bold text-xs"
                              >
                                Reset
                              </button>
                              <button
                                onClick={async () => {
                                  setAfterActionLoading(prev => ({ ...prev, [wo.workOrderId]: true }));
                                  try {
                                    const formData = afterActionForms[wo.workOrderId] || {};
                                    const payload = {
                                      workOrderId: wo.workOrderId,
                                      predictedPeakDepthM: parseFloat(formData.predictedPeakDepthM) || 0,
                                      actualObservedDepthM: parseFloat(formData.actualObservedDepthM) || 0,
                                      deploymentMinutes: parseInt(formData.deploymentMinutes) || 0,
                                      outcomeRating: formData.outcomeRating || 'PARTIALLY_EFFECTIVE',
                                      crewFeedback: formData.crewFeedback || '',
                                      lessonsLearned: formData.lessonsLearned || ''
                                    };
                                    
                                    const result: any = await invokeSafe('recordMissionOutcome', { payload });
                                    if (result?.success) {
                                      setAfterActionSaved(prev => ({ ...prev, [wo.workOrderId]: true }));
                                      setAfterActionLoading(prev => ({ ...prev, [wo.workOrderId]: false }));
                                      // Show success message
                                      setActionNotice(`After-action review saved for ${wo.workOrderId}`);
                                      setTimeout(() => setActionNotice(null), 5000);
                                    } else {
                                      throw new Error(result?.error?.message || 'Failed to save after-action review');
                                    }
                                  } catch (error: any) {
                                    setAfterActionLoading(prev => ({ ...prev, [wo.workOrderId]: false }));
                                    setActionNotice(`Error saving after-action review: ${error.message}`);
                                    setTimeout(() => setActionNotice(null), 5000);
                                  }
                                }}
                                disabled={afterActionLoading[wo.workOrderId]}
                                className="px-3.5 py-1.5 rounded bg-purple-600 hover:bg-purple-500 disabled:opacity-60 text-white font-bold text-xs flex items-center gap-1.5"
                              >
                                {afterActionLoading[wo.workOrderId] ? (
                                  <>
                                    <Clock className="w-3.5 h-3.5 animate-spin" />
                                    <span>Saving...</span>
                                  </>
                                ) : (
                                  <>
                                    <ClipboardList className="w-3.5 h-3.5" />
                                    <span>Save Review</span>
                                  </>
                                )}
                              </button>
                            </div>
                          </div>
                        </Accordion>
                      </div>
                    )}

                    {/* Safety Notice / Truth Gate */}
                    <div className="flex items-center gap-1.5 text-[10px] text-storm-300 bg-onyx-950 px-2.5 py-1 rounded border border-onyx-800">
                      <Lock className="w-3 h-3 text-amber-400 flex-shrink-0" />
                      <span>{dispatchedLinks[wo.workOrderId] ? `Dispatched: ${dispatchedLinks[wo.workOrderId].issueKey}` : 'Manual dispatch only — Incident Commander approval required'}</span>
                    </div>
                  </div>
                </div>
              </div>
            );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <StageIntro subtitle="Create and track Jira Work Orders from approved decisions, then verify the workflow gate." />
        <button type="button" onClick={() => setActiveStage('interventions')} className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-safety-orange hover:bg-orange-600 text-white text-xs font-mono font-bold">
          Back to Decide <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>
      {/* Notice Banner */}
      <div className="bg-onyx-900 border-l-4 border-cyan-500 p-4 rounded-r border-y border-r border-onyx-800 flex items-start gap-3">
        <Ticket className="w-5 h-5 text-cyan-400 flex-shrink-0 mt-0.5" />
        <div className="text-xs font-mono text-storm-300 space-y-1">
          <div className="font-bold text-storm-100 uppercase tracking-wider flex items-center gap-2">
            <span>JIRA WORK ORDERS &amp; WORKFLOW GATE</span>
            <span className="px-2 py-0.5 rounded bg-cyan-950 border border-cyan-700 text-cyan-300 text-[10px]">
              APPROVAL REQUIRED
            </span>
          </div>
          <p className="text-storm-300 font-sans">Approved decisions create Jira issues; configured workflow rules verify the linked server-side decision record.</p>
          {!hasRealWorkOrders && (
            <details className="pt-1 text-[11px] text-storm-300">
              <summary className="cursor-pointer hover:text-storm-200">About example templates</summary>
              <p className="pt-1">Examples are not live Jira issues. Approve a decision in Step 2 to create a real work order.</p>
            </details>
          )}
        </div>
      </div>

      {actionNotice && (
        <div className="p-3 bg-emerald-950/80 border border-emerald-700 rounded text-xs font-mono text-emerald-200 flex items-center gap-2 shadow-tactical">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />
          <span>{actionNotice}</span>
        </div>
      )}

      {/* Multi-Agency Crew Roster Panel (Front & Center at Top of Step 3) */}
      <div className="bg-onyx-900 border border-onyx-800 rounded-lg p-3.5">
        <button
          type="button"
          aria-expanded={rosterExpanded}
          onClick={() => setRosterExpanded(!rosterExpanded)}
          className="w-full flex items-center justify-between text-left"
        >
          <span className="font-mono text-sm font-bold text-storm-200 flex items-center gap-2">
            <Users className="w-4 h-4 text-cyan-400" />
            <span>Multi-Agency Crew Roster &amp; Duty Status</span>
            <span className="px-2 py-0.5 rounded bg-onyx-950 border border-onyx-700 text-[10px] font-mono text-cyan-300 font-semibold">
              {crewRoster.filter((m) => m.onDuty).length} on duty
            </span>
          </span>
          <span className="inline-flex items-center gap-1 text-[10px] font-mono text-cyan-300 font-semibold">
            <span>{rosterExpanded ? 'Collapse' : 'Expand'}</span>
            {rosterExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </span>
        </button>
        
        {rosterExpanded && (
          <div className="mt-4 space-y-4">
            {crewLoading ? (
              <div className="text-center py-4 text-storm-300">
                Loading crew data...
              </div>
            ) : (
              <>
                {/* Controls */}
                <div className="flex justify-end">
                  <button 
                    onClick={handleSaveCrewRoster}
                    disabled={crewSaving}
                    className={`px-3 py-1.5 text-xs font-mono rounded ${
                      crewSaving
                        ? 'bg-onyx-700 text-storm-200 cursor-not-allowed'
                        : 'bg-blue-900/30 text-blue-300 border border-blue-700 hover:bg-blue-900/50'
                    }`}
                  >
                    {crewSaving ? 'Saving...' : 'Save Changes'}
                  </button>
                </div>
                
                {/* Crew Roster Table */}
                <div className="overflow-x-auto">
                  <table className="w-full text-xs font-mono">
                    <thead>
                      <tr className="border-b border-onyx-700">
                        <th className="pb-2 text-left text-storm-300">User</th>
                        <th className="pb-2 text-left text-storm-300">Agency</th>
                        <th className="pb-2 text-left text-storm-300">Specialty</th>
                        <th className="pb-2 text-left text-storm-300">Status</th>
                        <th className="pb-2 text-left text-storm-300">Workload</th>
                      </tr>
                    </thead>
                    <tbody>
                      {crewRoster.map((member, index) => {
                        const user = assignableUsers.find(u => u.accountId === member.accountId);
                        return (
                          <tr key={index} className="border-b border-onyx-800/50">
                            <td className="py-2 text-storm-200">
                              {user ? (
                                `${user.displayName}`
                              ) : assignableUsers.length > 0 ? (
                                <select
                                  aria-label="Select specialist user"
                                  value={member.accountId || ''}
                                  onChange={(e) => {
                                    const picked = assignableUsers.find((u) => u.accountId === e.target.value);
                                    const updatedRoster = [...crewRoster];
                                    updatedRoster[index].accountId = e.target.value;
                                    updatedRoster[index].displayName = picked?.displayName || e.target.value;
                                    setCrewRoster(updatedRoster);
                                  }}
                                  className="bg-onyx-800 border border-onyx-700 rounded px-2 py-1 text-storm-200 text-xs"
                                >
                                  <option value="">Select User</option>
                                  {assignableUsers.map((u) => (
                                    <option key={u.accountId} value={u.accountId}>
                                      {u.displayName}
                                    </option>
                                  ))}
                                </select>
                              ) : (
                                <input
                                  type="text"
                                  aria-label="Specialist name or Jira accountId"
                                  value={member.displayName || member.accountId || ''}
                                  onChange={(e) => {
                                    const updatedRoster = [...crewRoster];
                                    updatedRoster[index].displayName = e.target.value;
                                    updatedRoster[index].accountId = e.target.value;
                                    setCrewRoster(updatedRoster);
                                  }}
                                  placeholder="Enter specialist name or accountId"
                                  className="bg-onyx-800 border border-onyx-700 rounded px-2 py-1 text-storm-200 text-xs w-48 placeholder-storm-500"
                                />
                              )}
                            </td>
                            <td className="py-2 text-storm-300">
                              <select
                                value={member.agency || ''}
                                onChange={(e) => {
                                  const updatedRoster = [...crewRoster];
                                  updatedRoster[index].agency = e.target.value;
                                  setCrewRoster(updatedRoster);
                                }}
                                className="bg-onyx-800 border border-onyx-700 rounded px-2 py-1 text-storm-200 text-xs"
                              >
                                <option value="">Select Agency</option>
                                <option value="BWSC">BWSC</option>
                                <option value="Boston PWD">Boston PWD</option>
                                <option value="Boston OEM">Boston OEM</option>
                                <option value="Boston EMS">Boston EMS</option>
                              </select>
                            </td>
                            <td className="py-2 text-storm-300">
                              <select
                                value={member.specialty || ''}
                                onChange={(e) => {
                                  const updatedRoster = [...crewRoster];
                                  updatedRoster[index].specialty = e.target.value;
                                  setCrewRoster(updatedRoster);
                                }}
                                className="bg-onyx-800 border border-onyx-700 rounded px-2 py-1 text-storm-200 text-xs"
                              >
                                <option value="">Select Specialty</option>
                                <option value="HYDRO_JETTING">HYDRO_JETTING</option>
                                <option value="MOBILE_PUMP">MOBILE_PUMP</option>
                                <option value="FLOOD_BARRIER">FLOOD_BARRIER</option>
                                <option value="EMS_LIAISON">EMS_LIAISON</option>
                              </select>
                            </td>
                            <td className="py-2">
                              <button
                                onClick={() => {
                                  const updatedRoster = [...crewRoster];
                                  updatedRoster[index].onDuty = !updatedRoster[index].onDuty;
                                  setCrewRoster(updatedRoster);
                                }}
                                className={`px-2 py-1 rounded text-xs ${
                                  member.onDuty 
                                    ? 'bg-emerald-900/30 text-emerald-300 border border-emerald-700' 
                                    : 'bg-onyx-700 text-storm-300'
                                }`}
                              >
                                {member.onDuty ? 'ON DUTY' : 'OFF DUTY'}
                              </button>
                            </td>
                            <td className="py-2">
                              {user ? (
                                <span className={`px-2 py-1 rounded text-xs ${
                                  user.openTicketCount > 3 
                                    ? 'bg-red-900/30 text-red-300 border border-red-700' 
                                    : user.openTicketCount > 1 
                                    ? 'bg-amber-900/30 text-amber-300 border border-amber-700' 
                                    : 'bg-emerald-900/30 text-emerald-300 border border-emerald-700'
                                }`}>
                                  {user.openTicketCount} open tickets
                                </span>
                              ) : (
                                <span className="text-storm-200">-</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {crewRoster.length === 0 && assignableUsers.length > 0 && (
                  <div className="p-3 border border-cyan-800 bg-cyan-950/20 rounded text-xs space-y-2">
                    <div className="font-bold text-cyan-200">Assignable Jira users</div>
                    {assignableUsers.map((user) => (
                      <div key={user.accountId} className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-storm-200">
                          {user.displayName || user.accountId}
                          <span className="ml-2 text-storm-200">{user.openTicketCount || 0} open tickets</span>
                        </span>
                        <button
                          onClick={() => {
                            if (crewRoster.some((member) => member.accountId === user.accountId)) return;
                            setCrewRoster([
                              ...crewRoster,
                              {
                                accountId: user.accountId,
                                agency: '',
                                specialty: '',
                                onDuty: false
                              }
                            ]);
                          }}
                          className="px-3 py-1 rounded border border-cyan-700 bg-cyan-900/30 text-cyan-200 hover:bg-cyan-900/50"
                        >
                          Add to Roster
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                
                {/* Add User Button */}
                <div className="flex justify-end">
                  <button 
                    onClick={() => {
                      const newUser = {
                        accountId: '',
                        agency: '',
                        specialty: '',
                        onDuty: false
                      };
                      setCrewRoster([...crewRoster, newUser]);
                    }}
                    className="px-3 py-1.5 text-xs font-mono rounded bg-onyx-800 text-storm-300 border border-onyx-700 hover:bg-onyx-700"
                  >
                    + Add User
                  </button>
                </div>
                
                {/* Shortage Warnings */}
                {crewRoster.filter(m => m.onDuty).length === 0 && (
                  <div className="p-3 bg-red-950/30 border border-red-800 rounded text-xs text-red-300">
                    ⚠️ No crew members are currently on duty. Dispatch may be delayed.
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-onyx-900 p-3 rounded-lg border border-onyx-800 flex flex-col sm:flex-row items-center justify-between gap-3 font-mono text-xs shadow-tactical">
        <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto">
          <button
            onClick={() => setSelectedStage('ALL')}
            className={`px-3 py-1.5 rounded transition-colors text-[11px] font-bold ${
              selectedStage === 'ALL'
                ? 'bg-cyan-600 text-white shadow-tactical'
                : 'bg-onyx-950 text-storm-300 hover:bg-onyx-850 border border-onyx-800'
            }`}
          >
            ALL ({queueWorkOrders.length})
          </button>
          <button
            onClick={() => setSelectedStage('PREPARED_DRAFT')}
            className={`px-3 py-1.5 rounded transition-colors text-[11px] font-bold ${
              selectedStage === 'PREPARED_DRAFT'
                ? 'bg-slate-600 text-white shadow-tactical'
                : 'bg-onyx-950 text-storm-300 hover:bg-onyx-850 border border-onyx-800'
            }`}
          >
            DRAFT ({countDraft})
          </button>
          <button
            onClick={() => setSelectedStage('COMMANDER_STAGED')}
            className={`px-3 py-1.5 rounded transition-colors text-[11px] font-bold ${
              selectedStage === 'COMMANDER_STAGED'
                ? 'bg-amber-600 text-white shadow-tactical'
                : 'bg-onyx-950 text-storm-300 hover:bg-onyx-850 border border-onyx-800'
            }`}
          >
            STAGED ({countStaged})
          </button>
          <button
            onClick={() => setSelectedStage('JIRA_LINKED')}
            className={`px-3 py-1.5 rounded transition-colors text-[11px] font-bold ${
              selectedStage === 'JIRA_LINKED'
                ? 'bg-emerald-600 text-white shadow-tactical'
                : 'bg-onyx-950 text-storm-300 hover:bg-onyx-850 border border-onyx-800'
            }`}
          >
            ISSUE LINKED ({countLinked})
          </button>
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-storm-200" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search site, ID, or issue..."
            className="w-full bg-onyx-950 border border-onyx-700 rounded pl-8 pr-3 py-1.5 text-xs text-storm-100 placeholder-storm-600 focus:outline-none focus:border-cyan-500"
          />
        </div>
      </div>

      {/* Work Orders List */}
      <div className="space-y-4">
        {isLoading ? (
          <div className="p-8 text-center bg-onyx-900 border border-onyx-800 rounded-lg text-storm-300 font-mono text-xs">
            Loading staged operational work orders...
          </div>
        ) : filteredWorkOrders.length === 0 ? (
          <div className="p-8 text-center bg-onyx-900 border border-onyx-800 rounded-lg text-storm-300 font-mono text-xs space-y-2">
            <p>No operational work orders found matching the selected filter criteria.</p>
            <p className="text-[11px] text-storm-200">
              Approve a mitigation decision in Step 2 to create a Jira Work Order.
            </p>
          </div>
        ) : (
          (() => {
            const { real, demo } = partitionWorkOrders(filteredWorkOrders);
            return (
              <>
                {real.length === 0 && (
                  <div className="p-6 text-center bg-onyx-900 border border-onyx-800 rounded-lg text-storm-300 font-mono text-xs">No real work orders yet — approve a decision in Step 2 to create one, then dispatch it here.</div>
                )}
                {[...real]
                  .sort((a, b) => Date.parse(b.createdAt || '') - Date.parse(a.createdAt || ''))
                  .map((wo) => renderWorkOrderCard(wo))}
                {demo.length > 0 && !hasRealWorkOrders && (
                  <Accordion title={`Example Templates (${demo.length})`} testId="example-templates">
                    <div className="space-y-4 pt-2">{demo.map((wo) => renderWorkOrderCard(wo))}</div>
                  </Accordion>
                )}
              </>
            );
          })()
        )}
      </div>
    </div>
  );
};