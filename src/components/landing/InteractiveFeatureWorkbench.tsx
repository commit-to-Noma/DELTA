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
  Info
} from 'lucide-react';

// Real 4x6 USGS 3DEP NAVD88 elevation slice (meters) from src/data/bostonLongwoodCatchment.json
// Rows 42..45, Cols 27..32 centered around Brigham and Women's Hospital [43, 29] (11.8m).
const LONGWOOD_ELEVATION_SLICE: ReadonlyArray<{
  row: number;
  col: number;
  elevM: number;
  isHospital?: boolean;
}> = [
  { row: 42, col: 27, elevM: 9.0 },
  { row: 42, col: 28, elevM: 10.2 },
  { row: 42, col: 29, elevM: 10.8 },
  { row: 42, col: 30, elevM: 11.4 },
  { row: 42, col: 31, elevM: 11.8 },
  { row: 42, col: 32, elevM: 12.7 },
  { row: 43, col: 27, elevM: 7.9 },
  { row: 43, col: 28, elevM: 10.2 },
  { row: 43, col: 29, elevM: 11.8, isHospital: true },
  { row: 43, col: 30, elevM: 12.4 },
  { row: 43, col: 31, elevM: 13.4 },
  { row: 43, col: 32, elevM: 14.4 },
  { row: 44, col: 27, elevM: 6.7 },
  { row: 44, col: 28, elevM: 9.5 },
  { row: 44, col: 29, elevM: 12.4 },
  { row: 44, col: 30, elevM: 13.0 },
  { row: 44, col: 31, elevM: 13.7 },
  { row: 44, col: 32, elevM: 14.1 },
  { row: 45, col: 27, elevM: 6.4 },
  { row: 45, col: 28, elevM: 8.1 },
  { row: 45, col: 29, elevM: 10.3 },
  { row: 45, col: 30, elevM: 13.2 },
  { row: 45, col: 31, elevM: 13.4 },
  { row: 45, col: 32, elevM: 13.4 },
];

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
            { id: 'hospital', code: 'MOD-03', label: 'Hospital Screening', icon: HeartHandshake },
            { id: 'rovo', code: 'MOD-04', label: 'Rovo Accountable AI', icon: Sparkles },
            { id: 'decision', code: 'MOD-05', label: 'Native Jira Dispatch & Gate', icon: FileCheck },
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
              ILLUSTRATIVE PREVIEW
            </div>
          </div>

          <div key={activeModuleId} className="delta-panel-enter p-6 sm:p-8">
            {/* MODULE 1: Terrain & Infrastructure Grid */}
            {activeModuleId === 'district' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
                <div className="lg:col-span-5 space-y-4">
                  <div className="font-mono text-xs text-hydro-500 font-semibold tracking-wider">
                    USGS 3DEP + CUSTOM CATCHMENT IMPORT
                  </div>
                  <h3 className="text-2xl font-display font-bold text-storm-100">
                    High-Resolution Elevation &amp; Custom Catchment Import
                  </h3>
                  <p className="text-sm text-storm-300 leading-relaxed font-sans">
                    DELTA loads the Boston Longwood <strong className="text-storm-100">USGS 3DEP</strong> elevation and <strong className="text-storm-100">OpenStreetMap</strong> road, building, and hospital grid (<code className="text-xs text-hydro-400">64×64</code> dataset at 25 m in <code className="text-xs text-hydro-400">EPSG:26986</code>; Compare Plans uses a coarsened 50 m solve for speed; Live Playback uses 25 m), or imports custom municipal catchment JSON/GeoJSON grids.
                  </p>
                  <div className="grid grid-cols-2 gap-3 pt-2">
                    <div className="bg-onyx-950 p-2.5 rounded border border-onyx-800">
                      <div className="font-mono text-[10px] text-storm-300">RESOLUTION</div>
                      <div className="font-mono text-sm text-storm-100 font-bold">25 m Dataset (64×64) · 50 m Compare</div>
                    </div>
                    <div className="bg-onyx-950 p-2.5 rounded border border-onyx-800">
                      <div className="font-mono text-[10px] text-storm-300">CATCHMENT SUPPORT</div>
                      <div className="font-mono text-sm text-emerald-400 font-bold">Boston Longwood + JSON</div>
                    </div>
                  </div>
                </div>

                <div className="lg:col-span-7 bg-onyx-950 p-5 rounded border border-onyx-800/80 font-mono text-xs">
                  <div className="flex items-center justify-between pb-3 border-b border-onyx-800 mb-4 text-storm-300">
                    <span>SECTOR: LONGWOOD EXCERPT (ROWS 42–45, COLS 27–32 · USGS 3DEP)</span>
                    <span>CENTRE: 42.3415° N, 71.1080° W (WGS 84) · GRID: EPSG:26986</span>
                  </div>
                  
                  {/* Real USGS 3DEP Topographic Grid Slice */}
                  <div className="grid grid-cols-6 gap-2 text-center text-[10px] mb-4">
                    {LONGWOOD_ELEVATION_SLICE.map((cell) => (
                      <div
                        key={`${cell.row}-${cell.col}`}
                        className={`p-2 rounded border flex flex-col justify-between h-14 ${
                          cell.isHospital
                            ? 'bg-purple-950/60 border-purple-500/80 text-purple-200'
                            : 'bg-onyx-900 border-onyx-800 text-storm-300'
                        }`}
                      >
                        <span className="text-[9px] opacity-70">
                          {cell.isHospital ? 'BWH' : `[${cell.row},${cell.col}]`}
                        </span>
                        <span className="font-semibold">{cell.elevM.toFixed(1)}m</span>
                      </div>
                    ))}
                  </div>

                  <div className="flex items-center justify-between text-[11px] text-storm-300 pt-2 border-t border-onyx-800">
                    <span className="flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-purple-500" /> Hospital Core Zone (BWH [43, 29])
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-storm-500" /> USGS 3DEP Terrain Cell (NAVD88 m)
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
                      {simulatedBlockage ? 'RECALCULATING HYDRAULICS' : 'ILLUSTRATIVE PREVIEW'}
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
                        <span className="text-storm-300 font-bold">BASELINE COMPARISON // ILLUSTRATIVE</span>
                        <span className="text-[10px] text-storm-300">SCREENING PREVIEW</span>
                      </div>
                      <div className="text-storm-100 font-sans text-sm">
                        Compare barrier, pump, and culvert scenarios against baseline
                      </div>
                      <div className="text-storm-300 text-[11px] mt-1 font-mono">
                        Outputs: modeled depth, storage, and road-depth screening tiers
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
                            <span>REPLANNING PREVIEW // SCENARIO RE-EVALUATED</span>
                          </span>
                          <span className="text-[10px] text-safety-orange font-bold">ILLUSTRATIVE</span>
                        </div>
                        <div className="text-storm-50 font-sans text-sm font-medium">
                          Re-run the comparison after updating the disruption inputs
                        </div>
                        <div className="text-storm-300 text-[11px] mt-1 font-mono">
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
                  <div className="font-mono text-xs text-purple-400 font-semibold tracking-wider">
                    BEFORE / AFTER COMPARISON &amp; ACCESS SCREENING
                  </div>
                  <h3 className="text-2xl font-display font-bold text-storm-100">
                    Hospital Sites &amp; Access Screening
                  </h3>
                  <p className="text-sm text-storm-300 leading-relaxed font-sans">
                    Evaluates <strong className="text-storm-100">NOAA Atlas 14</strong> 6-hour storms (<code className="text-xs text-purple-300">104.2 mm</code> 50-Year) against the <strong className="text-storm-100">≥30 cm (12 in)</strong> impassable-corridor safety threshold and <strong className="text-storm-100">Boston Deployable Flood Barrier Guidance</strong> downstream-diversion checks—ranking zero-harm plans first and requiring a logged Commander Override for localized diversion.
                  </p>
                  <div className="p-3 bg-onyx-950 rounded border border-onyx-800 text-xs font-mono text-storm-300">
                    <span className="text-purple-400 font-bold">SCREENING SCOPE:</span> Modeled cell depths only; route access and field conditions require verification.
                  </div>
                </div>

                <div className="lg:col-span-7 bg-onyx-950 p-5 rounded border border-onyx-800/80 font-mono text-xs space-y-3">
                  <div className="flex items-center justify-between pb-3 border-b border-onyx-800 text-storm-300">
                    <span>ILLUSTRATIVE DEPTH SCREENING TIERS</span>
                    <span>FIELD ACCESS UNVERIFIED</span>
                  </div>

                  <div className="space-y-2">
                    {[
                      { route: 'Shallow surface water', depth: '<15 cm', status: 'SCREENING TIER', color: 'text-cyan-300', bar: 'w-1/4 bg-cyan-500' },
                      { route: 'Moderate ponding', depth: '15–30 cm', status: 'SCREENING TIER', color: 'text-amber-300', bar: 'w-1/2 bg-amber-500' },
                      { route: 'Substantial inundation', depth: '≥30 cm', status: 'HIGH-DEPTH SCREEN', color: 'text-red-300', bar: 'w-4/5 bg-red-500' },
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
                    DELTA exposes 8 read-only Rovo &amp; MCP tools that look up related Jira issues for the active catchment and, when Teamwork Graph responds, add that context; otherwise they use Jira issues alone, while reserving all approvals for human commanders.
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
                      "I can report modeled water depths, storage, and drainage for this 10-minute screening. Hospital-cell data is unavailable for this catchment, so I cannot assess hospital access or certify road passability."
                    </p>
                    <div className="bg-onyx-950 p-3 rounded border border-onyx-800 font-mono text-xs text-storm-300 space-y-1">
                      <div>• Duration: <strong>600 s screening burst</strong></div>
                      <div>• Hospital cell screening: <strong>UNAVAILABLE</strong></div>
                      <div>• Field route access: <strong>NOT VERIFIED</strong></div>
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
                    NATIVE JIRA COMPONENTS • SUBTASKS • WORKFLOW GATE
                  </div>
                  <h3 className="text-2xl font-display font-bold text-storm-100">
                    Governed Decision Records &amp; Native Jira Dispatch
                  </h3>
                  <p className="text-sm text-storm-300 leading-relaxed font-sans">
                    Under an illustrative <strong className="text-storm-100">FEMA NIMS/ICS crew template</strong> (12 responders across 2 Task Forces for single-plan dispatches; 20 across 3 for combined Plan Custom), each native Jira Component Lead is 1 Task Force Leader coordinating a water-sector pump crew, flood-barrier &amp; traffic-control crew, or drain-clearing vacuum truck crew, governed by SHA-256 KVS records, Confluence playbooks, and Jira&apos;s Done gate.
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
                      <span>DECISION RECORD FORMAT // ILLUSTRATIVE</span>
                    </span>
                    <span className="text-storm-300">PREVIEW ONLY // NO LIVE APPROVAL</span>
                  </div>

                  <div className="bg-onyx-900 p-4 rounded border border-onyx-800 space-y-2">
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
