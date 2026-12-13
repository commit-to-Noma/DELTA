import React from 'react';
import { CheckCircle2, XCircle } from 'lucide-react';

export const ProblemSolutionSection: React.FC = () => {
  return (
    <section id="problem" className="scroll-mt-16 py-20 bg-onyx-950 border-b border-onyx-800/80">
      <div data-reveal className="delta-reveal max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Section Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between mb-12">
          <div>
            <div className="flex items-center gap-2 text-xs font-mono text-safety-orange tracking-widest uppercase mb-2">
              <span className="w-1.5 h-1.5 rounded-full bg-safety-orange" />
              <span>01 // THE MUNICIPAL REALITY</span>
            </div>
            <h2 className="text-3xl sm:text-4xl font-display font-bold text-storm-50 tracking-tight">
              Instinct vs. Measured Causal Simulation
            </h2>
          </div>
          <p className="text-sm font-mono text-storm-300 mt-4 md:mt-0 max-w-md">
            Emergency infrastructure requires mathematical accountability. A single wrong culvert decision traps ambulance routes.
          </p>
        </div>

        {/* Comparative Analysis Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          {/* Column 1: The Status Quo (Failure Mode) */}
          <div className="bg-onyx-900/60 rounded border border-red-900/40 p-6 sm:p-8 relative overflow-hidden shadow-tactical">
            <div className="absolute top-0 left-0 right-0 h-1 bg-red-600/60" />
            
            <div className="flex items-center gap-3 mb-6">
              <div className="w-8 h-8 rounded bg-red-950/80 border border-red-800/60 flex items-center justify-center text-red-400 font-mono text-xs">
                ERR
              </div>
              <div>
                <h3 className="font-display font-bold text-lg text-storm-100">
                  Current Practice: Instinct & Fragmentation
                </h3>
                <span className="font-mono text-xs text-red-400">DECISION VACUUM UNDER PRESSURE</span>
              </div>
            </div>

            <ul className="space-y-4 font-sans text-sm text-storm-300">
              <li className="flex items-start gap-3">
                <XCircle className="w-4 h-4 text-red-400 flex-shrink-0 mt-0.5" />
                <div>
                  <strong className="text-storm-100">Blind Downstream Impact:</strong> Diverting runoff without terrain modeling risks flooding lower-elevation hospital ambulance corridors.
                </div>
              </li>
              <li className="flex items-start gap-3">
                <XCircle className="w-4 h-4 text-red-400 flex-shrink-0 mt-0.5" />
                <div>
                  <strong className="text-storm-100">No Side-by-Side Proof:</strong> Fixes are tried sequentially as the storm intensifies with no baseline comparison.
                </div>
              </li>
              <li className="flex items-start gap-3">
                <XCircle className="w-4 h-4 text-red-400 flex-shrink-0 mt-0.5" />
                <div>
                  <strong className="text-storm-100">Static Plans Break Mid-Storm:</strong> Paper runbooks and offline planning models cannot recalculate in seconds when culverts clog mid-storm.
                </div>
              </li>
              <li className="flex items-start gap-3">
                <XCircle className="w-4 h-4 text-red-400 flex-shrink-0 mt-0.5" />
                <div>
                  <strong className="text-storm-100">Decisions Lost in Radio Chatter:</strong> Radio calls and group messages leave zero defensible record of who authorized what or why.
                </div>
              </li>
            </ul>

            <div className="mt-8 pt-4 border-t border-onyx-800 font-mono text-xs text-storm-300 flex items-center justify-between">
              <span>OUTCOME:</span>
              <span className="text-red-400 font-semibold uppercase">No Shared Flood Evidence</span>
            </div>
          </div>

          {/* Column 2: The DELTA Architecture (Causal Engine) */}
          <div className="bg-onyx-900/90 rounded border border-safety-border p-6 sm:p-8 relative overflow-hidden shadow-tactical">
            <div className="absolute top-0 left-0 right-0 h-1 bg-safety-orange" />
            
            <div className="flex items-center gap-3 mb-6">
              <div className="w-8 h-8 rounded bg-safety-muted border border-safety-orange/40 flex items-center justify-center text-safety-orange font-mono text-xs font-bold">
                Δ
              </div>
              <div>
                <h3 className="font-display font-bold text-lg text-storm-50">
                  The DELTA Paradigm: Causal Simulation
                </h3>
                <span className="font-mono text-xs text-safety-orange">TESTED AGAINST THE IDENTICAL STORM</span>
              </div>
            </div>

            <ul className="space-y-4 font-sans text-sm text-storm-200">
              <li className="flex items-start gap-3">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-0.5" />
                <div>
                  <strong className="text-storm-100">Identical-Storm Comparison:</strong> Uses <strong className="text-storm-100">USGS 3DEP</strong> elevation, <strong className="text-storm-100">OpenStreetMap</strong> assets (<code className="text-xs text-hydro-400">EPSG:26986</code>), and <strong className="text-storm-100">NOAA Atlas 14</strong> 6-hour storms (50-Year = <code className="text-xs text-hydro-400">104.2 mm</code>) in a mass-conserving 2D diffusive-wave solver across Baseline, Barriers, Mobile Pumps, Culvert Jetting, and Plan Custom.
                </div>
              </li>
              <li className="flex items-start gap-3">
                <CheckCircle2 className="w-4 h-4 text-safety-orange flex-shrink-0 mt-0.5" />
                <div>
                  <strong className="text-storm-100">Screening Thresholds &amp; Downstream-Diversion Checks:</strong> Applies screening thresholds (<strong className="text-storm-100">≥15 cm caution, ≥30 cm impassable</strong>; planning assumptions, verify field access) and ranks zero-harm plans first, requiring a logged Commander Override for localized water diversion.
                </div>
              </li>
              <li className="flex items-start gap-3">
                <CheckCircle2 className="w-4 h-4 text-purple-400 flex-shrink-0 mt-0.5" />
                <div>
                  <strong className="text-storm-100">Rovo Accountable Briefings:</strong> Atlassian Rovo explains trade-offs and runs 10-minute what-if screening bursts from Forge KVS, looking up related Jira issues and adding Teamwork Graph context when available.
                </div>
              </li>
              <li className="flex items-start gap-3">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-0.5" />
                <div>
                  <strong className="text-storm-100">FEMA NIMS/ICS Task Force Dispatch &amp; Gate:</strong> Human Commander approves a SHA-256 KVS decision and dispatches an illustrative crew template (<strong className="text-storm-100">12 responders across 2 Task Forces</strong> for single plans; <strong className="text-storm-100">20 across 3</strong> for combined Plan Custom) via native Jira Subtasks, Confluence playbooks, and the Jira Done gate.
                </div>
              </li>
            </ul>

            <div className="mt-8 pt-4 border-t border-onyx-800 font-mono text-xs text-storm-300 flex items-center justify-between">
              <span>RESULT:</span>
              <span className="text-emerald-400 font-semibold uppercase">Auditable Screening &amp; Governed Dispatch</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
