import React, { useEffect, useRef, useState, lazy, Suspense } from 'react';
import { DeltaLogo } from '../common/DeltaLogo';
import {
  MapPin,
  PlayCircle,
  BarChart3,
  Ticket,
  ChevronLeft,
  ChevronRight,
  Menu,
  X,
  LayoutList,
  CloudRain,
  Lock,
  ChevronDown,
  ChevronUp
} from 'lucide-react';
import {
  IncidentWorkspaceProvider,
  useIncidentWorkspace,
  WorkspaceStage
} from '../../context/IncidentWorkspaceContext';
import { OverviewDistrictView } from './views/OverviewDistrictView';
import { FloodSimulationView } from './views/FloodSimulationView';
import { InterventionsView } from './views/InterventionsView';
const DecisionBriefingView = lazy(() => import('./views/DecisionBriefingView').then(module => ({ default: module.DecisionBriefingView })));
import { OperationalTicketsView } from './views/OperationalTicketsView';
import { IssuePanel } from '../jira/IssuePanel';
const GovernanceSettings = lazy(() => import('./GovernanceSettings').then(module => ({ default: module.GovernanceSettings })));
import { SiteReadinessCard } from './SiteReadinessCard';
import { isDemoWorkOrder } from '../../simulation/phase2Ux';
import { parseCustomCatchmentJson } from '../../simulation/customSandbox';

export type ShellTab = WorkspaceStage;

interface AppShellProps {
  onExitToLanding: () => void;
}

const PRIMARY_STAGES: {
  id: WorkspaceStage;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
  code: string;
}[] = [
  { id: 'simulation', label: '1. Simulate', shortLabel: 'Simulate', icon: PlayCircle, code: '01' },
  { id: 'interventions', label: '2. Decide', shortLabel: 'Decide', icon: BarChart3, code: '02' },
  { id: 'operations', label: '3. Dispatch', shortLabel: 'Dispatch', icon: Ticket, code: '03' }
];

