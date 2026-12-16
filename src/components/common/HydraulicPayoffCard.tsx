import React from 'react';
import { ArrowRight, Hospital, Route } from 'lucide-react';

interface HydraulicPayoffCardProps {
  planName?: string | null;
  planLabel?: string;
  baselineVolumeM3?: number | null;
  baselinePeakDepthM?: number | null;
  avoidedVolumeM3?: number | null;
  peakDepthReductionM?: number | null;
  protectedRoadNames?: string[] | null;
  improvedHospitalNames?: string[] | null;
  emptyMessage?: string;
  onCompare?: () => void;
  compact?: boolean;
}

const isMetric = (value: number | null | undefined): value is number =>
  typeof value === 'number' && Number.isFinite(value);

const volumeLabel = (value: number) =>
  `${value > 0 ? '+' : ''}${Math.round(value).toLocaleString()} m³`;

const depthLabel = (value: number) => {
  const cm = Math.abs(value) * 100;
  if (cm < 0.05) return '0.0 cm';
  return `${value > 0 ? '−' : '+'}${cm.toFixed(1)} cm`;
};

export const HydraulicPayoffCard: React.FC<HydraulicPayoffCardProps> = ({
  planName,
  planLabel = 'Plan comparison',
  baselineVolumeM3,
  baselinePeakDepthM,
  avoidedVolumeM3,
  peakDepthReductionM,
  protectedRoadNames,
  improvedHospitalNames,
  emptyMessage = 'Run an intervention comparison to show matched screening metrics.',
  onCompare,
  compact = false
}) => {
  const hasBaseline = isMetric(baselineVolumeM3) || isMetric(baselinePeakDepthM);
  const hasIntervention = isMetric(avoidedVolumeM3) || isMetric(peakDepthReductionM);

  return (
    <section
      className={`rounded-xl border border-cyan-800/70 bg-onyx-900 shadow-md ${compact ? 'p-2.5' : 'p-4'}`}
      aria-label="Baseline and intervention hydraulic comparison"
      data-testid="hydraulic-payoff-card"
    >
      <div className={`${compact ? 'mb-1.5' : 'mb-3'} flex flex-wrap items-baseline justify-between gap-2`}>
        <h2 className="text-[11px] font-bold uppercase tracking-wider text-storm-100">
          Flood impact at a glance
        </h2>
        <span className="text-[10px] text-storm-300">
          Screening-model output · not observed field protection
        </span>
      </div>

      {hasBaseline && hasIntervention ? (
        <>
          <div className={`grid grid-cols-1 sm:grid-cols-2 ${compact ? 'gap-2' : 'gap-3'}`}>
            <div className={`rounded-lg border-l-4 border-red-500 bg-onyx-950 shadow-sm transition-all duration-200 hover:shadow-cyan-900/10 ${compact ? 'p-2' : 'p-3'}`}>
              <span className="block text-[9px] font-mono uppercase text-storm-300 tracking-wider">Baseline inundation</span>
              <strong className={`block font-bold font-mono text-red-300 tracking-tight ${compact ? 'mt-0.5 text-lg' : 'mt-1.5 text-2xl'}`}>
                {isMetric(baselineVolumeM3) ? Math.round(baselineVolumeM3).toLocaleString() : '—'} m³
              </strong>
              <span className={`text-[10px] text-storm-300 block ${compact ? 'mt-0.5' : 'mt-1'}`}>
                Peak (river channel cell) {isMetric(baselinePeakDepthM) ? `${(baselinePeakDepthM * 100).toFixed(1)} cm` : '—'}
              </span>
            </div>

            <div className={`rounded-lg border-l-4 border-emerald-500 bg-onyx-950 shadow-sm transition-all duration-200 hover:shadow-cyan-900/10 ${compact ? 'p-2' : 'p-3'}`}>
              <span className="block text-[9px] font-mono uppercase text-storm-300 tracking-wider">
                {planLabel}: {planName || 'Intervention'}
              </span>
              <strong className={`block font-bold font-mono text-emerald-300 tracking-tight ${compact ? 'mt-0.5 text-lg' : 'mt-1.5 text-2xl'}`}>
                {isMetric(avoidedVolumeM3) ? volumeLabel(avoidedVolumeM3) : '—'}
              </strong>
              <span className={`text-[10px] text-storm-300 block ${compact ? 'mt-0.5' : 'mt-1'}`}>
                Peak change (river channel cell) {isMetric(peakDepthReductionM) ? depthLabel(peakDepthReductionM) : '—'}
              </span>
            </div>
          </div>

          <div className={`${compact ? 'mt-1.5' : 'mt-2'} flex flex-wrap gap-x-4 gap-y-1 text-[10px] text-storm-300`}>
            {protectedRoadNames && (
              <span className="inline-flex items-center gap-1">
                <Route className="h-3 w-3 text-cyan-300" />
                {protectedRoadNames.length} screened corridor{protectedRoadNames.length === 1 ? '' : 's'} improved
              </span>
            )}
            {improvedHospitalNames && (
              <span className="inline-flex items-center gap-1">
                <Hospital className="h-3 w-3 text-cyan-300" />
                {improvedHospitalNames.length} healthcare access screening{improvedHospitalNames.length === 1 ? '' : 's'} improved
              </span>
            )}
          </div>

          {protectedRoadNames && protectedRoadNames.length > 0 && (
            <p className="mt-1 text-[10px] text-storm-300">
              Screened corridors: {protectedRoadNames.join(', ')}
            </p>
          )}
        </>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-[11px] text-storm-300">{emptyMessage}</p>
          {onCompare && (
            <button
              type="button"
              onClick={onCompare}
            className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-700 px-3 py-2 text-[10px] font-bold text-cyan-200 hover:bg-cyan-950 hover:border-cyan-600 transition-all duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-cyan-700/50"
            >
            Compare interventions <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}
    </section>
  );
};
