/**
 * DELTA Synchronized Side-by-Side & Curtain Comparison Canvas
 *
 * Compares Baseline vs. Selected Intervention under identical storm, geometry,
 * initial conditions, and disruption state.
 *
 * Preserves the authoritative signed delta convention:
 *   Δh = h_baseline - h_plan
 *   - Positive (+): Local drawdown (beneficial floodwater reduction)
 *   - Negative (-): Additional water under intervention (adverse local ponding)
 */

import React, { useState, useMemo, useRef } from 'react';
import { Columns, SlidersHorizontal, Layers, AlertTriangle, CheckCircle2 } from 'lucide-react';
import type { BostonCatchmentDataset, CriticalFacility, RoadSegment } from '../../data/catchmentLoader';
import { gridToLatLon } from '../../data/catchmentLoader';
import type { OperationalWorkOrder } from '../../simulation/workOrderEngine';
import {
  GeographicSimulationCanvas,
  CanvasLayerVisibility,
  CellHoverInfo
} from './GeographicSimulationCanvas';

export type ComparisonViewMode = 'side-by-side' | 'curtain' | 'delta' | 'swipe';

export interface SharedCellDeltaReading {
  row: number;
  col: number;
  lat: number;
  lon: number;
  elevationM: number;
  baselineDepthM: number;
  planDepthM: number;
  signedDeltaM: number; // h_baseline - h_plan (+ drawdown, - adverse rise)
  classification: 'BENEFICIAL_DRAWDOWN' | 'ADVERSE_PONDING' | 'UNCHANGED';
  roadName?: string;
  facilityName?: string;
  inletId?: string;
}

/**
 * Pure deterministic helper computing exact signed cell comparison reading.
 * Exported for unit testing of Δh = h_baseline - h_plan semantics.
 */
export function computeCellComparisonReading(
  dataset: BostonCatchmentDataset,
  baselineDepth: Float64Array,
  planDepth: Float64Array,
  row: number,
  col: number
): SharedCellDeltaReading {
  const { nx } = dataset.metadata.grid;
  const idx = row * nx + col;
  const baseD = baselineDepth[idx] || 0;
  const planD = planDepth[idx] || 0;
  const signedDeltaM = Math.round((baseD - planD) * 1000) / 1000;
  const { lat, lon } = gridToLatLon(row, col);
  const elevationM = dataset.elevationMatrix[row]?.[col] ?? 0;

  let classification: SharedCellDeltaReading['classification'] = 'UNCHANGED';
  if (signedDeltaM >= 0.01) classification = 'BENEFICIAL_DRAWDOWN';
  else if (signedDeltaM <= -0.01) classification = 'ADVERSE_PONDING';

  const facility = dataset.criticalFacilities.find((f) => f.gridCell[0] === row && f.gridCell[1] === col);
  const inlet = dataset.modelledDrainageInlets.find((d) => d.gridCell[0] === row && d.gridCell[1] === col);
  const road = dataset.criticalRoads.find((r) => r.gridCells.some(([rr, cc]) => rr === row && cc === col));

  return {
    row,
    col,
    lat: Math.round(lat * 100000) / 100000,
    lon: Math.round(lon * 100000) / 100000,
    elevationM: Math.round(elevationM * 100) / 100,
    baselineDepthM: Math.round(baseD * 1000) / 1000,
    planDepthM: Math.round(planD * 1000) / 1000,
    signedDeltaM,
    classification,
    roadName: road?.name,
    facilityName: facility?.name,
    inletId: inlet?.inletId
  };
}

