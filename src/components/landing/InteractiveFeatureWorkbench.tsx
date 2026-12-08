import React, { useState } from 'react';
import { 
  Layers, 
  AlertOctagon, 
  HeartHandshake, 
  Sparkles, 
  FileCheck, 
  RotateCcw,
  CheckCircle2,
  Lock,
  ExternalLink,
  Info
} from 'lucide-react';

export const InteractiveFeatureWorkbench: React.FC = () => {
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
            <div className="flex items-center gap-2 text-xs font-mono text-safety-orange tracking-widest uppercase mb-2">
              <span className="w-1.5 h-1.5 rounded-full bg-safety-orange" />
              <span>02 // OPERATIONAL ARCHITECTURE</span>
            </div>
            <h2 className="text-3xl sm:text-4xl font-display font-bold text-storm-50 tracking-tight">
              Interactive Feature Workbench
            </h2>
          </div>
          <div className="mt-4 md:mt-0 flex items-center gap-2 text-xs font-mono text-storm-300 bg-onyx-900 px-3 py-1.5 rounded border border-onyx-800">
            <Info className="w-3.5 h-3.5 text-safety-orange" />
            <span>SELECT SUBSYSTEM TO INSPECT ARCHITECTURE</span>
          </div>
        </div>

        {/* Tactical Subsystem Selector Tabs */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2 mb-8">
          {[
            { id: 'district', code: 'MOD-01', label: 'Terrain & Assets', icon: Layers },
            { id: 'disruptions', code: 'MOD-02', label: 'Disruption & Replan', icon: AlertOctagon },
            { id: 'hospital', code: 'MOD-03', label: 'Hospital Access', icon: HeartHandshake },
            { id: 'rovo', code: 'MOD-04', label: 'Rovo Accountable AI', icon: Sparkles },
            { id: 'decision', code: 'MOD-05', label: 'Decision Record & JSM', icon: FileCheck },
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeModuleId === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveModuleId(tab.id)}
                className={`p-3.5 text-left rounded transition-all duration-200 border flex flex-col justify-between hover:-translate-y-0.5 ${
                  isActive
                    ? 'bg-onyx-850 border-safety-orange text-storm-50 shadow-safety'
                    : 'bg-onyx-900 border-onyx-800 text-storm-200 hover:bg-onyx-850 hover:text-storm-50'
                }`}
              >
                <div className="flex items-center justify-between mb-2">
                  <span className={`font-mono text-[10px] ${isActive ? 'text-safety-orange font-bold' : 'text-storm-300'}`}>
                    {tab.code}
                  </span>
                  <Icon className={`w-4 h-4 ${isActive ? 'text-safety-orange' : 'text-storm-300'}`} />
                </div>
                <div className="font-display font-semibold text-xs tracking-tight">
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
              <span className="w-2 h-2 rounded-full bg-safety-orange" />
              <span className="text-storm-200 uppercase font-semibold">
                SUBSYSTEM: {activeModuleId.toUpperCase()}
              </span>
              <span className="text-onyx-700">|</span>
              <span className="text-storm-300">SPECIFICATION PREVIEW (ILLUSTRATIVE DEMO STATE)</span>
            </div>
            <div className="text-[11px] text-storm-300 hidden sm:block">
              INTEGRITY LEVEL: NOMINAL
            </div>
          </div>

          <div key={activeModuleId} className="delta-panel-enter p-6 sm:p-8">
            {/* MODULE 1: Terrain & Infrastructure Grid */}
            {activeModuleId === 'district' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
                <div className="lg:col-span-5 space-y-4">
                  <div className="font-mono text-xs text-hydro-500 font-semibold tracking-wider">
                    USGS 3DEP + PRESET &amp; CUSTOM CATCHMENTS
                  </div>
                  <h3 className="text-2xl font-display font-bold text-storm-100">
                    High-Resolution Elevation &amp; District Switching
                  </h3>
                  <p className="text-sm text-storm-300 leading-relaxed font-sans">
                    DELTA loads the Boston Longwood USGS 3DEP / OSM reference catchment (64×64), switches cleanly to the Cedar Creek screening preset, or imports custom municipal catchment JSON grids with terrain elevation, culverts, pumps, and hospital arteries.
                  </p>
                  <div className="grid grid-cols-2 gap-3 pt-2">
                    <div className="bg-onyx-950 p-2.5 rounded border border-onyx-800">
                      <div className="font-mono text-[10px] text-storm-300">RESOLUTION</div>
                      <div className="font-mono text-sm text-storm-100 font-bold">25.2m × 34.0m Grid (64×64)</div>
                    </div>
                    <div className="bg-onyx-950 p-2.5 rounded border border-onyx-800">
                      <div className="font-mono text-[10px] text-storm-300">CATCHMENT SUPPORT</div>
                      <div className="font-mono text-sm text-emerald-400 font-bold">Preset + Custom JSON</div>
                    </div>
                  </div>
                </div>

                <div className="lg:col-span-7 bg-onyx-950 p-5 rounded border border-onyx-800/80 font-mono text-xs">
                  <div className="flex items-center justify-between pb-3 border-b border-onyx-800 mb-4 text-storm-300">
                    <span>SECTOR: DELTA-CENTRAL-01</span>
                    <span>COORDINATES: 42.3415° N, 71.1080° W (EPSG:26986)</span>
                  </div>
                  
                  {/* Visual Topographic Grid Illustration */}
                  <div className="grid grid-cols-6 gap-2 text-center text-[10px] mb-4">
                    {Array.from({ length: 24 }).map((_, i) => {
                      const elevation = (24 + Math.sin(i) * 12).toFixed(1);
                      const isHospital = i === 14;
                      const isCulvert = i === 8 || i === 19;
                      return (
                        <div
                          key={i}
                          className={`p-2 rounded border flex flex-col justify-between h-14 ${
                            isHospital
                              ? 'bg-purple-950/60 border-purple-500/80 text-purple-200'
                              : isCulvert
                              ? 'bg-blue-950/60 border-blue-500/80 text-blue-200'
                              : 'bg-onyx-900 border-onyx-800 text-storm-300'
                          }`}
                        >
                          <span className="text-[9px] opacity-70">
                            {isHospital ? 'HOSPITAL' : isCulvert ? 'DRAIN' : `Z${i}`}
                          </span>
                          <span className="font-semibold">{elevation}m</span>
                        </div>
                      );
                    })}
                  </div>

                  <div className="flex items-center justify-between text-[11px] text-storm-300 pt-2 border-t border-onyx-800">
                    <span className="flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-purple-500" /> Hospital Core Zone
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-blue-500" /> Storm Water Culvert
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
                  <div className="font-mono text-xs text-safety-orange font-semibold tracking-wider">
                    AUTO-SUGGEST PLACEMENT &amp; LIVE DISRUPTIONS
                  </div>
                  <h3 className="text-2xl font-display font-bold text-storm-100">
                    In-Flight Dynamic Replanning
                  </h3>
                  <p className="text-sm text-storm-300 leading-relaxed font-sans">
                    Toggle mid-storm culvert blockages or pump failures, or run deterministic Auto-Suggest Placement with vector asset overlays. DELTA immediately recomputes terrain depths and pivots its recommendation to preserve hospital access.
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
                      <span>SIMULATE CULVERT CLOG</span>
                    </button>

                    {simulatedBlockage && (
                      <button
                        onClick={resetReplanningDemo}
                        className="font-mono text-xs px-3 py-2.5 rounded bg-onyx-850 hover:bg-onyx-800 text-storm-300 border border-onyx-700 flex items-center gap-1.5"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>RESET</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="lg:col-span-7 bg-onyx-950 p-5 rounded border border-onyx-800/80 font-mono text-xs space-y-4">
                  <div className="flex items-center justify-between pb-3 border-b border-onyx-800 text-storm-300">
                    <span>STATE: {simulatedBlockage ? 'DISRUPTION INJECTED' : 'NOMINAL BASELINE'}</span>
                    <span className={simulatedBlockage ? 'text-safety-orange animate-pulse' : 'text-emerald-400'}>
                      {simulatedBlockage ? 'RECALCULATING HYDRAULICS' : 'ENGINE SYNCED'}
                    </span>
                  </div>

                  {/* Recommendation Card Before / After */}
                  <div className="space-y-3">
                    <div className={`p-4 rounded border transition-all ${
                      simulatedBlockage && replannedStep
                        ? 'bg-onyx-900 border-onyx-800 opacity-50'
                        : 'bg-onyx-900 border-safety-orange/50 shadow-tactical'
                    }`}>
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-storm-300 font-bold">INITIAL PLAN // INTERVENTION #01</span>
                        <span className="text-[10px] text-storm-300">CONFIDENCE: 94.2%</span>
                      </div>
                      <div className="text-storm-100 font-sans text-sm">
                        Deploy Sandbag Barriers &amp; Clear Brookline Culvert
                      </div>
                      <div className="text-storm-300 text-[11px] mt-1 font-mono">
                        Protected: 2,400m road network | Hospital Access Delay: +1.2m
                      </div>
                    </div>

                    {simulatedBlockage && (
                      <div className={`p-4 rounded border transition-all ${
                        replannedStep 
                          ? 'bg-safety-muted border-safety-orange shadow-safety' 
                          : 'bg-onyx-900 border-onyx-800 animate-pulse'
                      }`}>
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-safety-orange font-bold flex items-center gap-1.5">
                            <AlertOctagon className="w-3.5 h-3.5" />
                            <span>DYNAMIC REPLAN // INTERVENTION #02 RE-EVALUATED</span>
                          </span>
                          <span className="text-[10px] text-safety-orange font-bold">ADAPTED ADVICE</span>
                        </div>
                        <div className="text-storm-50 font-sans text-sm font-medium">
                          Reroute Crew: Auto-Place Mobile Pump #1 &amp; Eastern Bypass Barrier
                        </div>
                        <div className="text-storm-300 text-[11px] mt-1 font-mono">
                          Cause: Mid-storm culvert blockage created backpressure on Francis St. Auto-placement prevents hospital isolation.
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* MODULE 3: Hospital Access & Risk Index */}
            {activeModuleId === 'hospital' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
                <div className="lg:col-span-5 space-y-4">
                  <div className="font-mono text-xs text-purple-400 font-semibold tracking-wider">
                    BEFORE / AFTER SWIPE SLIDER &amp; CORRIDOR AUDIT
                  </div>
                  <h3 className="text-2xl font-display font-bold text-storm-100">
                    Hospital Arteries &amp; Casualty Evacuation Corridors
                  </h3>
                  <p className="text-sm text-storm-300 leading-relaxed font-sans">
                    Compare Baseline vs. Intervention side-by-side with the interactive Before/After Swipe Slider. DELTA scores flood depth as <strong className="text-storm-100">Emergency Route Viability</strong> across hospital corridors (depths over 25cm render vehicles impassable).
                  </p>
                  <div className="p-3 bg-onyx-950 rounded border border-onyx-800 text-xs font-mono text-storm-300">
                    <span className="text-purple-400 font-bold">PRIMARY CRITERIA:</span> Zero hospital isolation throughout the entire 100-year storm hydrograph duration.
                  </div>
                </div>

                <div className="lg:col-span-7 bg-onyx-950 p-5 rounded border border-onyx-800/80 font-mono text-xs space-y-3">
                  <div className="flex items-center justify-between pb-3 border-b border-onyx-800 text-storm-300">
                    <span>EMERGENCY CORRIDOR AUDIT</span>
                    <span>THRESHOLD: &gt; 25CM IMPASSABLE</span>
                  </div>

                  <div className="space-y-2">
                    {[
                      { route: 'Corridor 01 (St. Jude North Arterial)', depth: '12 cm', status: 'PASSABLE', color: 'text-emerald-400', bar: 'w-1/4 bg-emerald-500' },
                      { route: 'Corridor 02 (Valley Underpass Route 9)', depth: '38 cm', status: 'INUNDATED / CLOSED', color: 'text-red-400', bar: 'w-4/5 bg-red-500' },
                      { route: 'Corridor 03 (Civic Center Parkway)', depth: '22 cm', status: 'AT RISK (CRITICAL)', color: 'text-amber-400', bar: 'w-1/2 bg-amber-500' },
                    ].map((c, idx) => (
                      <div key={idx} className="p-3 bg-onyx-900 rounded border border-onyx-800">
                        <div className="flex items-center justify-between mb-1.5">
                          <span className="text-storm-200 font-semibold">{c.route}</span>
                          <span className={`text-[10px] font-bold ${c.color}`}>{c.status}</span>
                        </div>
                        <div className="flex items-center gap-3">
                          <div className="flex-1 bg-onyx-950 h-2 rounded overflow-hidden">
                            <div className={`h-full ${c.bar}`} />
                          </div>
                          <span className="text-[11px] text-storm-300 font-bold">{c.depth}</span>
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
                  <div className="font-mono text-xs text-purple-400 font-semibold tracking-wider">
                    8-TOOL ROVO &amp; TEAMWORK GRAPH MCP
                  </div>
                  <h3 className="text-2xl font-display font-bold text-storm-100">
                    The Engine Calculates. Rovo Explains.
                  </h3>
                  <p className="text-sm text-storm-300 leading-relaxed font-sans">
                    DELTA exposes 8 read-only Rovo &amp; MCP tools grounded in live Forge KVS and Teamwork Graph data—including 10-minute what-if screening bursts and facility dependency queries—while reserving all approvals for human commanders.
                  </p>
                  <div className="font-mono text-xs text-storm-300 bg-onyx-950 p-3 rounded border border-onyx-800">
                    Rovo will never automatically approve a plan or create tasks without an explicit human command.
                  </div>
                </div>

                <div className="lg:col-span-7 bg-onyx-950 p-5 rounded border border-onyx-800/80 font-mono text-xs space-y-3">
                  <div className="flex items-center justify-between pb-3 border-b border-onyx-800 text-storm-300">
                    <span className="flex items-center gap-1.5 text-purple-400 font-bold">
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>ATLASSIAN ROVO VIRTUAL AGENT</span>
                    </span>
                    <span className="text-[10px] bg-purple-950 px-2 py-0.5 rounded text-purple-300 border border-purple-800">
                      CORE AGENT MODULE
                    </span>
                  </div>

                  <div className="bg-onyx-900 p-4 rounded border border-onyx-800 font-sans text-sm text-storm-200 leading-relaxed space-y-3">
                    <p>
                      <strong>Rovo Assessment Summary:</strong>
                    </p>
                    <p className="text-storm-300">
                      "I compared 4 candidate interventions against the baseline storm profile. Deploying <strong>Intervention Beta (East Canal Siphon Activation)</strong> provides the highest net protection for the hospital access corridor."
                    </p>
                    <div className="bg-onyx-950 p-3 rounded border border-onyx-800 font-mono text-xs text-storm-300 space-y-1">
                      <div>• Net Inundation Avoided: <strong>-48,000 m³</strong></div>
                      <div>• St. Jude Ambulance Transit Delay: <strong>Reduced from +18m to +2m</strong></div>
                      <div>• Required Field Crew: <strong>Public Works Unit #4</strong></div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* MODULE 5: Decision Record & JSM */}
            {activeModuleId === 'decision' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
                <div className="lg:col-span-5 space-y-4">
                  <div className="font-mono text-xs text-emerald-400 font-semibold tracking-wider">
                    CREW ROSTER • WORKFLOW GATE • CONFLUENCE AUDIT
                  </div>
                  <h3 className="text-2xl font-display font-bold text-storm-100">
                    Governed Decision Records &amp; Crewed Jira Dispatch
                  </h3>
                  <p className="text-sm text-storm-300 leading-relaxed font-sans">
                    Once an Incident Commander approves a plan, DELTA writes an append-only Forge KVS record with SHA-256 integrity, stages crewed Jira work orders with role-specific equipment checklists, optionally publishes a Confluence audit page, enforces Jira&apos;s Done workflow gate, and logs After-Action outcomes.
                  </p>
                  <div className="flex items-center gap-2 font-mono text-xs text-emerald-400">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Real Work in Jira, Not Screenshots</span>
                  </div>
                </div>

                <div className="lg:col-span-7 bg-onyx-950 p-5 rounded border border-onyx-800/80 font-mono text-xs space-y-3">
                  <div className="flex items-center justify-between pb-3 border-b border-onyx-800 text-storm-300">
                    <span className="flex items-center gap-1.5 text-storm-200 font-bold">
                      <Lock className="w-3.5 h-3.5 text-emerald-400" />
                      <span>APPEND-ONLY FORGE KVS // DECISION #DEC-2026-081</span>
                    </span>
                    <span className="text-emerald-400">STATUS: APPROVED &amp; DISPATCHED</span>
                  </div>

                  <div className="bg-onyx-900 p-4 rounded border border-onyx-800 space-y-2">
                    <div className="flex justify-between text-storm-300">
                      <span>TIMESTAMP:</span>
                      <span className="text-storm-200">2026-11-24T07:18:22Z</span>
                    </div>
                    <div className="flex justify-between text-storm-300">
                      <span>DECISION AUTHOR:</span>
                      <span className="text-storm-200">Commander J. Vance (Incident Commander)</span>
                    </div>
                    <div className="flex justify-between text-storm-300">
                      <span>JIRA WORK ORDER:</span>
                      <span className="text-safety-orange font-bold flex items-center gap-1">
                        PLAT-104 (illustrative preview) <ExternalLink className="w-3 h-3" />
                      </span>
                    </div>
                    <div className="flex justify-between text-storm-300">
                      <span>WATER BALANCE DELTA:</span>
                      <span className="text-emerald-400 font-bold">-48,200 m³ peak discharge</span>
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
