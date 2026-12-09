import React from 'react';
import { DeltaLogo } from '../common/DeltaLogo';
import { ArrowRight, MapPin, Compass, HeartHandshake } from 'lucide-react';

interface MissionVisionFooterProps {
  onEnterApp: () => void;
}

export const MissionVisionFooter: React.FC<MissionVisionFooterProps> = ({ onEnterApp }) => {
  return (
    <footer className="bg-onyx-950 border-t border-onyx-800 text-storm-300">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-10">
        {/* Mission & Vision */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-onyx-900 rounded border border-onyx-800 p-6 space-y-2 shadow-tactical">
            <div className="font-mono text-xs uppercase tracking-widest text-storm-200">
              MISSION
            </div>
            <p className="text-sm text-storm-200 font-sans leading-relaxed">
              Equip municipal emergency operations teams with deterministic 2D flood screening directly inside Jira before crews deploy. Every intervention is compared against the same baseline storm so commanders approve actions backed by computed physics rather than radio guesswork.
            </p>
          </div>

          <div className="bg-onyx-900 rounded border border-onyx-800 p-6 space-y-2 shadow-tactical">
            <div className="font-mono text-xs uppercase tracking-widest text-storm-200">
              VISION
            </div>
            <p className="text-sm text-storm-200 font-sans leading-relaxed">
              Make physics-grounded flood triage and auditable work-order dispatch standard across every urban district that depends on critical hospital corridors. Keep all terrain models, AI briefings, and human approvals inside the customer&apos;s own Atlassian tenant.
            </p>
          </div>
        </div>

        {/* Closing CTA Band */}
        <div className="bg-onyx-900/90 rounded border border-onyx-800 p-8 sm:p-10 shadow-tactical flex flex-col lg:flex-row lg:items-center justify-between gap-8">
          <div className="space-y-4 max-w-2xl">
            <div className="flex items-center gap-2 text-xs font-mono text-storm-200 tracking-widest uppercase">
              <span className="w-1.5 h-1.5 rounded-full bg-storm-300" />
              <span>OPERATIONAL READINESS</span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-display font-bold text-storm-50 tracking-tight">
              Built for Municipal EOCs, Water Authorities, and Medical Campuses
            </h2>
            <p className="text-sm text-storm-300 font-sans leading-relaxed">
              Replace emergency guesswork with deterministic hydraulic comparison, accountable Rovo briefings, and governed Jira execution—all inside your Atlassian tenant.
            </p>
            <div className="pt-1 flex flex-wrap gap-3 font-mono text-xs text-storm-200">
              <div className="flex items-center gap-1.5 bg-onyx-950 px-3 py-1.5 rounded border border-onyx-800">
                <MapPin className="w-3.5 h-3.5 text-hydro-500" />
                <span>Municipal Emergency Ops</span>
              </div>
              <div className="flex items-center gap-1.5 bg-onyx-950 px-3 py-1.5 rounded border border-onyx-800">
                <Compass className="w-3.5 h-3.5 text-hydro-500" />
                <span>Water Authorities</span>
              </div>
              <div className="flex items-center gap-1.5 bg-onyx-950 px-3 py-1.5 rounded border border-onyx-800">
                <HeartHandshake className="w-3.5 h-3.5 text-hydro-500" />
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

        {/* Single-line Footer */}
        <div className="pt-6 border-t border-onyx-800 flex flex-col sm:flex-row items-center justify-between gap-4 font-mono text-xs text-storm-200">
          <DeltaLogo size="sm" />
          <div className="text-center sm:text-right">
            DELTA · Decision Engine for Local Terrain &amp; Action · Simulate. Decide. Dispatch.
          </div>
        </div>
      </div>
    </footer>
  );
};
