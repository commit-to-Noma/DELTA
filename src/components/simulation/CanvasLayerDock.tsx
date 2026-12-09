/**
 * DELTA Compact Geospatial Layer Control Dock
 *
 * Restrained engineering toolbar providing 4 primary layer toggles
 * plus a compact "More Layers" popover for secondary overlays.
 */

import React, { useState } from 'react';
import { ChevronDown, Layers } from 'lucide-react';
import type { CanvasLayerVisibility } from './GeographicSimulationCanvas';

interface LayerOption {
  key: keyof CanvasLayerVisibility;
  label: string;
  accent?: string;
}

const SECONDARY_LAYER_OPTIONS: LayerOption[] = [
  { key: 'satellite', label: 'Satellite' },
  { key: 'terrain', label: 'DEM Relief' },
  { key: 'contours', label: 'Contours' },
  { key: 'workOrders', label: 'Work Orders', accent: 'emerald' },
  { key: 'adversePonding', label: 'Adverse Rise', accent: 'amber' },
  { key: 'legend', label: 'Legend' }
];

interface CanvasLayerDockProps {
  activeLayers: CanvasLayerVisibility;
  onToggleLayer: (layer: keyof CanvasLayerVisibility) => void;
  visibleKeys?: (keyof CanvasLayerVisibility)[];
  compact?: boolean;
}

function isLayerActive(activeLayers: CanvasLayerVisibility, key: keyof CanvasLayerVisibility): boolean {
  if (key === 'legend' || key === 'workOrders' || key === 'adversePonding') {
    return activeLayers[key] !== false;
  }
  return Boolean(activeLayers[key]);
}

export const CanvasLayerDock: React.FC<CanvasLayerDockProps> = ({
  activeLayers,
  onToggleLayer,
  visibleKeys,
  compact = false
}) => {
  const [moreOpen, setMoreOpen] = useState(false);

  const showKey = (key: keyof CanvasLayerVisibility) => !visibleKeys || visibleKeys.includes(key);
  const secondaryOptions = SECONDARY_LAYER_OPTIONS.filter((o) => showKey(o.key));

  const waterActive = isLayerActive(activeLayers, 'water');
  const vectorsActive = isLayerActive(activeLayers, 'vectors');
  const facilitiesRoadsActive = isLayerActive(activeLayers, 'facilities') || isLayerActive(activeLayers, 'roads');
  const drainageActive = isLayerActive(activeLayers, 'drainage');

  const toggleFacilitiesAndRoads = () => {
    const next = !facilitiesRoadsActive;
    if (Boolean(activeLayers.facilities) !== next) onToggleLayer('facilities');
    if (Boolean(activeLayers.roads) !== next) onToggleLayer('roads');
  };

  return (
    <div
      className={`relative flex flex-wrap items-center gap-1.5 bg-onyx-950/90 border border-onyx-800 rounded px-2.5 ${
        compact ? 'py-1.5' : 'py-2'
      }`}
    >
      <span className="flex items-center gap-1 text-[10px] font-mono uppercase tracking-wider text-storm-300 mr-1">
        <Layers className="w-3 h-3 text-safety-orange" />
        Layers
      </span>

      {showKey('water') && (
        <button
          type="button"
          onClick={() => onToggleLayer('water')}
          aria-pressed={waterActive}
          className={`px-2 py-0.5 rounded text-[10px] font-mono border transition-colors ${
            waterActive
              ? 'bg-cyan-950/80 border-cyan-500/70 text-cyan-200'
              : 'bg-onyx-900/60 border-onyx-800 text-storm-200 hover:text-white hover:border-onyx-700'
          }`}
        >
          Flood Depth
        </button>
      )}

      {showKey('vectors') && (
        <button
          type="button"
          onClick={() => onToggleLayer('vectors')}
          aria-pressed={vectorsActive}
          className={`px-2 py-0.5 rounded text-[10px] font-mono border transition-colors ${
            vectorsActive
              ? 'bg-onyx-800 border-storm-500 text-white'
              : 'bg-onyx-900/60 border-onyx-800 text-storm-200 hover:text-white hover:border-onyx-700'
          }`}
        >
          Flow Vectors
        </button>
      )}

      {(showKey('facilities') || showKey('roads')) && (
        <button
          type="button"
          onClick={toggleFacilitiesAndRoads}
          aria-pressed={facilitiesRoadsActive}
          className={`px-2 py-0.5 rounded text-[10px] font-mono border transition-colors ${
            facilitiesRoadsActive
              ? 'bg-onyx-800 border-storm-500 text-white'
              : 'bg-onyx-900/60 border-onyx-800 text-storm-200 hover:text-white hover:border-onyx-700'
          }`}
        >
          Facilities &amp; Roads
        </button>
      )}

      {showKey('drainage') && (
        <button
          type="button"
          onClick={() => onToggleLayer('drainage')}
          aria-pressed={drainageActive}
          className={`px-2 py-0.5 rounded text-[10px] font-mono border transition-colors ${
            drainageActive
              ? 'bg-onyx-800 border-storm-500 text-white'
              : 'bg-onyx-900/60 border-onyx-800 text-storm-200 hover:text-white hover:border-onyx-700'
          }`}
        >
          Drainage
        </button>
      )}

      {secondaryOptions.length > 0 && (
        <div className="relative">
          <button
            type="button"
            onClick={() => setMoreOpen((v) => !v)}
            aria-expanded={moreOpen}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono border bg-onyx-900/80 border-onyx-700 text-storm-200 hover:text-white hover:border-onyx-600 transition-colors"
          >
            <span>More Layers</span>
            <ChevronDown className={`w-3 h-3 transition-transform ${moreOpen ? 'rotate-180' : ''}`} />
          </button>

          {moreOpen && (
            <>
              <div className="fixed inset-0 z-30" onClick={() => setMoreOpen(false)} />
              <div className="absolute left-0 top-full mt-1.5 z-40 w-44 rounded-md border border-onyx-700 bg-onyx-900 shadow-xl p-1.5 space-y-1">
                {secondaryOptions.map((opt) => {
                  const isActive = isLayerActive(activeLayers, opt.key);
                  let activeStyle = 'bg-onyx-800 border-storm-500 text-white';
                  if (opt.accent === 'emerald') activeStyle = 'bg-emerald-950/80 border-emerald-500/70 text-emerald-200';
                  else if (opt.accent === 'amber') activeStyle = 'bg-amber-950/80 border-amber-500/70 text-amber-200';

                  return (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => onToggleLayer(opt.key)}
                      aria-pressed={isActive}
                      className={`w-full text-left px-2.5 py-1 rounded text-[10px] font-mono border flex items-center justify-between transition-colors ${
                        isActive
                          ? activeStyle
                          : 'bg-onyx-950/70 border-onyx-800 text-storm-300 hover:text-white hover:border-onyx-700'
                      }`}
                    >
                      <span>{opt.label}</span>
                      <span className="text-[9px] uppercase">{isActive ? 'ON' : 'OFF'}</span>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
