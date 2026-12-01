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
}

const isMetric = (value: number | null | undefined): value is number =>
  typeof value === 'number' && Number.isFinite(value);

const volumeLabel = (value: number) =>
  `${value > 0 ? '+' : ''}${Math.round(value).toLocaleString()} m³`;

const depthLabel = (value: number) =>
  `${value >= 0 ? '−' : '+'}${(Math.abs(value) * 100).toFixed(1)} cm`;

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
  onCompare
}) => {
  const hasBaseline = isMetric(baselineVolumeM3) || isMetric(baselinePeakDepthM);
  const hasIntervention = isMetric(avoidedVolumeM3) || isMetric(peakDepthReductionM);

  return (
    <section
      className="rounded-lg border border-cyan-800/70 bg-onyx-900 p-3.5"
      aria-label="Baseline and intervention hydraulic comparison"
      data-testid="hydraulic-payoff-card"
    >
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-[11px] font-bold uppercase tracking-wider text-storm-100">
          Flood impact at a glance
        </h2>
        <span className="text-[10px] text-storm-400">
          Screening-model output · not observed field protection
        </span>
      </div>

      {hasBaseline && hasIntervention ? (
        <>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div className="rounded border-l-2 border-red-500 bg-onyx-950 p-2.5">
              <span className="block text-[9px] font-mono uppercase text-storm-400">Baseline inundation</span>
              <strong className="mt-1 block text-xl font-bold font-mono text-red-300">
                {isMetric(baselineVolumeM3) ? Math.round(baselineVolumeM3).toLocaleString() : '—'} m³
              </strong>
              <span className="text-[10px] text-storm-300">
                Peak depth {isMetric(baselinePeakDepthM) ? `${(baselinePeakDepthM * 100).toFixed(1)} cm` : '—'}
              </span>
            </div>

            <div className="rounded border-l-2 border-emerald-500 bg-onyx-950 p-2.5">
              <span className="block text-[9px] font-mono uppercase text-storm-400">
                {planLabel}: {planName || 'Intervention'}
              </span>
              <strong className="mt-1 block text-xl font-bold font-mono text-emerald-300">
                {isMetric(avoidedVolumeM3) ? volumeLabel(avoidedVolumeM3) : '—'}
              </strong>
              <span className="text-[10px] text-storm-300">
                Peak-depth change {isMetric(peakDepthReductionM) ? depthLabel(peakDepthReductionM) : '—'}
              </span>
            </div>
          </div>

          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[10px] text-storm-300">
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
            <p className="mt-1 text-[10px] text-storm-400">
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
              className="inline-flex items-center gap-1 rounded border border-cyan-700 px-2.5 py-1.5 text-[10px] font-bold text-cyan-200 hover:bg-cyan-950"
            >
              Compare interventions <ArrowRight className="h-3 w-3" />
            </button>
          )}
        </div>
      )}
    </section>
  );
};
