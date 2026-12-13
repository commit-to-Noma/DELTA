import React from 'react';
import { DeltaLogo } from '../common/DeltaLogo';
import { ArrowRight, MapPin, Compass, HeartHandshake } from 'lucide-react';

interface MissionVisionFooterProps {
  onEnterApp: () => void;
}

export const MissionVisionFooter: React.FC<MissionVisionFooterProps> = ({ onEnterApp }) => {
  return (
    <footer className="bg-onyx-950 border-t border-onyx-800 text-storm-300">
      {/* Closing CTA Band */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
        <div className="bg-onyx-900/90 rounded border border-onyx-800 p-8 sm:p-10 shadow-tactical flex flex-col lg:flex-row lg:items-center justify-between gap-8 mb-10">
          <div className="space-y-4 max-w-2xl">
            <div className="flex items-center gap-2 text-xs font-mono text-safety-orange tracking-widest uppercase">
              <span className="w-1.5 h-1.5 rounded-full bg-safety-orange" />
              <span>OPERATIONAL READINESS</span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-display font-bold text-storm-50 tracking-tight">
              Built for Municipal EOCs, Water Authorities, and Medical Campuses
            </h2>
            <p className="text-sm text-storm-300 font-sans leading-relaxed">
              Replace emergency guesswork with deterministic hydraulic comparison, accountable Rovo briefings, and governed Jira execution, all inside your Atlassian tenant.
            </p>
            <div className="pt-1 flex flex-wrap gap-3 font-mono text-xs text-storm-300">
              <div className="flex items-center gap-1.5 bg-onyx-950 px-3 py-1.5 rounded border border-onyx-800">
                <MapPin className="w-3.5 h-3.5 text-safety-orange" />
                <span>Municipal Emergency Ops</span>
              </div>
              <div className="flex items-center gap-1.5 bg-onyx-950 px-3 py-1.5 rounded border border-onyx-800">
                <Compass className="w-3.5 h-3.5 text-hydro-500" />
                <span>Water Authorities</span>
              </div>
              <div className="flex items-center gap-1.5 bg-onyx-950 px-3 py-1.5 rounded border border-onyx-800">
                <HeartHandshake className="w-3.5 h-3.5 text-purple-400" />
                <span>Medical Campuses</span>
              </div>
            </div>
          </div>

          <div className="flex-shrink-0">
            <button
              onClick={onEnterApp}
              className="w-full lg:w-auto flex items-center justify-center gap-3 bg-safety-orange hover:bg-safety-hover text-white text-sm font-mono font-semibold py-3.5 px-6 rounded shadow-safety transition-all border border-safety-dark group"
            >
              <span>Open Command Center</span>
              <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
            </button>
          </div>
        </div>

        {/* Mission, Vision & Try It in 5 Minutes */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-10">
          <div className="bg-onyx-900/70 rounded border border-onyx-800 p-5 space-y-2">
            <div className="font-mono text-[10px] uppercase tracking-wider text-hydro-400 font-bold">Mission</div>
            <p className="text-xs text-storm-200 font-sans leading-relaxed">
              Equip emergency teams with fast, deterministic flood screening directly inside Jira so mitigation choices are grounded in transparent physics rather than guesswork. Keep every approval and field dispatch accountable to a human Incident Commander.
            </p>
          </div>
          <div className="bg-onyx-900/70 rounded border border-onyx-800 p-5 space-y-2">
            <div className="font-mono text-[10px] uppercase tracking-wider text-purple-400 font-bold">Vision</div>
            <p className="text-xs text-storm-200 font-sans leading-relaxed">
              Turn every municipal work-management site into a zero-egress resilience hub where terrain models, AI explainability, and field operations share one auditable record. Expand seamlessly across custom city catchments using open elevation and infrastructure data.
            </p>
          </div>
          <div className="bg-onyx-900/70 rounded border border-onyx-800 p-5 space-y-2">
            <div className="font-mono text-[10px] uppercase tracking-wider text-emerald-400 font-bold">Try It in 5 Minutes</div>
            <ol className="text-xs text-storm-200 font-sans space-y-1 list-decimal list-inside">
              <li>Open <strong>DELTA Engine</strong> in Jira and run <strong>1. Simulate</strong> (50-Year storm + blockages).</li>
              <li>Compare interventions in <strong>2. Decide</strong> and sign an approval record.</li>
              <li>Click <strong>Dispatch to Jira</strong> in <strong>3. Dispatch</strong> and test the Done workflow gate.</li>
            </ol>
          </div>
        </div>

        {/* Footer & Mandatory Data Attribution */}
        <div className="pt-6 border-t border-onyx-800 space-y-3 font-mono text-xs text-storm-300">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
            <DeltaLogo size="sm" />
            <div className="text-center sm:text-right">
              DELTA · Decision Engine for Local Terrain &amp; Action · Simulate. Decide. Dispatch.
            </div>
          </div>
          <p className="text-[11px] font-sans text-storm-400 text-center sm:text-left leading-relaxed">
            Contains information from OpenStreetMap contributors, available under the ODbL. Elevation: USGS 3DEP (public domain). Aerial imagery: USGS National Map (public domain). Rainfall: NOAA Atlas 14 (public domain).
          </p>
        </div>
      </div>
    </footer>
  );
};
