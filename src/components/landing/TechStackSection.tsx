import React, { useMemo } from 'react';
import { Layers, Sparkles, Network, Ticket, Binary, ShieldCheck } from 'lucide-react';
import { loadBostonCatchment } from '../../data/catchmentLoader';

export const TechStackSection: React.FC = () => {
  const dataset = useMemo(() => loadBostonCatchment(), []);
  const { nx, ny } = dataset.metadata.grid;

  const technologies = [
    {
      name: 'Atlassian Forge',
      role: 'Serverless Platform & UI Runtime',
      badge: 'ATLASSIAN NATIVE',
      evidence: 'manifest.yml · tests/forgeResolver.test.ts',
      icon: Layers,
      what: 'Runs Node.js 22 resolvers, Forge KVS storage, and Custom UI modules directly inside the customer’s Atlassian tenant.',
      why: 'Keeps simulation telemetry inside your Atlassian tenant with native Jira SSO and project-scoped permissions.',
    },
    {
      name: 'Atlassian Rovo',
      role: 'Contextual AI Agent & MCP (8 Tools)',
      badge: 'ATLASSIAN NATIVE',
      evidence: 'scripts/verify-rovo-mcp.mjs · tests/rovoAndTeamworkGraph.test.ts',
      icon: Sparkles,
      what: 'Exposes 8 read-only tools grounded in Forge KVS to explain intervention trade-offs and run 10-minute what-if bursts.',
      why: 'Translates hydraulic rasters into clear commander briefings without autonomous write access.',
    },
    {
      name: 'Teamwork Graph (TWG)',
      role: 'Best-Effort Jira & Graph Context',
      badge: 'ATLASSIAN NATIVE',
      evidence: 'src/resolvers/teamworkGraph.js · tests/rovoAndTeamworkGraph.test.ts',
      icon: Network,
      what: 'Queries Atlassian Teamwork Graph and live Jira issues when available, merging them with packaged catchment asset metadata (or returning TWG_UNAVAILABLE).',
      why: 'Surfaces related incidents and catchment context without fabricating graph nodes when external APIs are unavailable.',
    },
    {
      name: 'Jira & Confluence Governance',
      role: 'Crewed Dispatch, Gate & Audit',
      badge: 'ATLASSIAN NATIVE',
      evidence: 'src/resolvers/jsmDispatcher.js · tests/jsmDispatcher.test.ts',
      icon: Ticket,
      what: 'Binds SHA-256 verified KVS decisions to Jira work orders and per-specialist subtasks, enforces the Done workflow gate, and publishes opt-in Confluence audits.',
      why: 'Turns simulation results into tracked, auditable field execution with SLA accountability.',
    },
    {
      name: 'Deterministic Hydrology Engine',
      role: '2D Diffusive-Wave Overland Solver',
      badge: 'DETERMINISTIC CORE',
      evidence: 'src/simulation/hydraulicSolver.ts · tests/hydraulicSolver.test.ts',
      icon: Binary,
      what: `Executes a mass-conserving 2D overland flow solver on ${nx}×${ny} USGS 3DEP and custom catchment grids.`,
      why: 'Deterministic physics-based computation yields reproducible, mass-balanced comparisons across identical storms.',
    },
    {
      name: 'Modern Web & Canvas Stack',
      role: 'Topographic Visualization & UI Shell',
      badge: 'GEOSPATIAL UI',
      evidence: 'src/components/simulation/ · tests/phase1Map.test.ts',
      icon: ShieldCheck,
      what: 'React, TypeScript, Tailwind CSS, and HTML5 Canvas rendering contours, flow vectors, and the Before/After Swipe Slider.',
      why: 'Combines interactive Canvas-based terrain visualization with strict TypeScript type safety.',
    },
  ];

  return (
    <section id="technologies" className="scroll-mt-16 py-20 bg-onyx-950 border-b border-onyx-800/80">
      <div data-reveal className="delta-reveal max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Section Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between mb-16">
          <div>
            <div className="flex items-center gap-2 text-xs font-mono text-storm-200 tracking-widest uppercase mb-2">
              <span className="w-1.5 h-1.5 rounded-full bg-storm-300" />
              <span>04 // SYSTEM ARCHITECTURE</span>
            </div>
            <h2 className="text-3xl sm:text-4xl font-display font-bold text-storm-50 tracking-tight">
              Technologies &amp; Architectural Rationale
            </h2>
          </div>
          <p className="text-sm font-mono text-storm-300 mt-4 md:mt-0 max-w-md">
            Purpose-built integrations leveraging the Atlassian Forge ecosystem.
          </p>
        </div>

        {/* Tech Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {technologies.map((tech, idx) => {
            const Icon = tech.icon;
            return (
              <div
                key={idx}
                className="bg-onyx-900 rounded border border-onyx-800 p-6 flex flex-col justify-between shadow-tactical hover:border-onyx-700 transition-all duration-200"
              >
                <div>
                  <div className="flex items-center gap-3 mb-4">
                    <div className="w-9 h-9 rounded flex items-center justify-center border border-onyx-700 bg-onyx-950 text-hydro-500">
                      <Icon className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="font-display font-bold text-base text-storm-100">
                        {tech.name}
                      </h3>
                      <span className="font-mono text-xs text-storm-300 block">
                        {tech.role}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-3 text-xs leading-relaxed font-sans">
                    <div>
                      <span className="font-mono text-xs text-storm-300 block uppercase mb-0.5">
                        WHAT IT DOES
                      </span>
                      <p className="text-storm-200">{tech.what}</p>
                    </div>

                    <div>
                      <span className="font-mono text-xs text-storm-200 block uppercase mb-0.5">
                        WHY IT WAS CHOSEN
                      </span>
                      <p className="text-storm-300">{tech.why}</p>
                    </div>
                  </div>
                </div>

                <div className="mt-6 pt-3 border-t border-onyx-800/80 flex flex-col gap-1 text-xs font-mono text-storm-300">
                  <span className="text-storm-200">{tech.badge}</span>
                  <span className="text-storm-300 truncate" title={tech.evidence}>
                    Evidence: {tech.evidence}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
