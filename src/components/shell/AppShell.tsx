import React, { useRef, useState, lazy, Suspense } from 'react';
import { DeltaLogo } from '../common/DeltaLogo';
import {
  MapPin,
  PlayCircle,
  BarChart3,
  Ticket,
  ChevronLeft,
  ChevronRight,
  Home,
  Menu,
  X,
  User,
  LayoutList,
  AlertOctagon,
  CloudRain,
  Lock,
  ChevronDown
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
import { LiveContextStatus } from './LiveContextStatus';
const GovernanceSettings = lazy(() => import('./GovernanceSettings').then(module => ({ default: module.GovernanceSettings })));
import { SiteReadinessCard } from './SiteReadinessCard';
import { isDemoWorkOrder } from '../../simulation/phase2Ux';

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
  const { activeCatchmentId, setActiveCatchmentId } = useIncidentWorkspace();
  const [isOpen, setIsOpen] = useState(false);

  const catchmentOptions = [
    {
      id: 'boston-longwood',
      name: 'Boston Longwood Medical Area',
      description: 'USGS 3DEP LiDAR & OSM Reference'
    },
    {
      id: 'cedar-creek-demo',
      name: 'Cedar Creek Demonstration Grid',
      description: 'Screening Preset - Simplified 8x8 catchment'
    }
  ];

  const activeOption = catchmentOptions.find(option => option.id === activeCatchmentId) || catchmentOptions[0];

  const handleSelect = (id: string) => {
    setActiveCatchmentId(id);
    setIsOpen(false);
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-2 px-2.5 py-1 rounded bg-onyx-950 border border-onyx-800 hover:border-onyx-700 text-[11px] font-sans text-storm-300 transition-all duration-200 ease-in-out truncate focus:outline-none focus:ring-2 focus:ring-safety-orange/30"
      >
        <span className="w-1.5 h-1.5 rounded-full bg-safety-orange flex-shrink-0 animate-pulse" />
        <span className="text-storm-100 font-semibold uppercase truncate">
          {activeOption.name}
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
                  <div className="font-medium">{option.name}</div>
                  <div className="text-xs text-storm-400 mt-0.5">{option.description}</div>
                </button>
              ))}
              <div className="border-t border-onyx-800 mt-1 pt-1">
                <button
                  type="button"
                  className="w-full text-left px-3 py-2.5 text-sm text-storm-300 hover:bg-onyx-850 hover:text-storm-100 transition-colors duration-150 ease-in-out flex items-center gap-2"
                  onClick={() => {
                    // TODO: Implement custom catchment import
                    setIsOpen(false);
                  }}
                >
                  <MapPin className="w-4 h-4 flex-shrink-0" />
                  <span>Import Custom Catchment JSON...</span>
                </button>
              </div>
            </div>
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
    activeDisruptions,
    activeScenarioHash,
    workOrders,
    canvasLayers,
    toggleCanvasLayer
  } = useIncidentWorkspace();

  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(false);
  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);
  const [overviewOpen, setOverviewOpen] = useState<boolean>(false);
  const [briefingOpen, setBriefingOpen] = useState<boolean>(false);
  const briefingDetailsRef = useRef<HTMLDetailsElement>(null);
  const realWorkOrderCount = workOrders.filter((workOrder) => !isDemoWorkOrder(workOrder)).length;

  // Ensure Flow Vectors layer is ON by default in Step 1 (Simulate)
  React.useEffect(() => {
    if (activeStage === 'simulation' && !canvasLayers.vectors) {
      toggleCanvasLayer('vectors');
    }
  }, [activeStage, canvasLayers.vectors, toggleCanvasLayer]);

  const openBriefingDetails = () => {
    setBriefingOpen(true);
    window.requestAnimationFrame(() => {
      briefingDetailsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  const profileShortLabel =
    activeProfile.id === 'reference-noaa-50yr'
      ? 'NOAA 50-YR BENCHMARK (104.2mm)'
      : `${activeProfile.totalRainfallMm.toFixed(1)}mm / ${activeProfile.durationHours}h SYNTHETIC`;

  const currentStageInfo =
    PRIMARY_STAGES.find((s) => s.id === activeStage) ||
    (activeStage === 'issue-panel'
      ? { id: 'issue-panel', label: 'Jira Issue Panel (Contextual)', code: 'JIRA' }
      : activeStage === 'briefing'
      ? PRIMARY_STAGES[1]
      : PRIMARY_STAGES[0]);

  return (
    <div className="h-screen bg-onyx-950 text-storm-100 flex flex-col font-sans selection:bg-safety-orange selection:text-white overflow-hidden">
      {/* Compact Incident Status Header (Bound strictly to shared state) */}
      <header className="h-13 py-2 flex-shrink-0 bg-onyx-900 border-b border-onyx-800 flex items-center justify-between px-4 select-none z-40 gap-2 backdrop-blur-sm shadow-sm">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="md:hidden p-1.5 rounded-lg text-storm-400 hover:text-storm-100 hover:bg-onyx-800 transition-all duration-200 shadow-sm hover:shadow-md"
            aria-label="Toggle workspace navigation"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>

          <div className="cursor-pointer flex-shrink-0" onClick={onExitToLanding}>
            <DeltaLogo size="sm" showLabel={true} />
          </div>

          <div className="h-4 w-[1px] bg-onyx-800 hidden sm:block" />

          {/* Catchment Switcher Dropdown */}
          <div className="hidden md:relative">
            <CatchmentSwitcher />
          </div>

          {/* Active Rainfall Profile Indicator */}
          <button
            type="button"
            onClick={() => setActiveStage('simulation')}
            className="hidden lg:flex items-center gap-1.5 px-2.5 py-1 rounded bg-onyx-950 border border-onyx-800 hover:border-onyx-700 text-[11px] font-sans text-storm-300 transition-colors"
            title={activeProfile.name}
          >
            <CloudRain
              className={`w-3.5 h-3.5 flex-shrink-0 ${
                activeProfile.type === 'REGIONAL_NOAA_BENCHMARK' ? 'text-cyan-400' : 'text-safety-orange'
              }`}
            />
            <span className="truncate">{profileShortLabel}</span>
          </button>

          {/* Active Disruption State Indicator */}
          <button
            type="button"
            onClick={() => setActiveStage('simulation')}
            className={`hidden xl:flex items-center gap-1.5 px-2.5 py-1 rounded border text-[11px] font-sans transition-colors ${
              activeDisruptions.length > 0
                ? 'bg-safety-orange/15 border-safety-orange/40 text-safety-orange'
                : 'bg-emerald-950/40 border-emerald-800/50 text-emerald-300'
            }`}
          >
            <AlertOctagon className="w-3.5 h-3.5 flex-shrink-0" />
            <span>
              {activeDisruptions.length > 0
                ? `${activeDisruptions.length} DISRUPTION${activeDisruptions.length > 1 ? 'S' : ''} ACTIVE`
                : 'NOMINAL DRAINAGE'}
            </span>
          </button>
        </div>

        {/* Right Controls & Governance Status */}
        <div className="flex items-center gap-2 flex-shrink-0">
          <LiveContextStatus />
          <SiteReadinessCard compact onOpenSettings={() => setSettingsOpen(true)} />

          {/* Contextual Jira Issue Panel Trigger */}
          <button
            type="button"
            onClick={() => setActiveStage(activeStage === 'issue-panel' ? 'operations' : 'issue-panel')}
            className={`hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded border text-[11px] font-sans transition-colors ${
              activeStage === 'issue-panel'
                ? 'bg-safety-orange/20 border-safety-orange text-safety-orange font-bold'
                : 'bg-onyx-950 border-onyx-800 text-storm-300 hover:text-white hover:border-onyx-700'
            }`}
            title="Inspect contextual Jira Issue Panel integration"
          >
            <LayoutList className="w-3.5 h-3.5" />
            <span>Jira Panel</span>
          </button>

          <button type="button" onClick={() => setSettingsOpen(true)} className="hidden sm:flex items-center gap-1.5 font-sans text-[11px] text-storm-300 px-2.5 py-1 bg-onyx-950 rounded border border-onyx-800 hover:border-onyx-600" title="Governance settings and judge seed">
            <User className="w-3.5 h-3.5 text-storm-400" />
            <span className="text-storm-200 font-medium">Duty Incident Commander · Settings</span>
          </button>
          <Suspense fallback={<div className="hidden">Loading settings...</div>}>
            <GovernanceSettings open={settingsOpen} onClose={() => setSettingsOpen(false)} />
          </Suspense>

          <button
            type="button"
            onClick={onExitToLanding}
            className="flex items-center gap-1.5 text-[11px] font-sans text-storm-300 hover:text-storm-100 hover:bg-onyx-850 px-2.5 py-1 rounded border border-onyx-800 transition-colors"
            title="Return to Public Landing Page"
          >
            <Home className="w-3.5 h-3.5 text-safety-orange" />
            <span className="hidden sm:inline">LANDING</span>
          </button>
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
              <span className="font-sans text-[10px] text-storm-400 tracking-widest uppercase">
                Operational Workflow
              </span>
            )}
            <button
              type="button"
              onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
              className="p-1 rounded-lg hover:bg-onyx-800 text-storm-400 hover:text-storm-200 transition-all duration-200 mx-auto shadow-sm hover:shadow-md"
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
                      : 'text-storm-400 hover:text-storm-200 hover:bg-onyx-850/60 border border-transparent hover:border-onyx-750'
                  }`}
                  title={sidebarCollapsed ? `${item.code} ${item.label}` : undefined}
                >
                  {isActive && (
                    <span className="absolute left-0 top-1.5 bottom-1.5 w-1 bg-safety-orange rounded-r" />
                  )}
                  <Icon
                    className={`w-4 h-4 flex-shrink-0 ${
                      isActive ? 'text-safety-orange' : 'text-storm-400'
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
                      <span className="font-sans text-[9px] text-storm-500 mt-1">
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
                <div className="px-2.5 pb-1.5 font-sans text-[9px] text-storm-500 uppercase tracking-widest">
                  Contextual Integration
                </div>
              )}
              <button
                type="button"
                onClick={() => setActiveStage('issue-panel')}
                className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left transition-all duration-200 relative group ${
                  activeStage === 'issue-panel'
                    ? 'bg-onyx-800 text-white border border-onyx-700 shadow-inner'
                    : 'text-storm-400 hover:text-storm-200 hover:bg-onyx-850/60 border border-transparent hover:border-onyx-750'
                }`}
                title="Jira Issue Panel"
              >
                <LayoutList
                  className={`w-4 h-4 flex-shrink-0 ${
                    activeStage === 'issue-panel' ? 'text-safety-orange' : 'text-storm-400'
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
              <div className="text-[10px] font-sans text-storm-400 space-y-1">
                <div className="flex items-center gap-1.5 text-red-300 font-semibold">
                  <Lock className="w-3 h-3 text-red-400" />
                  <span>HUMAN-APPROVED DISPATCH</span>
                </div>
                <div className="text-storm-500">Jira Work Orders · Workflow Gate</div>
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
                <button type="button" onClick={() => setMobileMenuOpen(false)} className="text-storm-400">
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
                          : 'text-storm-400 hover:text-storm-200 hover:bg-onyx-850/60'
                      }`}
                    >
                      <Icon className={`w-4 h-4 ${isActive ? 'text-safety-orange' : 'text-storm-400'}`} />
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
                      : 'text-storm-400 hover:text-storm-200 hover:bg-onyx-850/60'
                  }`}
                >
                  <LayoutList className="w-4 h-4 text-storm-400" />
                  <span>Jira Issue Panel</span>
                </button>
              </nav>
            </div>
          </div>
        )}

        {/* Main Workspace Canvas Container */}
        <main className="flex-1 overflow-y-auto bg-onyx-950 flex flex-col">
          {/* Current stage label only — navigation lives solely in the sidebar (deduped) */}
          <div className="px-4 py-2 border-b border-onyx-850 bg-onyx-900/50 flex items-center justify-between gap-2 text-[11px] font-sans flex-shrink-0 backdrop-blur-sm">
            <span className="uppercase text-storm-200 font-bold tracking-wider">{currentStageInfo.label}</span>
            <span className="text-storm-500 hidden sm:inline text-[10px]">Use the sidebar to move between steps</span>
          </div>

          {/* Active Stage View */}
          <div className="flex-1 p-4 min-h-0 flex flex-col gap-4">
            <details
              open={overviewOpen}
              onToggle={(event) => setOverviewOpen(event.currentTarget.open)}
              className="mb-3 rounded-lg border border-onyx-800 bg-onyx-900/80 backdrop-blur-sm shadow-sm"
            >
              <summary className="flex cursor-pointer items-center gap-2 px-3 py-2.5 text-[11px] font-sans font-bold uppercase tracking-wider text-storm-300 hover:text-white transition-colors duration-200">
                <MapPin className="h-3.5 w-3.5 text-cyan-300" />
                Catchment overview &amp; data notes
              </summary>
              {overviewOpen && (
                <div className="min-h-[65vh] border-t border-onyx-800 p-3">
                  <OverviewDistrictView onNavigateToSimulation={() => {
                    setActiveStage('simulation');
                    setOverviewOpen(false);
                  }} />
                </div>
              )}
            </details>

            {activeStage === 'simulation' && (
              <div className="rounded-xl border border-onyx-800 bg-onyx-900/80 backdrop-blur-sm shadow-lg transition-all duration-300">
                <FloodSimulationView />
              </div>
            )}

            {activeStage === 'interventions' && (
              <div className="space-y-4">
                <div className="rounded-xl border border-onyx-800 bg-onyx-900/80 backdrop-blur-sm shadow-lg transition-all duration-300">
                  <InterventionsView onNavigateToDecisions={openBriefingDetails} />
                </div>
                <details
                  ref={briefingDetailsRef}
                  open={briefingOpen}
                  onToggle={(event) => setBriefingOpen(event.currentTarget.open)}
                  className="rounded-lg border border-onyx-800 bg-onyx-900/80 backdrop-blur-sm shadow-sm transition-all duration-300 hover:border-onyx-700"
                >
                  <summary className="cursor-pointer px-3 py-2.5 text-[11px] font-sans font-bold uppercase tracking-wider text-storm-300 hover:text-white transition-colors duration-200 rounded-t-lg">
                    Decision records, audit &amp; export
                  </summary>
                  {briefingOpen && (
                    <div className="min-h-[65vh] border-t border-onyx-800 p-3">
                      <Suspense fallback={<div>Loading decision records...</div>}>
                        <DecisionBriefingView
                          onNavigateToTab={(tab: string) => {
                            if (tab === 'overview' || tab === 'simulation') setActiveStage('simulation');
                            else if (tab === 'tickets') setActiveStage('operations');
                            else setActiveStage('interventions');
                          }}
                        />
                      </Suspense>
                    </div>
                  )}
                </details>
              </div>
            )}

            {activeStage === 'operations' && (
              <div className="rounded-xl border border-onyx-800 bg-onyx-900/80 backdrop-blur-sm shadow-lg transition-all duration-300">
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
                  <div className="text-[11px] text-storm-400">
                    Contextual panel preview · Scenario Hash:{' '}
                    <code className="text-cyan-300 font-mono">{activeScenarioHash || 'Computing'}</code>
                  </div>
                </div>
                <div className="rounded-xl border border-onyx-800 bg-onyx-900/80 backdrop-blur-sm shadow-lg transition-all duration-300">
                  <IssuePanel onOpenFullApp={() => setActiveStage('interventions')} />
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
