import React, { useState, useEffect } from 'react';
import { 
  Ticket, 
  Clock, 
  MapPin, 
  Users,
  CheckCircle2, 
  ShieldCheck, 
  AlertTriangle, 
  Search, 
  Link as LinkIcon,
  ArrowRight
} from 'lucide-react';
import { 
  OperationalWorkOrder, 
  WorkOrderStage, 
  getStoredWorkOrders, 
  saveStoredWorkOrder, 
  linkWorkOrderToIssue 
} from '../../../simulation/workOrderEngine';
import { getContextSafe, invokeSafe } from '../../../services/forgeBridge';
import { absoluteJiraIssueUrl } from '../../../services/atlassianNavigation';
import { useIncidentWorkspace } from '../../../context/IncidentWorkspaceContext';
import { StageIntro } from '../../common/StageIntro';
import { Accordion } from '../../common/Accordion';
import { isDemoWorkOrder, partitionWorkOrders } from '../../../simulation/phase2Ux';

export const OperationalTicketsView: React.FC = () => {
  const {
    decisions,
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
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [dispatchedLinks, setDispatchedLinks] = useState<Record<string, {
    issueKey: string;
    issueUrl?: string;
    watchersAddedCount?: number;
    linkedWorkItems?: string[];
    schedule?: { startDate?: string; dueDate?: string; originalEstimate?: string };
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
  
  // State for native Jira routing preview (Components + assignable users)
  const [jiraComponents, setJiraComponents] = useState<any[]>([]);
  const [assignableUsers, setAssignableUsers] = useState<any[]>([]);
  const [currentUserAccountId, setCurrentUserAccountId] = useState<string | null>(null);
  const [routingLoading, setRoutingLoading] = useState<boolean>(true);
  const [showManualLinkIds, setShowManualLinkIds] = useState<Record<string, boolean>>({});

  const openJiraIssue = async (issueKey: string, fallbackUrl?: string) => {
    try {
      const context = await getContextSafe();
      const absoluteUrl = absoluteJiraIssueUrl(context?.siteUrl || context?.extension?.siteUrl, issueKey, fallbackUrl);
      if (!absoluteUrl) throw new Error('The Jira site URL is unavailable; open this issue from its Atlassian site.');
      const { router } = await import('@forge/bridge');
      await router.open(absoluteUrl);
    } catch (error) {
      setActionNotice(error instanceof Error ? error.message : 'Could not open the Jira issue.');
    }
  };
  
  const handleDispatchLive = async (wo: OperationalWorkOrder) => {
    setDispatchState(prev => ({ ...prev, [wo.workOrderId]: { status: 'working', message: 'Contacting Jira…' } }));
    setActionNotice(`Dispatching live Jira issue for ${wo.workOrderId}…`);
    try {
      const matchedDecision = decisions.find(
        (d: any) => d.decisionId === wo.decisionId || d.id === wo.decisionId
      );
      let storedConfluenceUrl: string | undefined;
      let storedMapPngDataUrl: string | undefined;
      try {
        storedConfluenceUrl = localStorage.getItem('delta_confluence_audit_url') || undefined;
        storedMapPngDataUrl = sessionStorage.getItem('delta_latest_map_png') || undefined;
      } catch { /* non-fatal */ }
      const confluenceUrl =
        matchedDecision?.confluenceUrl ||
        matchedDecision?.confluencePageUrl ||
        storedConfluenceUrl;

      const res: any = await invokeSafe('createDispatchTicket', {
        decisionId: wo.decisionId,
        equipment: wo.tacticalEquipment,
        ...(confluenceUrl ? { confluenceUrl } : {}),
        ...(storedMapPngDataUrl ? { mapPngDataUrl: storedMapPngDataUrl } : {})
      });
      if (res?.success && res.issueKey) {
        const specialistSubtasks = Array.isArray(res.specialistSubtasks) ? res.specialistSubtasks : [];
        const subtaskWarnings = Array.isArray(res.subtaskWarnings) ? res.subtaskWarnings : [];
        const linkedWorkItems = Array.isArray(res.linkedWorkItems) ? res.linkedWorkItems : [];
        const watchersAddedCount = typeof res.watchersAddedCount === 'number' ? res.watchersAddedCount : 0;
        const subCount = specialistSubtasks.length;
        const subSuffix = subCount > 0 ? ` + ${subCount} specialist subtask${subCount === 1 ? '' : 's'}` : '';
        const watchSuffix = watchersAddedCount > 0 ? ` · ${watchersAddedCount} watchers` : '';
        const linkSuffix = linkedWorkItems.length > 0 ? ` · ${linkedWorkItems.length} linked` : '';
        setDispatchedLinks(prev => ({
          ...prev,
          [wo.workOrderId]: {
            issueKey: res.issueKey,
            issueUrl: res.issueUrl || res.self,
            watchersAddedCount,
            linkedWorkItems,
            schedule: res.schedule,
            specialistSubtasks,
            subtaskWarnings
          }
        }));
        setDispatchState(prev => ({ ...prev, [wo.workOrderId]: { status: 'success', message: `Created ${res.issueKey}${subSuffix}${watchSuffix}${linkSuffix}` } }));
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
          ? 'This work order is a demo seed: its decision was never approved on the server, so there is nothing to dispatch. Go to Step 2 -> Approve Decision (a real work order is created automatically), then come back and dispatch that one. (Nothing was created.)'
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

  // Load native Jira components and assignable users on mount
  useEffect(() => {
    const loadRoutingData = async () => {
      setRoutingLoading(true);
      try {
        const routingRes: any = await invokeSafe('getNativeJiraRouting');
        if (routingRes?.success && routingRes.data) {
          if (routingRes.data.currentUserAccountId) setCurrentUserAccountId(routingRes.data.currentUserAccountId);
          if (Array.isArray(routingRes.data.components)) setJiraComponents(routingRes.data.components);
          if (Array.isArray(routingRes.data.usersWithWorkload)) setAssignableUsers(routingRes.data.usersWithWorkload);
        } else {
          const usersResult: any = await invokeSafe('getAssignableUsersWithWorkload');
          if (usersResult?.success && Array.isArray(usersResult.data)) {
            setAssignableUsers(usersResult.data);
          }
        }
      } catch {
        // Standalone browser mode fallback
      } finally {
        setRoutingLoading(false);
      }
    };

    loadRoutingData();
  }, []);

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
            const linkedKey = wo.jiraIntegration?.linkedIssueKey || dispatchedLinks[wo.workOrderId]?.issueKey || null;
            const linkedUrl = dispatchedLinks[wo.workOrderId]?.issueUrl || (linkedKey ? `${window.location.origin}/browse/${linkedKey}` : undefined);
            const showManualLink = !!showManualLinkIds[wo.workOrderId];

            const mobilePumpUnit = {
              role: 'Mobile Dewatering Pump Task Force (Water-Sector Crew)',
              crewSize: 6,
              keywords: ['mobile pump', 'pump', 'dewatering'],
              tools: [
                wo.planId === 'plan-custom'
                  ? 'Pump array equivalent to 4.0 m³/s (~16 trailer pumps, illustrative)'
                  : 'Pump array equivalent to 2.0 m³/s (~8 trailer pumps, illustrative)',
                'Cam-Lock Flex & Hard Discharge Hoses + Suction Strainers',
                'Bypass Manifolds, Fuel Transfer Drum & Spill Booms'
              ]
            };
            const floodBarrierUnit = {
              role: 'Deployable Flood Barrier Task Force (Public Works Crew + Traffic-Control Liaison)',
              crewSize: 7,
              keywords: ['flood barrier', 'barrier', 'sandbag'],
              tools: ['Modular Aluminum Post-and-Plate Barriers & Water-Filled PVC Bladders', 'Flatbed Truck + Sandbag/Plastic-Sheeting Seal Kit (~10 bags/doorway)', 'Traffic-Control Road-Closure Signage & Hospital Access Clearance Kit']
            };
            const culvertJettingUnit = {
              role: 'Culvert & Storm-Drain Clearing Task Force (Water-Sector Crew)',
              crewSize: 7,
              keywords: ['culvert', 'jetting', 'drainage', 'hydro'],
              tools: ['Municipal Vacuum Truck', 'High-Pressure Hydro-Jetting / Flusher Truck', 'Backhoe, Dump Truck, Grate Hooks & Shovels']
            };
            const corridorBpdUnit = {
              role: 'Emergency Corridor & Traffic-Control Unit (Public Works / Traffic-Control Crew)',
              crewSize: 6,
              keywords: ['safety', 'traffic', 'ems', 'corridor', 'site safety'],
              tools: ['Traffic-Control Road-Closure Barricades & Detour Signage', 'Traffic Hose Ramps & Cable Crossovers', 'Hospital Ambulance Corridor Clearance & Depth Gauge Kit']
            };

            const roleSplit =
              wo.planId === 'plan-gamma'
                ? [culvertJettingUnit, corridorBpdUnit]
                : wo.planId === 'plan-alpha'
                ? [floodBarrierUnit, corridorBpdUnit]
                : wo.planId === 'plan-custom'
                ? [mobilePumpUnit, floodBarrierUnit, culvertJettingUnit]
                : [mobilePumpUnit, corridorBpdUnit];

            const totalResponders = roleSplit.reduce((sum, r) => sum + r.crewSize, 0);

            const matchedDecision = decisions.find(
              (d: any) => d.decisionId === wo.decisionId || d.id === wo.decisionId
            );
            const commanderAccountId = matchedDecision?.humanApprover?.accountId || currentUserAccountId || null;
            const baseSortedUsers = [...assignableUsers]
              .filter((u) => u?.accountId)
              .sort((a, b) => (a.openTicketCount ?? 0) - (b.openTicketCount ?? 0));
            const nonCommanderUsers = commanderAccountId
              ? baseSortedUsers.filter((u) => u.accountId !== commanderAccountId)
              : baseSortedUsers;
            const sortedUsers = nonCommanderUsers.length >= roleSplit.length ? nonCommanderUsers : baseSortedUsers;
            const usedAccs = new Set<string>();
            const resolvedRows = roleSplit.map((r) => {
              const roleComps = jiraComponents.filter((c) => r.keywords.some((kw) => String(c?.name || '').toLowerCase().includes(kw)));
              const unusedLeadComp = roleComps.find((c) => c?.lead?.accountId && !usedAccs.has(c.lead.accountId) && (!commanderAccountId || nonCommanderUsers.length < roleSplit.length || c.lead.accountId !== commanderAccountId));
              const anyLeadComp = unusedLeadComp || roleComps.find((c) => c?.lead?.accountId && (!commanderAccountId || nonCommanderUsers.length < roleSplit.length || c.lead.accountId !== commanderAccountId)) || roleComps.find((c) => c?.lead?.accountId);
              const comp = anyLeadComp || roleComps[0];
              let leadId: string | null = null;
              let assigneeText = 'Auto-routed via Jira Component Lead';
              if (unusedLeadComp?.lead?.accountId) {
                usedAccs.add(unusedLeadComp.lead.accountId);
                leadId = unusedLeadComp.lead.accountId;
                const leadWl = baseSortedUsers.find((u) => u.accountId === unusedLeadComp.lead.accountId);
                const wlText = leadWl ? ((leadWl.openTicketCount ?? 0) === 0 ? 'Available (0 open)' : `${leadWl.openTicketCount} open`) : 'Component Lead';
                assigneeText = `${unusedLeadComp.name} -> @${unusedLeadComp.lead.displayName} (${wlText})`;
              } else if (sortedUsers.length > 0) {
                const pick = sortedUsers.find((u) => !usedAccs.has(u.accountId)) || anyLeadComp?.lead || sortedUsers[0];
                if (pick?.accountId) {
                  usedAccs.add(pick.accountId);
                  leadId = pick.accountId;
                  const wlCount = baseSortedUsers.find((u) => u.accountId === pick.accountId)?.openTicketCount ?? pick.openTicketCount ?? 0;
                  const wlText = wlCount === 0 ? 'Available (0 open)' : `${wlCount} open`;
                  assigneeText = `${comp ? `${comp.name} -> ` : ''}@${pick.displayName} (${wlText})`;
                }
              } else if (comp) {
                assigneeText = `${comp.name} (Component Lead)`;
              }
              return { ...r, leadId, assigneeText };
            });

            const eligibleCrewUsers = nonCommanderUsers.length > 0 ? nonCommanderUsers : baseSortedUsers;
            if (eligibleCrewUsers.length > 0) {
              const crewPool = eligibleCrewUsers.filter((u) => !usedAccs.has(u.accountId));
              const roundRobinPool = crewPool.length > 0 ? crewPool : eligibleCrewUsers;
              let cursor = 0;
              const maxCrewmatesPerForce = Math.min(2, Math.max(1, Math.floor(Math.max(1, eligibleCrewUsers.length - 1) / resolvedRows.length) || 1));
              for (const row of resolvedRows) {
                const picked: string[] = [];
                const pickedIds = new Set<string>();
                let attempts = 0;
                while (picked.length < maxCrewmatesPerForce && attempts < roundRobinPool.length) {
                  const candidate = roundRobinPool[cursor % roundRobinPool.length];
                  cursor += 1;
                  attempts += 1;
                  if (candidate?.accountId && candidate.accountId !== row.leadId && !pickedIds.has(candidate.accountId)) {
                    pickedIds.add(candidate.accountId);
                    const mateWl = (candidate.openTicketCount ?? 0) === 0 ? 'Available (0 open)' : `${candidate.openTicketCount} open`;
                    picked.push(`@${candidate.displayName} (${mateWl})`);
                  }
                }
                if (picked.length > 0) {
                  row.assigneeText += ` + ${picked.join(', ')}`;
                }
              }
            }

            return (
              <div
                key={wo.workOrderId}
                className={`bg-onyx-900 rounded-lg border transition-all overflow-hidden shadow-tactical font-mono ${
                  wo.stage === 'JIRA_LINKED'
                    ? 'border-emerald-800/80'
                    : wo.stage === 'COMMANDER_STAGED'
                    ? 'border-amber-700/80'
                    : 'border-onyx-800'
                }`}
              >
                {/* Compact Header Bar */}
                <div className="px-4 py-3 bg-onyx-950 border-b border-onyx-800 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-cyan-400 font-bold text-xs tracking-wider flex items-center gap-1.5">
                      <Ticket className="w-3.5 h-3.5 text-cyan-400" />
                      {wo.workOrderId}
                    </span>
                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                      wo.stage === 'JIRA_LINKED'
                        ? 'bg-emerald-950 border border-emerald-600 text-emerald-300'
                        : wo.stage === 'COMMANDER_STAGED'
                        ? 'bg-amber-950 border border-amber-600 text-amber-300'
                        : 'bg-slate-900 border border-slate-700 text-slate-300'
                    }`}>
                      {isDemoWorkOrder(wo) ? 'EXAMPLE TEMPLATE' : wo.stage === 'JIRA_LINKED' ? 'ISSUE LINKED' : wo.stage.replace('_', ' ')}
                    </span>
                    <span className="text-[10px] text-storm-300">
                      DECISION: <strong className="text-storm-100">{wo.decisionId}</strong>
                    </span>
                  </div>

                  <div className="flex items-center gap-2 text-[10px] text-storm-300">
                    <span className="flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {new Date(wo.createdAt).toLocaleDateString()}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleLocateOnMap(wo)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-onyx-900 border border-onyx-700 hover:border-safety-orange text-cyan-300 hover:text-white transition-colors whitespace-nowrap"
                    >
                      <MapPin className="w-3 h-3 text-safety-orange" />
                      <span>Locate [{wo.targetLocation.gridCell[0]}, {wo.targetLocation.gridCell[1]}]</span>
                    </button>
                  </div>
                </div>

                {/* Minimalist Body */}
                <div className="p-4 space-y-3 text-xs">
                  {/* Plan Name + Target Site (1 crisp line) */}
                  <div className="flex flex-wrap items-baseline justify-between gap-2" data-testid="work-order-compact-summary">
                    <h3 className="text-sm font-bold text-white font-sans">{wo.planName}</h3>
                    <span className="text-[11px] text-storm-200 font-sans flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 text-safety-orange shrink-0" />
                      {wo.targetLocation.name}
                    </span>
                  </div>

                  {wo.adverseConsequenceAnalysis?.hasAdverseImpact && (
                    <div className="bg-amber-950/30 px-3 py-2 rounded border border-amber-700/60 text-[11px] text-amber-200 flex items-center gap-2">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <span className="font-sans">{wo.adverseConsequenceAnalysis.description}</span>
                    </div>
                  )}

                  {/* Compact Jira Dispatch Split Table */}
                  <div className="bg-onyx-950 border border-onyx-800 rounded overflow-hidden" data-testid="jira-native-routing-preview">
                    <div className="px-3 py-1.5 bg-onyx-900 border-b border-onyx-800 flex flex-wrap items-center justify-between gap-2 text-[10px] font-bold uppercase tracking-wider text-cyan-400">
                      <span className="flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5" />
                        Jira Dispatch Split ({roleSplit.length} Task Forces · Start/Due: Today · Est: {wo.planId === 'plan-alpha' ? '4h' : wo.planId === 'plan-gamma' ? '5h' : '6h'} · Watchers &amp; Linked Issues)
                      </span>
                      <span className="px-2 py-0.5 rounded bg-emerald-950/70 border border-emerald-700/70 text-emerald-300 font-bold" data-testid="total-mobilized-badge">
                        Total Mobilized: {totalResponders} responders · {roleSplit.length} Task Forces
                      </span>
                      {routingLoading && <span className="text-storm-300 font-normal">Syncing Jira leads…</span>}
                    </div>
                    <div className="px-3 py-1.5 bg-onyx-950 border-b border-onyx-800 text-[10px] text-storm-300">
                      Command Chain: <strong className="text-storm-100">Incident Commander</strong> -&gt; <strong className="text-storm-100">{roleSplit.length} Task Force Leads</strong> -&gt; <strong className="text-storm-100">Jira Support Coordinators &amp; Field Units</strong>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full table-fixed text-left text-[11px]">
                        <thead>
                          <tr className="border-b border-onyx-800 text-[10px] text-storm-300 uppercase">
                            <th className="w-[26%] py-1.5 px-3">Component / ICS Task Force</th>
                            <th className="w-[30%] py-1.5 px-3">Jira Coordinators (Lead + Support)</th>
                            <th className="w-[14%] py-1.5 px-3">Field Unit Template (ICS)</th>
                            <th className="w-[30%] py-1.5 px-3">Equipment Package</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-onyx-850">
                          {resolvedRows.map((row) => (
                            <tr key={row.role}>
                              <td className="py-2 px-3 font-bold text-white align-top">{row.role}</td>
                              <td className="py-2 px-3 text-emerald-300 align-top break-words">{row.assigneeText}</td>
                              <td className="py-2 px-3 text-cyan-300 align-top font-bold">{row.crewSize} personnel</td>
                              <td className="py-2 px-3 text-storm-200 font-sans align-top">{row.tools.join(' · ')}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Single Primary CTA Bar */}
                  <div className="pt-1 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {wo.stage === 'PREPARED_DRAFT' ? (
                        <button
                          type="button"
                          onClick={() => handleAdvanceToStaged(wo)}
                          className="px-3.5 py-1.5 bg-amber-600 hover:bg-amber-500 text-white rounded font-bold text-xs flex items-center gap-1.5 transition-colors"
                        >
                          <ShieldCheck className="w-3.5 h-3.5" />
                          <span>Stage for Dispatch</span>
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      ) : !isDemoWorkOrder(wo) && linkedKey ? (
                        <a
                          href={linkedUrl}
                          target="_blank"
                          rel="noreferrer"
                          onClick={(e) => {
                            e.preventDefault();
                            openJiraIssue(linkedKey, linkedUrl);
                          }}
                          className="inline-flex items-center gap-1.5 px-4 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded font-bold text-xs whitespace-nowrap transition-colors"
                        >
                          <span>Open {linkedKey} in Jira ↗</span>
                        </a>
                      ) : isDemoWorkOrder(wo) ? (
                        <span className="px-3 py-1 rounded bg-onyx-800 border border-onyx-700 text-storm-300 text-xs">
                          Example template: approve a decision in Step 2 to dispatch
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleDispatchLive(wo)}
                          disabled={dispatchState[wo.workOrderId]?.status === 'working'}
                          className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white rounded font-bold text-xs whitespace-nowrap transition-colors"
                        >
                          {dispatchState[wo.workOrderId]?.status === 'working' ? 'Dispatching to Jira…' : 'Dispatch to Jira'}
                        </button>
                      )}

                      {dispatchState[wo.workOrderId] && (
                        <span className={`text-xs font-bold ${dispatchState[wo.workOrderId].status === 'error' ? 'text-red-300' : dispatchState[wo.workOrderId].status === 'success' ? 'text-emerald-300' : 'text-cyan-300'}`}>
                          {dispatchState[wo.workOrderId].message}
                        </span>
                      )}
                    </div>

                    {!isDemoWorkOrder(wo) && wo.stage === 'COMMANDER_STAGED' && !linkedKey && (
                      <button
                        type="button"
                        onClick={() => setShowManualLinkIds((prev) => ({ ...prev, [wo.workOrderId]: !prev[wo.workOrderId] }))}
                        className="text-[11px] text-storm-300 hover:text-cyan-300 underline"
                      >
                        {showManualLink ? 'Hide manual link' : 'Link existing issue'}
                      </button>
                    )}
                  </div>

                  {showManualLink && !linkedKey && (
                    <div className="flex items-center gap-2 pt-1">
                      <input
                        type="text"
                        value={linkInputMap[wo.workOrderId] || ''}
                        onChange={(e) => setLinkInputMap({ ...linkInputMap, [wo.workOrderId]: e.target.value })}
                        placeholder="Jira key (e.g. PLAT-1234)"
                        className="bg-onyx-950 border border-onyx-700 rounded px-2.5 py-1 text-xs text-storm-100 placeholder-storm-600 focus:outline-none focus:border-cyan-500 w-48 font-mono"
                      />
                      <button
                        type="button"
                        onClick={() => handleBindJiraIssue(wo)}
                        className="px-3 py-1 bg-cyan-600 hover:bg-cyan-500 text-white rounded font-bold text-xs flex items-center gap-1 whitespace-nowrap"
                      >
                        <LinkIcon className="w-3 h-3" />
                        <span>Bind</span>
                      </button>
                    </div>
                  )}

                  {dispatchedLinks[wo.workOrderId]?.specialistSubtasks && dispatchedLinks[wo.workOrderId].specialistSubtasks!.length > 0 && (
                    <div className="p-2.5 rounded bg-emerald-950/30 border border-emerald-800/70 flex flex-wrap items-center gap-2">
                      <span className="text-[10px] font-bold text-emerald-300 uppercase">Subtasks:</span>
                      {dispatchedLinks[wo.workOrderId].specialistSubtasks!.map((sub) => (
                        <button
                          key={sub.issueKey}
                          type="button"
                          onClick={() => openJiraIssue(sub.issueKey, sub.issueUrl)}
                          className="px-2 py-0.5 rounded bg-onyx-950 border border-emerald-700/80 hover:border-cyan-400 text-[11px] text-emerald-200 flex items-center gap-1"
                        >
                          <span className="font-bold text-cyan-300 underline">{sub.issueKey}</span>
                          <span>· @{sub.displayName}</span>
                          <span className="text-storm-300">({sub.specialtyName})</span>
                        </button>
                      ))}
                    </div>
                  )}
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
                  <div className="p-6 text-center bg-onyx-900 border border-onyx-800 rounded-lg text-storm-300 font-mono text-xs">No real work orders yet: approve a decision in Step 2 to create one, then dispatch it here.</div>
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