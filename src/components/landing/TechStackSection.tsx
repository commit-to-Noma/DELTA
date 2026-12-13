import React from 'react';
import { Layers, Sparkles, Network, Ticket, Binary, ShieldCheck } from 'lucide-react';

export const TechStackSection: React.FC = () => {
  const technologies = [
    {
      name: 'Atlassian Forge',
      role: 'Serverless Platform & UI Runtime',
      badge: 'ATLASSIAN NATIVE',
      icon: Layers,
      accent: 'border-blue-500/40 text-blue-400 bg-blue-950/20',
      what: 'Runs Node.js 22 resolvers, Forge KVS storage, and Custom UI modules directly inside the customer’s Atlassian tenant.',
      why: 'Keeps simulation telemetry inside your Atlassian tenant with native Jira SSO and project-scoped permissions.',
    },
    {
      name: 'Atlassian Rovo',
      role: 'Contextual AI Agent & MCP (8 Tools)',
      badge: 'ATLASSIAN NATIVE',
      icon: Sparkles,
      accent: 'border-purple-500/40 text-purple-400 bg-purple-950/20',
      what: 'Exposes 8 read-only tools grounded in Forge KVS to explain intervention trade-offs and run 10-minute what-if bursts.',
      why: 'Translates hydraulic rasters into clear commander briefings without autonomous write access.',
    },
    {
      name: 'Teamwork Graph (TWG)',
      role: 'Organizational & Asset Context Mapping',
      badge: 'ATLASSIAN NATIVE',
      icon: Network,
      accent: 'border-amber-500/40 text-amber-400 bg-amber-950/20',
      what: 'Looks up related Jira issues for the active catchment and, when Teamwork Graph responds, adds that context. Otherwise it uses Jira issues alone.',
      why: 'Eliminates manual lookups by surfacing facility dependencies and active dispatches in context.',
    },
    {
      name: 'Jira & Confluence Governance',
      role: 'ICS Task Force Dispatch, Gate & Playbooks',
      badge: 'ATLASSIAN NATIVE',
      icon: Ticket,
      accent: 'border-safety-orange/40 text-safety-orange bg-safety-muted',
      what: 'Binds SHA-256 KVS decisions and Jira Done workflow gates to an illustrative ICS crew template (water-sector pump crew, flood-barrier & traffic-control crew, vacuum truck crew) and Confluence playbooks.',
      why: 'Turns simulation results into tracked, auditable field execution with SLA accountability.',
    },
    {
      name: 'Deterministic Hydrology Engine',
      role: '2D Diffusive-Wave Overland Solver',
      badge: 'DETERMINISTIC CORE',
      icon: Binary,
      accent: 'border-emerald-500/40 text-emerald-400 bg-emerald-950/20',
      what: 'Executes a mass-conserving 2D diffusive-wave solver on USGS 3DEP + OpenStreetMap grids (EPSG:26986) under NOAA Atlas 14 storms (104.2 mm), using screening thresholds (≥15 cm caution, ≥30 cm impassable; planning assumptions, verify field access) and downstream-diversion checks.',
      why: 'Deterministic physics-based computation yields reproducible, mass-balanced comparisons across identical storms.',
    },
    {
      name: 'Modern Web & Canvas Stack',
      role: 'Topographic Visualization & UI Shell',
      badge: 'GEOSPATIAL UI',
      icon: ShieldCheck,
      accent: 'border-cyan-500/40 text-cyan-400 bg-cyan-950/20',
      what: 'React, TypeScript, Tailwind CSS, and HTML5 Canvas rendering contours, flow vectors, synchronized Before/After comparison maps, Δh Overlay (+/-), and Live Map Inspector.',
      why: 'Combines interactive Canvas-based terrain visualization with strict TypeScript type safety.',
    },
  ];

  return (
    <section id="technologies" className="scroll-mt-16 py-20 bg-onyx-950 border-b border-onyx-800/80">
      <div data-reveal className="delta-reveal max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Section Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between mb-16">
          <div>
            <div className="flex items-center gap-2 text-xs font-mono text-safety-orange tracking-widest uppercase mb-2">
              <span className="w-1.5 h-1.5 rounded-full bg-safety-orange" />
              <span>04 // SYSTEM ARCHITECTURE</span>
            </div>
            <h2 className="text-3xl sm:text-4xl font-display font-bold text-storm-50 tracking-tight">
              Technologies & Architectural Rationale
            </h2>
          </div>
          <p className="text-sm font-mono text-storm-300 mt-4 md:mt-0 max-w-md">
            Purpose-built integrations leveraging the full power of the Atlassian Forge ecosystem.
          </p>
        </div>

        {/* Tech Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {technologies.map((tech, idx) => {
            const Icon = tech.icon;
            return (
              <div
                key={idx}
                className="bg-onyx-900 rounded border border-onyx-800 p-6 flex flex-col justify-between shadow-tactical hover:border-onyx-700 hover:-translate-y-0.5 transition-all duration-200"
              >
                <div>
                  <div className="flex items-center gap-3 mb-4">
                    <div className={`w-9 h-9 rounded flex items-center justify-center border ${tech.accent}`}>
                      <Icon className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="font-display font-bold text-base text-storm-100">
                        {tech.name}
                      </h3>
                      <span className="font-mono text-[10px] text-storm-300 block">
                        {tech.role}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-3 text-xs leading-relaxed font-sans">
                    <div>
                      <span className="font-mono text-[10px] text-storm-300 block uppercase mb-0.5">
                        WHAT IT DOES
                      </span>
                      <p className="text-storm-200">{tech.what}</p>
                    </div>

                    <div>
                      <span className="font-mono text-[10px] text-safety-orange block uppercase mb-0.5">
                        WHY IT WAS CHOSEN
                      </span>
                      <p className="text-storm-300">{tech.why}</p>
                    </div>
                  </div>
                </div>

                <div className="mt-6 pt-3 border-t border-onyx-800/80 flex items-center justify-between text-[10px] font-mono text-storm-300">
                  <span>{tech.badge}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
