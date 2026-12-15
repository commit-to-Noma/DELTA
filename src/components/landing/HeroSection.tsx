import React from 'react';
import { TerrainContourCanvas } from '../terrain/TerrainContourCanvas';
import { ArrowRight, Activity, ShieldCheck, Sparkles, Lock, Ticket } from 'lucide-react';

interface HeroSectionProps {
  onEnterApp: () => void;
}

export const HeroSection: React.FC<HeroSectionProps> = ({ onEnterApp }) => {
  return (
    <section className="relative flex flex-col justify-center border-b border-onyx-800/80 bg-onyx-950 overflow-hidden">
      {/* Background Interactive Topographic Visualizer */}
      <div className="absolute inset-0 z-0 opacity-80">
        <TerrainContourCanvas className="w-full h-full" showCoordinates={false} />
      </div>

      {/* Subtle Dark Vignette Gradients */}
      <div className="absolute inset-0 pointer-events-none bg-gradient-to-t from-onyx-950 via-transparent to-onyx-950/75" />
      <div className="absolute inset-0 pointer-events-none bg-gradient-to-r from-onyx-950/90 via-onyx-950/40 to-transparent" />

      {/* Main Content Container */}
      <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-12">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          {/* Hero Slogan & Title */}
          <div className="lg:col-span-7">
            <h1 className="text-3xl sm:text-4xl lg:text-[42px] xl:text-[48px] font-display font-bold tracking-tight text-storm-50 leading-tight sm:leading-tight lg:leading-[1.22] xl:leading-[1.22] mb-4">
              <span className="block">Urban Flood Physics &amp;</span>
              <span className="block mt-1 text-transparent bg-clip-text bg-gradient-to-r from-storm-100 via-storm-300 to-storm-500">
                Governed Jira Dispatch.
              </span>
            </h1>

            <div className="flex flex-wrap items-center gap-3 mb-4">
              <span className="font-mono text-base sm:text-lg font-medium text-safety-orange tracking-widest uppercase">
                Simulate. Decide. Dispatch.
              </span>
              <div className="h-4 w-[1px] bg-onyx-700 hidden sm:block" />
              <span className="font-mono text-xs text-storm-300">
                URBAN FLOOD HYDRAULICS IN ATLASSIAN JIRA
              </span>
            </div>

            <p className="text-sm sm:text-base text-storm-300 leading-relaxed font-sans max-w-2xl mb-6">
              Built for <strong className="text-storm-100 font-semibold">hospital healthcare operations, campus facilities teams, and emergency coordinators already running Jira</strong>. When extreme rain threatens ambulance bays or campus infrastructure, <strong className="text-storm-100 font-semibold">DELTA</strong> runs deterministic 2D flood physics inside Atlassian Forge (preloaded with Boston Longwood or any uploaded <strong className="text-storm-100 font-semibold">2 MB GeoJSON catchment</strong>) and dispatches natively across Jira Software, Jira Work Management, or JSM with Confluence playbooks, Rovo insights, and workflow governance.
            </p>

            {/* Primary CTA and Spec Buttons */}
            <div className="flex flex-wrap items-center gap-4">
              <button
                onClick={onEnterApp}
                className="flex items-center gap-3 bg-safety-orange hover:bg-safety-hover text-white font-mono text-sm font-semibold px-6 py-3.5 rounded shadow-safety transition-all duration-150 border border-safety-dark group"
              >
                <span>Open Command Center</span>
                <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
              </button>

              <a
                href="#workflow"
                className="flex items-center gap-2 bg-onyx-900/90 hover:bg-onyx-850 text-storm-200 font-mono text-xs px-5 py-3.5 rounded border border-onyx-700 transition-colors shadow-tactical"
              >
                <Activity className="w-4 h-4 text-hydro-500" />
                <span>Explore Engine</span>
              </a>
            </div>
          </div>

          {/* Bundled Real Flood-Layer District Preview (Zero External Requests) */}
          <div className="lg:col-span-5">
            <div className="rounded-lg border border-onyx-700/80 bg-onyx-900/90 p-2.5 shadow-2xl">
              <img
                src="./district-flood-hero.png"
                alt="Boston Longwood 2D flood screening layer over USGS 3DEP and OpenStreetMap"
                className="w-full h-auto rounded border border-onyx-800 object-cover"
              />
              <div className="mt-2 px-1 flex items-center justify-between text-[11px] font-mono text-storm-300">
                <span>Boston Longwood 2D flood screening layer</span>
                <span className="text-hydro-400">USGS 3DEP + OSM</span>
              </div>
            </div>
          </div>
        </div>

        {/* Live Operational Spec HUD Cards */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4 mt-8">
          <div className="delta-fade-up bg-onyx-900/85 backdrop-blur-md p-3.5 rounded border border-onyx-800 hover:border-onyx-700 hover:-translate-y-0.5 transition-all duration-200 shadow-tactical" style={{ animationDelay: '60ms' }}>
            <div className="flex items-center justify-between text-storm-300 mb-1">
              <span className="font-mono text-[10px] uppercase">FORGE TENANT RUNTIME</span>
              <ShieldCheck className="w-3.5 h-3.5 text-hydro-500" />
            </div>
            <div className="font-display font-semibold text-lg text-storm-100">Runs on Atlassian</div>
            <div className="font-mono text-[10px] text-storm-300 mt-0.5">2D Physics Inside Your Tenant</div>
          </div>

          <div className="delta-fade-up bg-onyx-900/85 backdrop-blur-md p-3.5 rounded border border-onyx-800 hover:border-onyx-700 hover:-translate-y-0.5 transition-all duration-200 shadow-tactical" style={{ animationDelay: '120ms' }}>
            <div className="flex items-center justify-between text-storm-300 mb-1">
              <span className="font-mono text-[10px] uppercase">GOVERNED WORKFLOW</span>
              <Lock className="w-3.5 h-3.5 text-safety-orange" />
            </div>
            <div className="font-display font-semibold text-lg text-safety-orange">Jira Approval Gate</div>
            <div className="font-mono text-[10px] text-storm-300 mt-0.5">SHA-256 Verified KVS Record</div>
          </div>

          <div className="delta-fade-up bg-onyx-900/85 backdrop-blur-md p-3.5 rounded border border-onyx-800 hover:border-onyx-700 hover:-translate-y-0.5 transition-all duration-200 shadow-tactical" style={{ animationDelay: '180ms' }}>
            <div className="flex items-center justify-between text-storm-300 mb-1">
              <span className="font-mono text-[10px] uppercase">GROUNDED AI &amp; MCP</span>
              <Sparkles className="w-3.5 h-3.5 text-purple-400" />
            </div>
            <div className="font-display font-semibold text-lg text-storm-100">Atlassian Rovo</div>
            <div className="font-mono text-[10px] text-storm-300 mt-0.5">8 Read-Only Tools • Human Decides</div>
          </div>

          <div className="delta-fade-up bg-onyx-900/85 backdrop-blur-md p-3.5 rounded border border-onyx-800 hover:border-onyx-700 hover:-translate-y-0.5 transition-all duration-200 shadow-tactical" style={{ animationDelay: '240ms' }}>
            <div className="flex items-center justify-between text-storm-300 mb-1">
              <span className="font-mono text-[10px] uppercase">FIELD EXECUTION</span>
              <Ticket className="w-3.5 h-3.5 text-emerald-400" />
            </div>
            <div className="font-display font-semibold text-lg text-storm-100">ICS Task Force Dispatch</div>
            <div className="font-mono text-[10px] text-storm-300 mt-0.5">Jira Components • ICS Task Forces • Playbooks</div>
          </div>
        </div>

        {/* Clean Non-Overlapping Technical Metadata Strip */}
        <div className="mt-4 pt-3 border-t border-onyx-800/80 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-storm-400">
          <span className="flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-safety-orange" />
            <span>REFERENCE CRS: EPSG:26986 (Boston Longwood)</span>
          </span>
          <span>64×64 dataset at 25 m; Compare Plans uses a coarsened 50 m solve for speed; Live Playback uses 25 m</span>
        </div>
      </div>
    </section>
  );
};
