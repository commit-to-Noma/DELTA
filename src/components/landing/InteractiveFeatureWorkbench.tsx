import React, { useMemo, useState } from 'react';
import {
  Layers,
  AlertOctagon,
  HeartHandshake,
  Sparkles,
  FileCheck,
  RotateCcw,
  CheckCircle2,
  Lock,
  Info
} from 'lucide-react';
import { loadBostonCatchment } from '../../data/catchmentLoader';

export const InteractiveFeatureWorkbench: React.FC = () => {
  const dataset = useMemo(() => loadBostonCatchment(), []);
  const { nx, ny, dx, dy } = dataset.metadata.grid;
  const hospitalNames = useMemo(
    () => dataset.criticalFacilities.map((f) => f.name),
    [dataset.criticalFacilities]
  );

  const [activeModuleId, setActiveModuleId] = useState<string>('district');
  const [simulatedBlockage, setSimulatedBlockage] = useState<boolean>(false);
  const [replannedStep, setReplannedStep] = useState<boolean>(false);

  const resetReplanningDemo = () => {
    setSimulatedBlockage(false);
    setReplannedStep(false);
  };

  const triggerBlockage = () => {
    setSimulatedBlockage(true);
    setTimeout(() => {
      setReplannedStep(true);
    }, 400);
  };

  return (
    <section id="features" className="scroll-mt-16 py-20 bg-onyx-950 border-b border-onyx-800/80">
      <div data-reveal className="delta-reveal max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Section Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between mb-12">
          <div>
            <div className="flex items-center gap-2 text-xs font-mono text-storm-200 tracking-widest uppercase mb-2">
              <span className="w-1.5 h-1.5 rounded-full bg-storm-300" />
              <span>02 // OPERATIONAL ARCHITECTURE</span>
            </div>
            <h2 className="text-3xl sm:text-4xl font-display font-bold text-storm-50 tracking-tight">
              Interactive Feature Workbench
            </h2>
          </div>
          <div className="mt-4 md:mt-0 flex items-center gap-2 text-xs font-mono text-storm-200 bg-onyx-900 px-3 py-1.5 rounded border border-onyx-800">
            <Info className="w-3.5 h-3.5 text-hydro-500" />
            <span>SELECT SUBSYSTEM TO INSPECT ARCHITECTURE</span>
          </div>
        </div>

        {/* Tactical Subsystem Selector Tabs */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2 mb-8">
          {[
            { id: 'district', code: 'MOD-01', label: 'Terrain & Assets', icon: Layers },
            { id: 'disruptions', code: 'MOD-02', label: 'Disruption & Replan', icon: AlertOctagon },
            { id: 'hospital', code: 'MOD-03', label: 'Hospital Screening', icon: HeartHandshake },
            { id: 'rovo', code: 'MOD-04', label: 'Rovo Accountable AI', icon: Sparkles },
            { id: 'decision', code: 'MOD-05', label: 'Decision Record & JSM', icon: FileCheck },
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeModuleId === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveModuleId(tab.id)}
                className={`p-3.5 text-left rounded transition-all duration-200 border flex flex-col justify-between ${
                  isActive
                    ? 'bg-onyx-850 border-safety-orange text-storm-50 shadow-safety'
                    : 'bg-onyx-900 border-onyx-800 text-storm-200 hover:bg-onyx-850 hover:text-storm-50'
                }`}
              >
                <div className="flex items-center justify-between mb-2">
                  <span className={`font-mono text-xs ${isActive ? 'text-safety-orange font-bold' : 'text-storm-300'}`}>
                    {tab.code}
                  </span>
                  <Icon className={`w-4 h-4 ${isActive ? 'text-safety-orange' : 'text-storm-300'}`} />
                </div>
                <div className="font-display font-semibold text-sm tracking-tight">
                  {tab.label}
                </div>
              </button>
            );
          })}
        </div>

        {/* Workbench Panel Inspector */}
        <div className="bg-onyx-900 rounded border border-onyx-800 overflow-hidden shadow-tactical">
          {/* Top Panel Bar */}
          <div className="bg-onyx-950 px-5 py-3 border-b border-onyx-800 flex items-center justify-between text-xs font-mono">
            <div className="flex items-center gap-3">
              <span className="w-2 h-2 rounded-full bg-hydro-500" />
              <span className="text-storm-200 uppercase font-semibold">
                SUBSYSTEM: {activeModuleId.toUpperCase()}
              </span>
              <span className="text-onyx-700">|</span>
              <span className="text-storm-300">STATIC PREVIEW (ILLUSTRATIVE UI STATE)</span>
            </div>
            <div className="text-xs text-storm-300 hidden sm:block">
              STATIC PREVIEW
            </div>
          </div>

          <div key={activeModuleId} className="delta-panel-enter p-6 sm:p-8">
            {/* MODULE 1: Terrain & Infrastructure Grid */}
            {activeModuleId === 'district' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
                <div className="lg:col-span-5 space-y-4">
                  <div className="font-mono text-xs text-storm-200 font-semibold tracking-wider">
                    USGS 3DEP + CUSTOM CATCHMENT IMPORT
                  </div>
                  <h3 className="text-2xl font-display font-bold text-storm-100">
                    Packaged District &amp; Custom Grid Support
                  </h3>
                  <p className="text-sm text-storm-300 leading-relaxed font-sans">
                    DELTA loads the Boston Longwood USGS 3DEP / OpenStreetMap reference catchment ({nx}×{ny}) with terrain elevations, modelled culverts, road corridors, and {hospitalNames.length} hospital campuses, or imports custom municipal JSON/GeoJSON grids.
                  </p>
                  <div className="grid grid-cols-2 gap-3 pt-2">
                    <div className="bg-onyx-950 p-3 rounded border border-onyx-800">
                      <div className="font-mono text-xs text-storm-300">RESOLUTION</div>
                      <div className="font-mono text-sm text-storm-100 font-bold">
                        {dx.toFixed(1)}m × {dy.toFixed(1)}m Grid ({nx}×{ny})
                      </div>
                    </div>
                    <div className="bg-onyx-950 p-3 rounded border border-onyx-800">
                      <div className="font-mono text-xs text-storm-300">CATCHMENT SUPPORT</div>
                      <div className="font-mono text-sm text-storm-100 font-bold">Boston + Custom JSON</div>
                    </div>
                  </div>
                </div>

                <div className="lg:col-span-7 bg-onyx-950 p-5 rounded border border-onyx-800/80 font-mono text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-onyx-800 mb-4 text-storm-300">
                    <span>SECTOR: {dataset.catchmentId.toUpperCase()}</span>
                    <span>42.3415° N, 71.1080° W (EPSG:26986)</span>
                  </div>

                  {/* Visual Topographic Grid Illustration */}
                  <div className="grid grid-cols-6 gap-2 text-center text-xs mb-4">
                    {Array.from({ length: 24 }).map((_, i) => {
                      const r = Math.min(ny - 1, Math.floor(i / 6) * 10);
                      const c = Math.min(nx - 1, (i % 6) * 10);
                      const elevation = (dataset.elevationMatrix[r]?.[c] ?? 10).toFixed(1);
                      const isHospital = i === 14;
                      const isCulvert = i === 8 || i === 19;
                      return (
                        <div
                          key={i}
                          className={`p-2 rounded border flex flex-col justify-between h-14 ${
                            isHospital
                              ? 'bg-onyx-850 border-storm-300 text-storm-100'
                              : isCulvert
                              ? 'bg-blue-950/60 border-blue-500/80 text-blue-200'
                              : 'bg-onyx-900 border-onyx-800 text-storm-300'
                          }`}
                        >
                          <span className="text-xs opacity-80">
                            {isHospital ? 'HOSP' : isCulvert ? 'DRAIN' : `Z${i}`}
                          </span>
                          <span className="font-semibold">{elevation}m</span>
                        </div>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-storm-200 pt-2 border-t border-onyx-800">
                    <span className="flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-storm-200" /> Hospital Core Zone
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-hydro-500" /> Storm Water Culvert
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-storm-500" /> Terrain Grid Node
                    </span>
                  </div>
                </div>
              </div>
            )}

            {/* MODULE 2: Disruption & The Replanning Moment */}
            {activeModuleId === 'disruptions' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
                <div className="lg:col-span-5 space-y-4">
                  <div className="font-mono text-xs text-storm-200 font-semibold tracking-wider">
                    AUTO-SUGGEST PLACEMENT &amp; LIVE DISRUPTIONS
                  </div>
                  <h3 className="text-2xl font-display font-bold text-storm-100">
                    In-Flight Dynamic Replanning
                  </h3>
                  <p className="text-sm text-storm-300 leading-relaxed font-sans">
                    Toggle mid-storm culvert blockages or pump failures, or run deterministic Auto-Suggest Placement with vector asset overlays. DELTA recomputes modeled terrain depths and updates plan comparisons; this screening does not verify hospital or route access.
                  </p>

                  <div className="pt-2 flex items-center gap-3">
                    <button
                      onClick={triggerBlockage}
                      disabled={simulatedBlockage}
                      className={`font-mono text-xs px-4 py-2.5 rounded font-semibold transition-all border flex items-center gap-2 ${
                        simulatedBlockage
                          ? 'bg-onyx-800 text-storm-300 opacity-75 border-onyx-700 cursor-not-allowed'
                          : 'bg-safety-orange hover:bg-safety-hover text-white border-safety-dark shadow-tactical active:scale-95'
                      }`}
                    >
                      <AlertOctagon className="w-4 h-4" />
                      <span>PREVIEW CULVERT CLOG</span>
                    </button>

                    {simulatedBlockage && (
                      <button
                        onClick={resetReplanningDemo}
                        className="font-mono text-xs px-3 py-2.5 rounded bg-onyx-850 hover:bg-onyx-800 text-storm-200 border border-onyx-700 flex items-center gap-1.5"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>RESET</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="lg:col-span-7 bg-onyx-950 p-5 rounded border border-onyx-800/80 font-mono text-xs space-y-4">
                  <div className="flex items-center justify-between pb-3 border-b border-onyx-800 text-storm-300">
                    <span>STATE: {simulatedBlockage ? 'DISRUPTION PREVIEW' : 'NOMINAL PREVIEW'}</span>
                    <span className={simulatedBlockage ? 'text-safety-orange font-bold' : 'text-storm-200'}>
                      {simulatedBlockage ? 'STATIC PREVIEW — DISRUPTION SHOWN' : 'STATIC PREVIEW'}
                    </span>
                  </div>

                  {/* Recommendation Card Before / After */}
                  <div className="space-y-3">
                    <div className={`p-4 rounded border transition-all ${
                      simulatedBlockage && replannedStep
                        ? 'bg-onyx-900 border-onyx-800 opacity-50'
                        : 'bg-onyx-900 border-onyx-700 shadow-tactical'
                    }`}>
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-storm-200 font-bold">BASELINE COMPARISON // STATIC PREVIEW</span>
                        <span className="text-xs text-storm-300">ILLUSTRATIVE</span>
                      </div>
                      <div className="text-storm-100 font-sans text-sm">
                        Compare barrier, pump, and culvert scenarios against baseline
                      </div>
                      <div className="text-storm-300 text-xs mt-1 font-mono">
                        Outputs: modeled depth, storage, and road-depth screening tiers
                      </div>
                    </div>

                    {simulatedBlockage && (
                      <div className={`p-4 rounded border transition-all ${
                        replannedStep
                          ? 'bg-safety-muted border-safety-orange shadow-safety'
                          : 'bg-onyx-900 border-onyx-800'
                      }`}>
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-safety-orange font-bold flex items-center gap-1.5">
                            <AlertOctagon className="w-3.5 h-3.5" />
                            <span>REPLANNING PREVIEW // DISRUPTION APPLIED</span>
                          </span>
                          <span className="text-xs text-safety-orange font-bold">STATIC PREVIEW</span>
                        </div>
                        <div className="text-storm-50 font-sans text-sm font-medium">
                          Open the Command Center to run the real 2D solver on this disruption
                        </div>
                        <div className="text-storm-300 text-xs mt-1 font-mono">
                          Modeled outputs do not verify hospital access or certify field routes.
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* MODULE 3: Hospital Site Screening */}
            {activeModuleId === 'hospital' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
                <div className="lg:col-span-5 space-y-4">
                  <div className="font-mono text-xs text-storm-200 font-semibold tracking-wider">
                    BEFORE / AFTER COMPARISON &amp; ACCESS SCREENING
                  </div>
                  <h3 className="text-2xl font-display font-bold text-storm-100">
                    Hospital Sites &amp; Access Screening
                  </h3>
                  <p className="text-sm text-storm-300 leading-relaxed font-sans">
                    Compare baseline and intervention screening across {hospitalNames.length} Boston Longwood medical complexes using the swipe slider. DELTA reports modeled water-depth tiers; these are not verified route conditions or vehicle passability.
                  </p>
                  <div className="p-3 bg-onyx-950 rounded border border-onyx-800 text-xs font-mono text-storm-200">
                    <span className="text-storm-100 font-bold">SCREENING SCOPE:</span> Modeled cell depths only; route access and field conditions require verification.
                  </div>
                </div>

                <div className="lg:col-span-7 bg-onyx-950 p-5 rounded border border-onyx-800/80 font-mono text-xs space-y-3">
                  <div className="flex items-center justify-between pb-3 border-b border-onyx-800 text-storm-300">
                    <span>STATIC PREVIEW — DEPTH SCREENING TIERS</span>
                    <span>FIELD ACCESS UNVERIFIED</span>
                  </div>

                  <div className="space-y-2">
                    {[
                      { route: 'Shallow surface water', depth: '<15 cm', status: 'SCREENING TIER', color: 'text-hydro-500', bar: 'w-1/4 bg-hydro-500' },
                      { route: 'Moderate ponding', depth: '15–30 cm', status: 'SCREENING TIER', color: 'text-storm-200', bar: 'w-1/2 bg-storm-400' },
                      { route: 'Substantial inundation', depth: '≥30 cm', status: 'HIGH-DEPTH SCREEN', color: 'text-red-300', bar: 'w-4/5 bg-red-500' },
                    ].map((c, idx) => (
                      <div key={idx} className="p-3 bg-onyx-900 rounded border border-onyx-800">
                        <div className="flex items-center justify-between mb-1.5">
                          <span className="text-storm-200 font-semibold">{c.route}</span>
                          <span className={`text-xs font-bold ${c.color}`}>{c.status}</span>
                        </div>
                        <div className="flex items-center gap-3">
                          <div className="flex-1 bg-onyx-950 h-2 rounded overflow-hidden">
                            <div className={`h-full ${c.bar}`} />
                          </div>
                          <span className="text-xs text-storm-200 font-bold">{c.depth}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* MODULE 4: Atlassian Rovo Accountable AI */}
            {activeModuleId === 'rovo' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
                <div className="lg:col-span-5 space-y-4">
                  <div className="font-mono text-xs text-storm-200 font-semibold tracking-wider">
                    8-TOOL ROVO &amp; TEAMWORK GRAPH MCP
                  </div>
                  <h3 className="text-2xl font-display font-bold text-storm-100">
                    The Engine Calculates. Rovo Explains.
                  </h3>
                  <p className="text-sm text-storm-300 leading-relaxed font-sans">
                    DELTA exposes 8 read-only Rovo &amp; MCP tools grounded in Forge KVS and best-effort Teamwork Graph / Jira context—including 10-minute what-if screening bursts and hospital asset queries—while reserving all approvals for human commanders.
                  </p>
                  <div className="font-mono text-xs text-storm-200 bg-onyx-950 p-3 rounded border border-onyx-800">
                    Rovo will never automatically approve a plan or create tasks without an explicit human command.
                  </div>
                </div>

                <div className="lg:col-span-7 bg-onyx-950 p-5 rounded border border-onyx-800/80 font-mono text-xs space-y-3">
                  <div className="flex items-center justify-between pb-3 border-b border-onyx-800 text-storm-300">
                    <span className="flex items-center gap-1.5 text-storm-100 font-bold">
                      <Sparkles className="w-3.5 h-3.5 text-hydro-500" />
                      <span>ATLASSIAN ROVO VIRTUAL AGENT</span>
                    </span>
                    <span className="text-xs bg-onyx-900 px-2 py-0.5 rounded text-storm-200 border border-onyx-700">
                      STATIC PREVIEW
                    </span>
                  </div>

                  <div className="bg-onyx-900 p-4 rounded border border-onyx-800 font-sans text-sm text-storm-200 leading-relaxed space-y-3">
                    <p>
                      <strong>Rovo Assessment Summary (Boston Longwood):</strong>
                    </p>
                    <p className="text-storm-300">
                      &ldquo;I can report modeled water depths, storage, drainage, and screening tiers across the 5 Boston Longwood hospital campuses ({hospitalNames.join(', ')}). These modeled outputs do not verify physical hospital access or certify road passability.&rdquo;
                    </p>
                    <div className="bg-onyx-950 p-3 rounded border border-onyx-800 font-mono text-xs text-storm-200 space-y-1">
                      <div>• Duration: <strong>600 s screening burst</strong></div>
                      <div>• Modelled campuses: <strong>{hospitalNames.length} Longwood hospital sites</strong></div>
                      <div>• Field route access: <strong>NOT VERIFIED (field check required)</strong></div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* MODULE 5: Decision Record & JSM */}
            {activeModuleId === 'decision' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
                <div className="lg:col-span-5 space-y-4">
                  <div className="font-mono text-xs text-storm-200 font-semibold tracking-wider">
                    CREW ROSTER • WORKFLOW GATE • CONFLUENCE AUDIT
                  </div>
                  <h3 className="text-2xl font-display font-bold text-storm-100">
                    Governed Decision Records &amp; Crewed Jira Dispatch
                  </h3>
                  <p className="text-sm text-storm-300 leading-relaxed font-sans">
                    Once an Incident Commander approves a plan, DELTA writes an append-only Forge KVS record with SHA-256 integrity, stages crewed Jira work orders and per-specialist Jira subtasks with tool checklists, optionally publishes a Confluence audit page, and enforces Jira&apos;s Done workflow gate.
                  </p>
                  <div className="flex items-center gap-2 font-mono text-xs text-storm-100">
                    <CheckCircle2 className="w-4 h-4 text-hydro-500" />
                    <span>Real Work in Jira, Not Screenshots</span>
                  </div>
                </div>

                <div className="lg:col-span-7 bg-onyx-950 p-5 rounded border border-onyx-800/80 font-mono text-xs space-y-3">
                  <div className="flex items-center justify-between pb-3 border-b border-onyx-800 text-storm-300">
                    <span className="flex items-center gap-1.5 text-storm-200 font-bold">
                      <Lock className="w-3.5 h-3.5 text-hydro-500" />
                      <span>DECISION RECORD FORMAT // STATIC PREVIEW</span>
                    </span>
                    <span className="text-storm-300">NO LIVE APPROVAL</span>
                  </div>

                  <div className="bg-onyx-900 p-4 rounded border border-onyx-800 space-y-2 text-xs">
                    <div className="flex justify-between text-storm-300">
                      <span>TIMESTAMP:</span>
                      <span className="text-storm-200">Example value — not a live record</span>
                    </div>
                    <div className="flex justify-between text-storm-300">
                      <span>DECISION AUTHOR:</span>
                      <span className="text-storm-200">Example Incident Commander</span>
                    </div>
                    <div className="flex justify-between text-storm-300">
                      <span>JIRA WORK ORDER:</span>
                      <span className="text-storm-200">
                        Example only — no live issue linked
                      </span>
                    </div>
                    <div className="flex justify-between text-storm-300">
                      <span>MODELED OUTPUT:</span>
                      <span className="text-storm-200">Use results from a verified simulation run</span>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