const CatchmentSwitcher: React.FC = () => {
  const {
    activeCatchmentId,
    dataset,
    setActiveCatchmentId,
    setActiveStage,
    loadCustomCatchmentPreset
  } = useIncidentWorkspace();
  const [isOpen, setIsOpen] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const importInputRef = useRef<HTMLInputElement>(null);

  const catchmentOptions = [
    {
      id: 'boston-longwood',
      shortName: 'Boston Longwood',
      name: 'Boston Longwood Medical Area',
      description: 'USGS 3DEP LiDAR & OSM Reference - Boston OEM / BWSC District'
    },
    {
      id: 'sample-grid',
      shortName: 'Sample Grid',
      name: 'Sample Demonstration Grid',
      description: 'Screening Preset - Simplified 8x8 sample catchment'
    }
  ];

  const activeOption = activeCatchmentId === 'custom-catchment'
    ? {
        id: activeCatchmentId,
        shortName: dataset.catchmentName,
        name: dataset.catchmentName,
        description: 'Imported screening catchment'
      }
    : catchmentOptions.find(option => option.id === activeCatchmentId) || catchmentOptions[0];

  const handleSelect = (id: string) => {
    setImportError(null);
    setActiveCatchmentId(id);
    setIsOpen(false);
  };

  const handleCustomCatchmentFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const target = event.currentTarget;
    const file = target.files?.[0];
    if (!file) return;
    try {
      if (file.size > 2 * 1024 * 1024) {
        throw new Error('Invalid catchment preset: file exceeds the 2 MB import limit.');
      }
      const preset = parseCustomCatchmentJson(await file.text());
      loadCustomCatchmentPreset(preset);
      setActiveStage('simulation');
      setImportError(null);
      setIsOpen(false);
    } catch (error) {
      setImportError(error instanceof Error ? error.message : 'Unable to read the catchment preset.');
      setIsOpen(true);
    } finally {
      target.value = '';
    }
  };

  return (
    <div className="relative">
      <input
        ref={importInputRef}
        type="file"
        accept=".json,application/json"
        onChange={handleCustomCatchmentFile}
        className="hidden"
        aria-label="Import custom catchment JSON"
      />
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="flex max-w-[190px] items-center gap-2 px-2.5 py-1 rounded bg-onyx-950 border border-onyx-800 hover:border-onyx-700 text-[11px] font-sans text-storm-300 transition-all duration-200 ease-in-out truncate focus:outline-none focus:ring-2 focus:ring-safety-orange/30"
        aria-label={`Active district: ${activeOption.name}. Change district`}
        title="Each municipal EOC configures its own district. Boston Longwood is preloaded with real USGS/OSM terrain, with instant switching to another screening district or custom city grid."
      >
        <MapPin className="w-3.5 h-3.5 flex-shrink-0 text-storm-300" />
        <span className="text-storm-100 font-semibold truncate">
          {activeOption.shortName}
        </span>
        <ChevronDown className={`w-3 h-3 transition-transform duration-200 ease-in-out ${isOpen ? 'rotate-180' : ''}`} />
      </button>

      {isOpen && (
        <>
          <div 
            className="fixed inset-0 z-10 backdrop-blur-[1px]" 
            onClick={() => setIsOpen(false)}
          />
          <div className="absolute left-0 top-full mt-1 w-64 bg-onyx-900 border border-onyx-800 rounded-md shadow-xl z-20 animate-in fade-in slide-in-from-top-1 duration-200">
            <div className="py-1">
              {catchmentOptions.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => handleSelect(option.id)}
                  className={`w-full text-left px-3 py-2.5 text-sm transition-colors duration-150 ease-in-out ${
                    activeCatchmentId === option.id
                      ? 'bg-onyx-800 text-safety-orange'
                      : 'text-storm-200 hover:bg-onyx-850'
                  }`}
                >
                  <div className="font-medium">{option.shortName}</div>
                  <div className="text-xs text-storm-300 mt-0.5">{option.description}</div>
                </button>
              ))}
              <div className="border-t border-onyx-800 mt-1 pt-1">
                <button
                  type="button"
                  className="w-full text-left px-3 py-2.5 text-sm text-storm-300 hover:bg-onyx-850 hover:text-storm-100 transition-colors duration-150 ease-in-out flex items-center gap-2"
                  onClick={() => {
                    setActiveStage('simulation');
                    setImportError(null);
                    importInputRef.current?.click();
                  }}
                >
                  <MapPin className="w-4 h-4 flex-shrink-0" />
                  <span>Import Custom Catchment JSON...</span>
                </button>
              </div>
            </div>
            {importError && (
              <div role="alert" className="mx-2 mb-2 rounded border border-red-800 bg-red-950/60 p-2 text-[11px] text-red-200">
                {importError}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};

const AppShellInner: React.FC<AppShellProps> = ({ onExitToLanding }) => {
  const {
    activeStage,
    setActiveStage,
    activeProfile,
    activeScenarioHash,
    workOrders
  } = useIncidentWorkspace();

  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(false);
  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);
  const [overviewOpen, setOverviewOpen] = useState<boolean>(false);
  const [step2Tab, setStep2Tab] = useState<'comparison' | 'audit'>('comparison');
  const mainRef = useRef<HTMLElement>(null);
  const realWorkOrderCount = workOrders.filter((workOrder) => !isDemoWorkOrder(workOrder)).length;

  useEffect(() => {
    window.scrollTo(0, 0);
    if (mainRef.current) mainRef.current.scrollTop = 0;
  }, [activeStage]);

  const openBriefingDetails = () => {
    setStep2Tab('audit');
  };

  const profileShortLabel =
    activeProfile.id === 'reference-noaa-50yr'
      ? `NOAA 50-year · ${activeProfile.totalRainfallMm.toFixed(1)} mm`
      : `${activeProfile.totalRainfallMm.toFixed(1)} mm · ${activeProfile.durationHours} h`;

  const currentStageInfo =
    PRIMARY_STAGES.find((s) => s.id === activeStage) ||
    (activeStage === 'issue-panel'
      ? { id: 'issue-panel', label: 'Jira Issue Panel (Contextual)', code: 'JIRA' }
      : activeStage === 'briefing'
      ? PRIMARY_STAGES[1]
      : PRIMARY_STAGES[0]);

  return (
    <div className="min-h-[840px] bg-onyx-950 text-storm-100 flex flex-col font-sans selection:bg-safety-orange selection:text-white">
      {/* Compact Incident Status Header (Bound strictly to shared state) */}
      <header className="h-13 py-2 flex-shrink-0 bg-onyx-900 border-b border-onyx-800 flex items-center justify-between px-4 select-none z-40 gap-2 backdrop-blur-sm shadow-sm">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="md:hidden p-1.5 rounded-lg text-storm-300 hover:text-storm-100 hover:bg-onyx-800 transition-all duration-200 shadow-sm hover:shadow-md"
            aria-label="Toggle workspace navigation"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>

          <button type="button" className="flex-shrink-0 text-left" onClick={onExitToLanding} aria-label="DELTA home">
            <DeltaLogo size="sm" showLabel={true} />
          </button>

          <div className="h-4 w-[1px] bg-onyx-800 hidden sm:block" />

          {/* Catchment Switcher Dropdown */}
          <div className="hidden md:block md:relative">
            <CatchmentSwitcher />
          </div>

          {/* Active Rainfall Profile Indicator */}
          <button
            type="button"
            onClick={() => setActiveStage('simulation')}
            className="hidden lg:flex items-center gap-1.5 px-2.5 py-1 rounded bg-onyx-950 border border-onyx-800 hover:border-onyx-700 text-[11px] font-sans text-storm-300 transition-colors"
            title={`Active storm: ${activeProfile.name}`}
            aria-label={`Active storm: ${activeProfile.name}. Open simulation settings.`}
          >
            <CloudRain
              className={`w-3.5 h-3.5 flex-shrink-0 ${
                activeProfile.type === 'REGIONAL_NOAA_BENCHMARK' ? 'text-cyan-400' : 'text-safety-orange'
              }`}
            />
            <span className="truncate">Storm · {profileShortLabel}</span>
          </button>
        </div>

        <div className="flex items-center gap-3 flex-shrink-0">
          <SiteReadinessCard compact onOpenSettings={() => setSettingsOpen(true)} />
          <Suspense fallback={<div className="hidden">Loading settings...</div>}>
            <GovernanceSettings open={settingsOpen} onClose={() => setSettingsOpen(false)} />
          </Suspense>
        </div>
      </header>

      {/* Main Container: 3-Step Operational Flow */}
      <div className="flex-1 flex overflow-hidden relative">
        {/* Desktop Sidebar */}
        <aside
          className={`hidden md:flex flex-col bg-onyx-900 border-r border-onyx-800 transition-all duration-200 flex-shrink-0 ${
            sidebarCollapsed ? 'w-16' : 'w-60'
          }`}
        >
          <div className="p-3 border-b border-onyx-800 flex items-center justify-between">
            {!sidebarCollapsed && (
              <span className="font-sans text-[10px] text-storm-300 tracking-widest uppercase">
                Operational Workflow
              </span>
            )}
            <button
              type="button"
              onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
              className="p-1 rounded-lg hover:bg-onyx-800 text-storm-300 hover:text-storm-200 transition-all duration-200 mx-auto shadow-sm hover:shadow-md"
              title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {sidebarCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
            </button>
          </div>

          {/* Three primary operational steps */}
          <nav className="flex-1 py-3 px-2 space-y-1 overflow-y-auto" aria-label="Primary operational steps">
            {PRIMARY_STAGES.map((item) => {
              const Icon = item.icon;
              const isActive = activeStage === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveStage(item.id)}
                  className={`w-full flex items-center gap-2.5 px-2.5 py-2.5 rounded-lg text-left transition-all duration-200 relative group ${
                    isActive
                      ? 'bg-onyx-800 text-white border border-onyx-700 shadow-inner'
                      : 'text-storm-300 hover:text-storm-200 hover:bg-onyx-850/60 border border-transparent hover:border-onyx-750'
                  }`}
                  title={sidebarCollapsed ? `${item.code} ${item.label}` : undefined}
                >
                  {isActive && (
                    <span className="absolute left-0 top-1.5 bottom-1.5 w-1 bg-safety-orange rounded-r" />
                  )}
                  <Icon
                    className={`w-4 h-4 flex-shrink-0 ${
                      isActive ? 'text-safety-orange' : 'text-storm-300'
                    }`}
                  />
                  {!sidebarCollapsed && (
                    <div className="flex flex-col min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-medium tracking-tight leading-none truncate">
                          {item.label}
                        </span>
                        {item.id === 'operations' && realWorkOrderCount > 0 && (
                          <span className="text-[9px] font-sans px-1.5 py-0.5 rounded bg-onyx-950 border border-onyx-700 text-storm-300">
                            {realWorkOrderCount}
                          </span>
                        )}
                      </div>
                      <span className="font-sans text-[9px] text-storm-200 mt-1">
                        STEP {item.code}
                      </span>
                    </div>
                  )}
                </button>
              );
            })}

            {/* Contextual Integration Section */}
            <div className="pt-3 mt-3 border-t border-onyx-800">
              {!sidebarCollapsed && (
                <div className="px-2.5 pb-1.5 font-sans text-[9px] text-storm-200 uppercase tracking-widest">
                  Contextual Integration
                </div>
              )}
              <button
                type="button"
                onClick={() => setActiveStage('issue-panel')}
                className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left transition-all duration-200 relative group ${
                  activeStage === 'issue-panel'
                    ? 'bg-onyx-800 text-white border border-onyx-700 shadow-inner'
                    : 'text-storm-300 hover:text-storm-200 hover:bg-onyx-850/60 border border-transparent hover:border-onyx-750'
                }`}
                title="Jira Issue Panel"
              >
                <LayoutList
                  className={`w-4 h-4 flex-shrink-0 ${
                    activeStage === 'issue-panel' ? 'text-safety-orange' : 'text-storm-300'
                  }`}
                />
                {!sidebarCollapsed && (
                  <span className="text-xs font-medium truncate">Jira Issue Panel</span>
                )}
              </button>
            </div>
          </nav>

          {/* Bottom Lockout Guardrail */}
          <div className="p-3 border-t border-onyx-800 bg-onyx-950/60 backdrop-blur-sm">
            {!sidebarCollapsed ? (
              <div className="text-[10px] font-sans text-storm-300 space-y-1">
                <div className="flex items-center gap-1.5 text-red-300 font-semibold">
                  <Lock className="w-3 h-3 text-red-400" />
                  <span>HUMAN-APPROVED DISPATCH</span>
                </div>
                <div className="text-storm-200">Jira Work Orders · Workflow Gate</div>
              </div>
            ) : (
              <div className="flex justify-center" title="Human-approved Jira dispatch">
                <Lock className="w-3.5 h-3.5 text-red-400 transition-transform duration-300 group-hover:scale-110" />
              </div>
            )}
          </div>
        </aside>

        {/* Mobile Slide-out Navigation */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 md:hidden flex">
            <div className="fixed inset-0 bg-onyx-950/80 backdrop-blur-sm" onClick={() => setMobileMenuOpen(false)} />
            <div className="relative w-64 bg-onyx-900 border-r border-onyx-800 flex flex-col h-full z-10 p-4">
              <div className="flex items-center justify-between mb-5">
                <DeltaLogo size="sm" />
                <button type="button" onClick={() => setMobileMenuOpen(false)} className="text-storm-300">
                  <X className="w-5 h-5" />
                </button>
              </div>
              <nav className="space-y-1.5">
                {PRIMARY_STAGES.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeStage === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setActiveStage(item.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all duration-200 ${
                        isActive
                          ? 'bg-onyx-800 text-white border-l-2 border-safety-orange shadow-inner'
                          : 'text-storm-300 hover:text-storm-200 hover:bg-onyx-850/60'
                      }`}
                    >
                      <Icon className={`w-4 h-4 ${isActive ? 'text-safety-orange' : 'text-storm-300'}`} />
                      <span>{item.code}. {item.shortLabel}</span>
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => {
                    setActiveStage('issue-panel');
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium border-t border-onyx-800 mt-2 pt-3 transition-all duration-200 ${
                    activeStage === 'issue-panel'
                      ? 'bg-onyx-800 text-white border-l-2 border-safety-orange shadow-inner'
                      : 'text-storm-300 hover:text-storm-200 hover:bg-onyx-850/60'
                  }`}
                >
                  <LayoutList className="w-4 h-4 text-storm-300" />
                  <span>Jira Issue Panel</span>
                </button>
              </nav>
            </div>
          </div>
        )}

        {/* Main Workspace Canvas Container */}
        <main ref={mainRef} className="flex-1 overflow-y-auto bg-onyx-950 flex flex-col">
          {/* Current stage label only — navigation lives solely in the sidebar (deduped) */}
          <div className="px-4 py-2 border-b border-onyx-850 bg-onyx-900/50 flex items-center justify-between gap-2 text-[11px] font-sans flex-shrink-0 backdrop-blur-sm">
            <span className="uppercase text-storm-200 font-bold tracking-wider">{currentStageInfo.label}</span>
            <span className="text-storm-200 hidden sm:inline text-[10px]">Use the sidebar to move between steps</span>
          </div>

          {/* Active Stage View */}
          <div className="flex-1 p-4 min-h-0 flex flex-col gap-4">
            <details
              open={overviewOpen}
              onToggle={(event) => setOverviewOpen(event.currentTarget.open)}
              className="mb-3 rounded-lg border border-onyx-800 bg-onyx-900/80 backdrop-blur-sm shadow-sm"
            >
              <summary className="list-none flex cursor-pointer items-center justify-between gap-2 px-3 py-2.5 text-[11px] font-sans font-bold uppercase tracking-wider text-storm-200 hover:text-white transition-colors duration-200">
                <span className="flex items-center gap-2">
                  <MapPin className="h-3.5 w-3.5 text-cyan-300" />
                  Catchment overview &amp; data notes
                </span>
                <span className="inline-flex items-center gap-1 text-[10px] font-mono text-cyan-300">
                  <span>{overviewOpen ? 'Collapse' : 'Expand'}</span>
                  {overviewOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                </span>
              </summary>
              {overviewOpen && (
                <div className="min-h-[65vh] border-t border-onyx-800 p-4">
                  <OverviewDistrictView onNavigateToSimulation={() => {
                    setActiveStage('simulation');
                    setOverviewOpen(false);
                  }} />
                </div>
              )}
            </details>

            {activeStage === 'simulation' && (
              <div className="w-full rounded-xl border border-onyx-800 bg-onyx-900/80 p-4 sm:p-5 backdrop-blur-sm shadow-lg transition-all duration-300">
                <FloodSimulationView />
              </div>
            )}

            {activeStage === 'interventions' && (
              <div className="w-full rounded-xl border border-onyx-800 bg-onyx-900/80 p-4 sm:p-5 backdrop-blur-sm shadow-lg transition-all duration-300">
                <div className="inline-flex bg-onyx-900 border border-onyx-800 rounded-lg p-1 gap-1" role="tablist" aria-label="Step 2 decision views">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={step2Tab === 'comparison'}
                    onClick={() => setStep2Tab('comparison')}
                    className={`px-3.5 py-1.5 rounded-md text-xs font-mono font-bold transition-colors ${
                      step2Tab === 'comparison'
                        ? 'bg-safety-orange text-white shadow-sm'
                        : 'text-storm-300 hover:text-white hover:bg-onyx-850'
                    }`}
                  >
                    Plan Comparison
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={step2Tab === 'audit'}
                    onClick={() => setStep2Tab('audit')}
                    className={`px-3.5 py-1.5 rounded-md text-xs font-mono font-bold transition-colors ${
                      step2Tab === 'audit'
                        ? 'bg-cyan-700 text-white shadow-sm'
                        : 'text-storm-300 hover:text-white hover:bg-onyx-850'
                    }`}
                  >
                    Audit, Stress Matrix &amp; Export
                  </button>
                </div>

                <div className="mt-4 w-full">
                  {step2Tab === 'comparison' ? (
                    <InterventionsView onNavigateToDecisions={openBriefingDetails} />
                  ) : (
                    <Suspense fallback={<div className="text-xs font-mono text-storm-300 p-4">Loading audit &amp; stress matrix...</div>}>
                      <DecisionBriefingView
                        embeddedInAuditTab
                        onNavigateToTab={(tab: string) => {
                          if (tab === 'overview' || tab === 'simulation') setActiveStage('simulation');
                          else if (tab === 'tickets') setActiveStage('operations');
                          else {
                            setActiveStage('interventions');
                            setStep2Tab('comparison');
                          }
                        }}
                      />
                    </Suspense>
                  )}
                </div>
              </div>
            )}

            {activeStage === 'operations' && (
              <div className="rounded-xl border border-onyx-800 bg-onyx-900/80 p-4 sm:p-5 backdrop-blur-sm shadow-lg transition-all duration-300">
                <OperationalTicketsView />
              </div>
            )}

            {activeStage === 'issue-panel' && (
              <div className="space-y-4 max-w-5xl w-full mx-auto">
                <div className="flex flex-wrap items-center justify-between gap-2 bg-onyx-900 border border-onyx-800 px-3.5 py-2.5 rounded-lg font-sans text-xs text-storm-300 backdrop-blur-sm shadow-sm">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-safety-orange animate-pulse" />
                    <span>JIRA ISSUE PANEL CONTEXTUAL INTEGRATION</span>
                  </div>
                  <div className="text-[11px] text-storm-300">
                    Contextual panel preview · Scenario Hash:{' '}
                    <code className="text-cyan-300 font-mono">{activeScenarioHash || 'Computing'}</code>
                  </div>
                </div>
                <div className="rounded-xl border border-onyx-800 bg-onyx-900/80 p-4 sm:p-5 backdrop-blur-sm shadow-lg transition-all duration-300">
                  <IssuePanel
                    darkTheme
                    latestDispatchedIssueKey={
                      workOrders
                        .filter((w) => !isDemoWorkOrder(w) && w.jiraIntegration?.linkedIssueKey)
                        .slice()
                        .sort((a, b) => Date.parse(b.jiraIntegration?.linkedAt || b.createdAt || '') - Date.parse(a.jiraIntegration?.linkedAt || a.createdAt || ''))[0]?.jiraIntegration?.linkedIssueKey
                    }
                    onOpenFullApp={() => setActiveStage('interventions')}
                  />
                </div>
              </div>
            )}
          </div>
        </main>
      </div>
    </div>
  );
};

export const AppShell: React.FC<AppShellProps> = (props) => {
  return (
    <IncidentWorkspaceProvider>
      <AppShellInner {...props} />
    </IncidentWorkspaceProvider>
  );
};
