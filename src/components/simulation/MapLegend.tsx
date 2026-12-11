import React from 'react';
const BANDS = [
  { color: 'rgba(220,38,38,.95)', label: '≥ 60cm: Deep Inundation' }, { color: 'rgba(249,115,22,.88)', label: '30–60cm: Substantial Inundation' },
  { color: 'rgba(37,99,235,.82)', label: '15–30cm: Moderate Ponding' }, { color: 'rgba(56,189,248,.65)', label: '5–15cm: Shallow Surface Water' },
  { color: 'rgba(14,165,233,.30)', label: '< 5cm: Surface Wetting / Sheen' }];
const DELTA = [{ color: 'rgba(16,185,129,.85)', label: 'Avoided Volume (Plan)' }, { color: 'rgba(245,158,11,.85)', label: 'Deflected Ponding' }, { color: 'rgba(148,163,184,.30)', label: 'Unchanged Domain' }];
export const MapLegend: React.FC<{ viewMode?: 'standard' | 'delta' }> = ({ viewMode = 'standard' }) => (
  <div
    data-testid="docked-map-legend"
    className={`grid grid-cols-1 ${viewMode !== 'delta' ? 'md:grid-cols-2' : ''} gap-3 bg-onyx-950 border border-onyx-800 rounded px-3 py-2.5 text-[11px]`}
  >
    <div className="space-y-1.5">
      <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-safety-orange">
        {viewMode === 'delta' ? 'DELTA: AVOIDED FLOOD' : 'DELTA SCREENING DEPTHS'}
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {(viewMode === 'delta' ? DELTA : BANDS).map((b) => (
          <span key={b.label} className="inline-flex items-center gap-1.5 text-storm-200">
            <span className="inline-block w-2.5 h-2.5 rounded-sm shrink-0" style={{ background: b.color }} />
            {b.label}
          </span>
        ))}
      </div>
      {viewMode !== 'delta' ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] font-mono text-storm-300">
          <span>
            ROADS: <span className="text-emerald-400">■&lt;15cm</span> <span className="text-amber-400">■15-30cm</span> <span className="text-red-400">■≥30cm</span>
          </span>
          <span className="text-storm-400">* 2D model estimate; verify field access.</span>
        </div>
      ) : (
        <div className="text-[10px] font-mono text-storm-300">Shows depth reduction vs baseline</div>
      )}
    </div>

    {viewMode !== 'delta' && (
      <div className="space-y-1.5 md:border-l md:border-onyx-800 md:pl-3">
        <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-cyan-300">
          MAP SYMBOLS (ANSI / NAPSG) — hover any symbol on map
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-2.5 gap-y-1.5 text-[10px] text-storm-200">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-flex items-center justify-center w-3.5 h-3.5 rounded-[2px] bg-[#1d4ed8] border border-white text-white font-bold text-[8px] leading-none shrink-0">H</span>
            Hospital
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-flex items-center justify-center w-3.5 h-3.5 rounded-[2px] bg-[#0f172a] border border-sky-400 text-sky-300 font-bold text-[8px] leading-none shrink-0">|||</span>
            Open Drain
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-flex items-center justify-center w-3.5 h-3.5 rounded-full bg-[#dc2626] border border-white text-white font-bold text-[8px] leading-none shrink-0">✕</span>
            Blocked Drain
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-flex items-center justify-center w-3.5 h-3.5 rounded-full bg-[#0891b2] border border-white text-white font-bold text-[8px] leading-none shrink-0">P</span>
            Mobile Pump
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-flex items-center justify-center w-4 h-2.5 rounded-[2px] bg-[#f97316] border border-white text-white font-bold text-[7px] leading-none shrink-0">//</span>
            Flood Barrier
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-flex items-center justify-center w-3.5 h-3.5 text-emerald-400 font-bold text-[11px] leading-none shrink-0">◆</span>
            Culvert Jetting
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="text-white font-bold shrink-0">→</span>
            Flow Direction
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-flex items-center justify-center w-3 h-3 border border-amber-400 text-amber-400 font-bold text-[8px] leading-none shrink-0">/</span>
            Adverse Rise
          </span>
        </div>
      </div>
    )}
  </div>
);