interface SplitComparisonCanvasProps {
  dataset: BostonCatchmentDataset;
  baselineWaterDepth: Float64Array;
  planWaterDepth: Float64Array;
  planShortLabel: string;
  baselineLabel?: string;
  activeLayers: CanvasLayerVisibility;
  comparisonMode: ComparisonViewMode;
  onChangeComparisonMode: (mode: ComparisonViewMode) => void;
  selectedCell: { row: number; col: number } | null;
  selectedRoadId: string | null;
  selectedFacilityId: string | null;
  stagedWorkOrders?: OperationalWorkOrder[];
  customActions?: { id: string; row: number; col: number; type: string; strength?: number }[];
  activePlanId?: 'plan-alpha' | 'plan-beta' | 'plan-gamma' | 'plan-custom' | null;
  onSelectCell: (cell: { row: number; col: number } | null) => void;
  onSelectRoad: (road: RoadSegment | null) => void;
  onSelectFacility: (facility: CriticalFacility | null) => void;
}

export const SplitComparisonCanvas: React.FC<SplitComparisonCanvasProps> = ({
  dataset,
  baselineWaterDepth,
  planWaterDepth,
  planShortLabel,
  baselineLabel = 'Baseline (No Intervention)',
  activeLayers,
  comparisonMode,
  onChangeComparisonMode,
  selectedCell,
  selectedRoadId,
  selectedFacilityId,
  stagedWorkOrders = [],
  customActions = [],
  activePlanId = null,
  onSelectCell,
  onSelectRoad,
  onSelectFacility
}) => {
  const [syncedHover, setSyncedHover] = useState<{ row: number; col: number } | null>(null);
  const [curtainPercent, setCurtainPercent] = useState<number>(50);
  const splitContainerRef = useRef<HTMLDivElement | null>(null);
  const draggingDividerRef = useRef<boolean>(false);

  const updateDividerFromPointer = (clientX: number) => {
    const el = splitContainerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const pct = Math.round(Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100)));
    setCurtainPercent(pct);
  };

  const activeCellCoords = syncedHover || selectedCell;

  const cellReading: SharedCellDeltaReading | null = useMemo(() => {
    if (!activeCellCoords) return null;
    return computeCellComparisonReading(
      dataset,
      baselineWaterDepth,
      planWaterDepth,
      activeCellCoords.row,
      activeCellCoords.col
    );
  }, [activeCellCoords, dataset, baselineWaterDepth, planWaterDepth]);

  const handleHover = (info: CellHoverInfo | null) => {
    setSyncedHover(info ? { row: info.row, col: info.col } : null);
  };

  const handleClick = (info: CellHoverInfo) => {
    onSelectCell({ row: info.row, col: info.col });
  };

  // Synced reticle coordinate shown on both sides
  const syncedReticleCell = syncedHover || selectedCell;

  return (
    <div className="flex flex-col gap-2 flex-1 min-h-0">
      {/* Mode Selector Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex bg-onyx-950 border border-onyx-800 rounded-lg p-1 text-[10px] font-mono shadow-sm">
          <button
            type="button"
            onClick={() => onChangeComparisonMode('delta')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md transition-all duration-200 ease-in-out ${
              comparisonMode === 'delta'
                ? 'bg-emerald-900/70 border border-emerald-500/70 text-emerald-100 font-bold shadow-inner'
                : 'text-storm-300 hover:text-storm-200 hover:bg-onyx-850'
            }`}
          >
            <Layers className="w-3 h-3 text-emerald-400" />
            <span>Signed Δh Overlay</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeComparisonMode('side-by-side')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md transition-all duration-200 ease-in-out ${
              comparisonMode === 'side-by-side'
                ? 'bg-onyx-800 text-white font-bold shadow-inner'
                : 'text-storm-300 hover:text-storm-200 hover:bg-onyx-850'
            }`}
          >
            <Columns className="w-3 h-3 text-cyan-400" />
            <span>Side-by-Side</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeComparisonMode('curtain')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md transition-all duration-200 ease-in-out ${
              comparisonMode === 'curtain'
                ? 'bg-onyx-800 text-white font-bold shadow-inner'
                : 'text-storm-300 hover:text-storm-200 hover:bg-onyx-850'
            }`}
          >
            <SlidersHorizontal className="w-3 h-3 text-safety-orange" />
            <span>Comparison Curtain</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeComparisonMode('swipe')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded transition-colors ${
              comparisonMode === 'swipe'
                ? 'bg-onyx-800 text-white font-bold'
                : 'text-storm-300 hover:text-storm-200'
            }`}
          >
            <Layers className="w-3 h-3 text-purple-400" />
            <span>Swipe Slider</span>
          </button>
        </div>

        <div className="text-[10px] font-mono text-storm-300 flex flex-wrap items-center gap-x-2">
          <span>
            Convention: <span className="text-storm-200">Δh = h_baseline − h_plan</span>{' '}
            (<span className="text-emerald-400">+ drawdown</span> · <span className="text-amber-400">− adverse ponding</span>)
          </span>
          <span className="text-cyan-300/90">Tip: use Signed Δh Overlay to spot localized drawdown.</span>
        </div>
      </div>

      {/* Viewport Area */}
      {comparisonMode === 'side-by-side' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2 items-stretch">
          {/* Left: Current Situation (No Action) */}
          <div className="relative bg-onyx-950 rounded border border-onyx-800 overflow-hidden flex flex-col">
            <div className="h-8 px-2.5 bg-onyx-900/90 border-b border-onyx-800 flex items-center justify-between gap-2 text-[10px] font-mono">
              <span className="font-bold text-storm-200 uppercase tracking-wider truncate whitespace-nowrap">
                {baselineLabel === 'Baseline (No Intervention)' ? 'CURRENT SITUATION (NO ACTION)' : baselineLabel}
              </span>
              <span className="text-storm-300 shrink-0 whitespace-nowrap">NO MITIGATION</span>
            </div>
            <div className="relative w-full aspect-square max-h-[420px] mx-auto">
              <GeographicSimulationCanvas
                showViewportControls={false} interactiveViewport={false}
                dataset={dataset}
                waterDepth={baselineWaterDepth}
                viewMode="standard"
                activeLayers={{ ...activeLayers, workOrders: false, adversePonding: false, legend: false }}
                selectedCell={syncedReticleCell}
                selectedRoadId={selectedRoadId}
                selectedFacilityId={selectedFacilityId}
                onCellHover={handleHover}
                onCellClick={handleClick}
                onSelectRoad={onSelectRoad}
                onSelectFacility={onSelectFacility}
              />
            </div>
          </div>

          {/* Right: Selected Plan (Projected) */}
          <div className="relative bg-onyx-950 rounded border border-cyan-900/60 overflow-hidden flex flex-col">
            <div className="h-8 px-2.5 bg-onyx-900/90 border-b border-onyx-800 flex items-center justify-between gap-2 text-[10px] font-mono">
              <span className="font-bold text-cyan-300 uppercase tracking-wider truncate whitespace-nowrap">
                AFTER {planShortLabel} (PROJECTED)
              </span>
              <span className="text-amber-300 shrink-0 whitespace-nowrap">ADVERSE RISE HATCHED</span>
            </div>
            <div className="relative w-full aspect-square max-h-[420px] mx-auto">
              <GeographicSimulationCanvas
                showViewportControls={false} interactiveViewport={false}
                dataset={dataset}
                waterDepth={planWaterDepth}
                baselineWaterDepth={baselineWaterDepth}
                viewMode="standard"
                activeLayers={activeLayers}
                selectedCell={syncedReticleCell}
                selectedRoadId={selectedRoadId}
                selectedFacilityId={selectedFacilityId}
                stagedWorkOrders={stagedWorkOrders}
                customActions={customActions}
                activePlanId={activePlanId}
                onCellHover={handleHover}
                onCellClick={handleClick}
                onSelectRoad={onSelectRoad}
                onSelectFacility={onSelectFacility}
              />
            </div>
          </div>
        </div>
      )}

      {comparisonMode === 'curtain' && (
        <div className="flex flex-col gap-2 flex-1 min-h-[430px]">
          <div
            ref={splitContainerRef}
            onPointerMove={(e) => {
              if (draggingDividerRef.current) updateDividerFromPointer(e.clientX);
            }}
            onPointerUp={() => {
              draggingDividerRef.current = false;
            }}
            onPointerCancel={() => {
              draggingDividerRef.current = false;
            }}
            className="relative mx-auto aspect-square w-full max-w-[440px] min-h-[390px] bg-onyx-950 rounded border border-onyx-800 overflow-hidden"
          >
            {/* Base Layer: Selected Intervention Plan (Full width, visible on right side of curtain) */}
            <div className="absolute inset-0">
              <GeographicSimulationCanvas
                showViewportControls={false} interactiveViewport={false}
                dataset={dataset}
                waterDepth={planWaterDepth}
                baselineWaterDepth={baselineWaterDepth}
                viewMode="standard"
                activeLayers={activeLayers}
                selectedCell={syncedReticleCell}
                selectedRoadId={selectedRoadId}
                selectedFacilityId={selectedFacilityId}
                stagedWorkOrders={stagedWorkOrders}
                customActions={customActions}
                activePlanId={activePlanId}
                onCellHover={handleHover}
                onCellClick={handleClick}
                onSelectRoad={onSelectRoad}
                onSelectFacility={onSelectFacility}
              />
            </div>

            {/* Clipped Overlay: Baseline (Visible from 0% to curtainPercent%) */}
            <div
              className="absolute inset-0 pointer-events-none"
              style={{ clipPath: `inset(0 ${100 - curtainPercent}% 0 0)` }}
            >
              <GeographicSimulationCanvas
                showViewportControls={false} interactiveViewport={false}
                dataset={dataset}
                waterDepth={baselineWaterDepth}
                viewMode="standard"
                activeLayers={{ ...activeLayers, workOrders: false, adversePonding: false, legend: false }}
                selectedCell={syncedReticleCell}
                selectedRoadId={selectedRoadId}
                selectedFacilityId={selectedFacilityId}
              />
            </div>

            {/* Draggable Vertical Divider Line */}
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Drag to compare baseline and intervention"
              onPointerDown={(e) => {
                draggingDividerRef.current = true;
                e.currentTarget.setPointerCapture(e.pointerId);
                updateDividerFromPointer(e.clientX);
              }}
              onPointerMove={(e) => {
                if (draggingDividerRef.current) updateDividerFromPointer(e.clientX);
              }}
              onPointerUp={() => {
                draggingDividerRef.current = false;
              }}
              className="absolute top-0 bottom-0 w-3 -ml-1.5 cursor-col-resize z-20 flex justify-center"
              style={{ left: `${curtainPercent}%` }}
            >
              <div className="w-0.5 h-full bg-safety-orange" />
            </div>

            {/* Corner Labels */}
            <div className="absolute top-2 left-2 px-2 py-0.5 rounded bg-onyx-950/90 border border-onyx-700 text-[10px] font-mono text-storm-200 pointer-events-none z-10">
              LEFT: Baseline
            </div>
            <div className="absolute top-2 right-2 px-2 py-0.5 rounded bg-onyx-950/90 border border-cyan-700/70 text-[10px] font-mono text-cyan-200 pointer-events-none z-10">
              RIGHT: {planShortLabel}
            </div>
          </div>

          {/* Curtain Slider Control */}
          <div className="flex items-center gap-3 bg-onyx-950 border border-onyx-800 rounded-lg px-3 py-2 text-[10px] font-mono shadow-sm">
            <span className="text-storm-300 flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-storm-400"></span>
              Baseline ({curtainPercent}%)
            </span>
            <input
              type="range"
              aria-label="Baseline versus intervention curtain slider"
              min={0}
              max={100}
              value={curtainPercent}
              onChange={(e) => setCurtainPercent(Number(e.target.value))}
              className="flex-1 accent-safety-orange cursor-pointer h-1.5 bg-onyx-800 rounded-full appearance-none [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:w-4 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-safety-orange [&::-webkit-slider-thumb]:shadow-[0_0_6px_rgba(255,107,26,0.5)] [&::-webkit-slider-thumb]:cursor-pointer [&::-moz-range-thumb]:h-4 [&::-moz-range-thumb]:w-4 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:bg-safety-orange [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:shadow-[0_0_6px_rgba(255,107,26,0.5)]"
            />
            <span className="text-cyan-300 flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-cyan-300"></span>
              {planShortLabel} ({100 - curtainPercent}%)
            </span>
          </div>
        </div>
      )}

      {comparisonMode === 'delta' && (
        <div className="relative flex-1 min-h-[430px] bg-onyx-950 rounded border border-onyx-800 overflow-hidden">
          <GeographicSimulationCanvas
                showViewportControls={false} interactiveViewport={false}
            dataset={dataset}
            waterDepth={planWaterDepth}
            baselineWaterDepth={baselineWaterDepth}
            viewMode="delta"
            activeLayers={activeLayers}
            selectedCell={syncedReticleCell}
            selectedRoadId={selectedRoadId}
            selectedFacilityId={selectedFacilityId}
            stagedWorkOrders={stagedWorkOrders}
            customActions={customActions}
            activePlanId={activePlanId}
            onCellHover={handleHover}
            onCellClick={handleClick}
            onSelectRoad={onSelectRoad}
            onSelectFacility={onSelectFacility}
          />
        </div>
      )}

      {comparisonMode === 'swipe' && (
        <div className="flex flex-col gap-2 flex-1 min-h-[430px]">
          <div
            ref={splitContainerRef}
            onPointerMove={(e) => {
              if (draggingDividerRef.current) updateDividerFromPointer(e.clientX);
            }}
            onPointerUp={() => {
              draggingDividerRef.current = false;
            }}
            onPointerCancel={() => {
              draggingDividerRef.current = false;
            }}
            className="relative mx-auto aspect-square w-full max-w-[440px] min-h-[390px] bg-onyx-950 rounded border border-onyx-800 overflow-hidden"
          >
            {/* Base Layer: Selected Intervention Plan (Full width) */}
            <div className="absolute inset-0">
              <GeographicSimulationCanvas
            showViewportControls={false} interactiveViewport={false}
            dataset={dataset}
            waterDepth={planWaterDepth}
            baselineWaterDepth={baselineWaterDepth}
            viewMode="standard"
            activeLayers={activeLayers}
            selectedCell={syncedReticleCell}
            selectedRoadId={selectedRoadId}
            selectedFacilityId={selectedFacilityId}
            stagedWorkOrders={stagedWorkOrders}
            customActions={customActions}
            activePlanId={activePlanId}
            onCellHover={handleHover}
            onCellClick={handleClick}
            onSelectRoad={onSelectRoad}
            onSelectFacility={onSelectFacility}
              />
            </div>

            {/* Clipped Overlay: Baseline (Visible from 0% to curtainPercent%) */}
            <div
              className="absolute inset-0 pointer-events-none"
              style={{ clipPath: `inset(0 ${100 - curtainPercent}% 0 0)` }}
            >
              <GeographicSimulationCanvas
            showViewportControls={false} interactiveViewport={false}
            dataset={dataset}
            waterDepth={baselineWaterDepth}
            viewMode="standard"
            activeLayers={{ ...activeLayers, workOrders: false, adversePonding: false, legend: false }}
            selectedCell={syncedReticleCell}
            selectedRoadId={selectedRoadId}
            selectedFacilityId={selectedFacilityId}
              />
            </div>

            {/* Draggable Divider Handle */}
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Drag to swipe between baseline and intervention"
              onPointerDown={(e) => {
                draggingDividerRef.current = true;
                e.currentTarget.setPointerCapture(e.pointerId);
                updateDividerFromPointer(e.clientX);
              }}
              onPointerMove={(e) => {
                if (draggingDividerRef.current) updateDividerFromPointer(e.clientX);
              }}
              onPointerUp={() => {
                draggingDividerRef.current = false;
              }}
              className="absolute top-0 bottom-0 w-3 -ml-1.5 cursor-col-resize z-20 flex justify-center"
              style={{ left: `${curtainPercent}%` }}
            >
              <div className="w-1 h-full bg-white shadow-lg" />
            </div>

            {/* Corner Labels */}
            <div className="absolute top-2 left-2 px-2 py-0.5 rounded bg-onyx-950/90 border border-onyx-700 text-[10px] font-mono text-storm-200 pointer-events-none z-10">
              LEFT: Baseline
            </div>
            <div className="absolute top-2 right-2 px-2 py-0.5 rounded bg-onyx-950/90 border border-cyan-700/70 text-[10px] font-mono text-cyan-200 pointer-events-none z-10">
              RIGHT: {planShortLabel}
            </div>
          </div>

          {/* Curtain Slider Control */}
          <div className="flex items-center gap-3 bg-onyx-950 border border-onyx-800 rounded px-3 py-1.5 text-[10px] font-mono">
            <span className="text-storm-300">Baseline ({curtainPercent}%)</span>
            <input
              type="range"
              aria-label="Baseline versus intervention swipe slider"
              min={0}
              max={100}
              value={curtainPercent}
              onChange={(e) => setCurtainPercent(Number(e.target.value))}
              className="flex-1 accent-purple-500 cursor-pointer"
            />
            <span className="text-purple-300">{planShortLabel} ({100 - curtainPercent}%)</span>
          </div>
        </div>
      )}

      {/* Shared Synchronized Cell Inspector Bar */}
      <div className="bg-onyx-950 border border-onyx-800 rounded px-3 py-2 text-[11px] font-mono">
        {cellReading ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="text-safety-orange font-bold">
                CELL [{cellReading.row}, {cellReading.col}]
              </span>
              <span className="text-storm-300">
                Elev {cellReading.elevationM.toFixed(2)}m
              </span>
              <span className="text-storm-200">
                Baseline: <strong>{(cellReading.baselineDepthM * 100).toFixed(1)} cm</strong>
              </span>
              <span className="text-cyan-300">
                {planShortLabel}: <strong>{(cellReading.planDepthM * 100).toFixed(1)} cm</strong>
              </span>
              {cellReading.facilityName && (
                <span className="text-white font-semibold">{cellReading.facilityName}</span>
              )}
              {cellReading.roadName && (
                <span className="text-storm-300">{cellReading.roadName}</span>
              )}
              {cellReading.inletId && (
                <span className="text-safety-orange">{cellReading.inletId}</span>
              )}
            </div>

            {/* Explicit Signed Difference Badge */}
            <div>
              {cellReading.classification === 'BENEFICIAL_DRAWDOWN' ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-950/70 border border-emerald-700/60 text-emerald-300 font-bold">
                  <CheckCircle2 className="w-3 h-3" />
                  Δh = +{(cellReading.signedDeltaM * 100).toFixed(1)} cm (Local Drawdown)
                </span>
              ) : cellReading.classification === 'ADVERSE_PONDING' ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-950/80 border border-amber-600/80 text-amber-300 font-bold">
                  <AlertTriangle className="w-3 h-3" />
                  Δh = {(cellReading.signedDeltaM * 100).toFixed(1)} cm ({(Math.abs(cellReading.signedDeltaM) * 100).toFixed(1)} cm MORE water under plan)
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded bg-onyx-900 border border-onyx-700 text-storm-300">
                  Δh = {(cellReading.signedDeltaM * 100).toFixed(1)} cm (No material change)
                </span>
              )}
            </div>
          </div>
        ) : (
          <div className="text-storm-300">
            Hover or click any cell on either map to inspect synchronized Baseline depth, Intervention depth, and signed Δh = h_baseline − h_plan.
          </div>
        )}
      </div>
    </div>
  );
};
