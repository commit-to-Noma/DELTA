import React, { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import type {
  BostonCatchmentDataset,
  CriticalFacility,
  ModelledDrainageInlet,
  RoadSegment,
} from '../../data/catchmentLoader';
import {
  gridToProjected,
  gridToLatLon,
} from '../../data/catchmentLoader';
import type { OperationalWorkOrder } from '../../simulation/workOrderEngine';
import { computeMapLayout, identityViewport, zoomAtPoint, clampViewportPan, screenToGrid, gridToScreen, viewCellSize, waterColorForDepth, flowArrowForGradient, placeMapLabels, type ViewportTransform } from '../../simulation/mapViewport';

const FACILITY_MAP_LABELS: Record<string, string> = {
  'FAC-01-BWH': "Brigham & Women's",
  'FAC-02-BCH': "Boston Children's",
  'FAC-03-BIDMC-W': 'BIDMC West',
  'FAC-04-BIDMC-E': 'BIDMC East',
  'FAC-05-DFCI': 'Dana-Farber'
};

const COMPACT_FACILITY_MAP_LABELS: Record<string, string> = {
  'FAC-01-BWH': 'BWH',
  'FAC-02-BCH': 'BCH',
  'FAC-03-BIDMC-W': 'BIDMC-W',
  'FAC-04-BIDMC-E': 'BIDMC-E',
  'FAC-05-DFCI': 'DFCI'
};

export interface HospitalExposureInfo {
  facility: CriticalFacility;
  campusGroundElevationM: number;
  buildingStandingWaterDepthM: number;
  isBuildingDry: boolean;
  perimeterMaxDepthM: number;
  accessRoutes: {
    roadName: string;
    maxDepthM: number;
    status: 'PASSABLE' | 'CAUTION' | 'IMPASSABLE';
  }[];
  overallStatus: 'FULLY_ACCESSIBLE' | 'CAUTION_ACCESS_RESTRICTED' | 'ACCESS_COMPROMISED_ISOLATED';
  summaryText: string;
}

export interface RoadCorridorInfo {
  road: RoadSegment;
  maxDepthM: number;
  averageDepthM: number;
  impassableCellsCount: number;
  cautionCellsCount: number;
  passableCellsCount: number;
  totalCellsCount: number;
  connectedHospitals: string[];
  passability: 'PASSABLE' | 'CAUTION' | 'IMPASSABLE';
}

export interface CellHoverInfo {
  row: number;
  col: number;
  cellIndex: number;
  projectedX: number;
  projectedY: number;
  lat: number;
  lon: number;
  elevationM: number;
  waterDepthM: number;
  waterSurfaceM: number;
  facility?: CriticalFacility;
  roadName?: string;
  drainageInlet?: ModelledDrainageInlet;
  stagedWorkOrder?: OperationalWorkOrder;
  isAdversePondingCell?: boolean;
  adverseDepthDeltaM?: number;
  passabilityStatus: 'DRY_PASSABLE' | 'CAUTION_MINOR_PONDING' | 'CRITICAL_IMPASSABLE';
  depthBand?: number; // 0, 1, 2, 3, 4
  deltaWaterDepthM?: number; // water avoided vs baseline
  hospitalExposure?: HospitalExposureInfo;
  roadCorridor?: RoadCorridorInfo;
}

export interface MapHoverFeature {
  title: string;
  detail: string;
  accentClass: string;
}

export interface CanvasLayerVisibility {
  satellite: boolean;
  terrain: boolean;
  contours: boolean;
  water: boolean;
  vectors: boolean;
  roads: boolean;
  facilities: boolean;
  drainage: boolean;
  legend?: boolean;
  workOrders?: boolean;
  adversePonding?: boolean;
}

interface GeographicSimulationCanvasProps {
  className?: string;
  dataset: BostonCatchmentDataset;
  waterDepth: Float64Array; // length 4096
  baselineWaterDepth?: Float64Array | null; // optional for delta comparison mode
  highlightDrawdown?: boolean; // when true in standard mode, highlight cells where baselineWaterDepth - waterDepth >= 0.05m
  viewMode?: 'standard' | 'delta'; // 'standard' = actual flood depth, 'delta' = avoided floodwater vs baseline
  activeLayers: CanvasLayerVisibility;
  selectedCell?: { row: number; col: number } | null;
  selectedRoadId?: string | null;
  selectedFacilityId?: string | null;
  stagedWorkOrders?: OperationalWorkOrder[];
  customActions?: { id: string; row: number; col: number; type: string; strength?: number }[];
  activePlanId?: 'plan-alpha' | 'plan-beta' | 'plan-gamma' | 'plan-custom' | null;
  // For pulse animations when placing custom actions
  pulseAnimations?: { id: string; timestamp: number }[];
  selectedWorkOrderId?: string | null;
  onCellHover?: (info: CellHoverInfo | null) => void;
  onHoverFeature?: (feature: MapHoverFeature | null) => void;
  onCellClick?: (info: CellHoverInfo) => void;
  clickAnywhere?: boolean;
  onSelectRoad?: (road: RoadSegment | null) => void;
  onSelectFacility?: (facility: CriticalFacility | null) => void;
  onSelectWorkOrder?: (wo: OperationalWorkOrder | null) => void;
  waterDepthRef?: React.RefObject<Float64Array | null>;
  showViewportControls?: boolean;
  interactiveViewport?: boolean;
  blockedInletIds?: string[];
  hospitalScreeningOverrides?: Record<string, { status: string; maxAccessDepthM: number; blockedArteries?: string[] }> | null;
}

export const GeographicSimulationCanvas: React.FC<GeographicSimulationCanvasProps> = ({
  className = '',
  dataset,
  waterDepth,
  baselineWaterDepth = null,
  highlightDrawdown = false,
  viewMode = 'standard',
  activeLayers,
  selectedCell,
  selectedRoadId,
  selectedFacilityId,
  stagedWorkOrders = [],
  customActions = [],
  activePlanId = null,
  pulseAnimations = [],
  selectedWorkOrderId = null,
  onCellHover,
  onHoverFeature,
  onCellClick,
  clickAnywhere = false,
  onSelectRoad,
  onSelectFacility,
  onSelectWorkOrder,
  waterDepthRef,
  showViewportControls = true,
  interactiveViewport = true,
  blockedInletIds = [],
  hospitalScreeningOverrides = null,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const hoverRef = useRef<{ row: number; col: number } | null>(null);
  const viewportRef = useRef<ViewportTransform>(identityViewport());
  const layoutRef = useRef<ReturnType<typeof computeMapLayout> | null>(null);
  const drawRef = useRef<(() => void) | null>(null);
  const flowPhaseRef = useRef(0);
  const waterOffscreenRef = useRef<HTMLCanvasElement | null>(null);
  const depthRef = useRef<Float64Array>(waterDepth);
  const lastPolledDepthRef = useRef<Float64Array | null>(null);
  const dragRef = useRef<{ x: number; y: number; panX: number; panY: number; moved: boolean } | null>(null);
  const suppressClickRef = useRef(false);
  const zoomLabelRef = useRef<HTMLSpanElement | null>(null);
  depthRef.current = waterDepthRef?.current ?? waterDepth;
  const [satelliteImage, setSatelliteImage] = useState<HTMLImageElement | null>(null);

  useEffect(() => {
    let isMounted = true;
    const img = new Image();
    img.src = './usgs_satellite_still.png';
    img.onload = () => {
      if (isMounted) {
        setSatelliteImage(img);
      }
    };
    img.onerror = (e) => {
      console.warn('[DELTA] Satellite imagery still failed to load:', e);
    };
    return () => {
      isMounted = false;
    };
  }, []);

  const { nx, ny } = dataset.metadata.grid;
  const { minElevationM, maxElevationM } = dataset.metadata.elevationStatistics;
  const { xmin, xmax, ymin, ymax } = dataset.metadata.spatialReference.projectedBounds;

  // Pre-index facilities by cell [r, c]
  const facilityCellMap = useMemo(() => {
    const map = new Map<string, CriticalFacility>();
    for (const f of dataset.criticalFacilities) {
      map.set(`${f.gridCell[0]},${f.gridCell[1]}`, f);
    }
    return map;
  }, [dataset.criticalFacilities]);

  // Pre-index drainage inlets by cell [r, c]
  const drainageCellMap = useMemo(() => {
    const map = new Map<string, ModelledDrainageInlet>();
    for (const d of dataset.modelledDrainageInlets) {
      map.set(`${d.gridCell[0]},${d.gridCell[1]}`, d);
    }
    return map;
  }, [dataset.modelledDrainageInlets]);

  // Pre-index road segments by cell [r, c] and map road names
  const roadCellMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of dataset.criticalRoads) {
      for (const [row, col] of r.gridCells) {
        if (!map.has(`${row},${col}`)) {
          map.set(`${row},${col}`, r.name);
        }
      }
    }
    return map;
  }, [dataset.criticalRoads]);

  // Pre-index staged operational work orders by cell [r, c]
  const workOrderCellMap = useMemo(() => {
    const map = new Map<string, OperationalWorkOrder>();
    for (const wo of stagedWorkOrders) {
      const [r, c] = wo.targetLocation.gridCell;
      map.set(`${r},${c}`, wo);
    }
    return map;
  }, [stagedWorkOrders]);

  // Evaluate rich hospital exposure details
  const getHospitalExposure = useCallback(
    (facility: CriticalFacility): HospitalExposureInfo => {
      const [r, c] = facility.gridCell;
      const campusGroundElevationM = dataset.elevationMatrix[r]?.[c] ?? 0;
      const buildingStandingWaterDepthM = depthRef.current[r * nx + c] || 0;
      const isBuildingDry = buildingStandingWaterDepthM < 0.05;

      // 8-neighborhood perimeter depth
      let perimeterMaxDepthM = 0;
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          if (dr === 0 && dc === 0) continue;
          const nr = r + dr;
          const nc = c + dc;
          if (nr >= 0 && nr < ny && nc >= 0 && nc < nx) {
            const pd = depthRef.current[nr * nx + nc] || 0;
            if (pd > perimeterMaxDepthM) perimeterMaxDepthM = pd;
          }
        }
      }

      // Check each named access artery
      const accessRoutes = facility.accessArteries.map((arteryName) => {
        let maxDepthM = 0;
        for (const road of dataset.criticalRoads) {
          if (
            road.name.toLowerCase().includes(arteryName.toLowerCase()) ||
            arteryName.toLowerCase().includes(road.name.toLowerCase())
          ) {
            for (const [rr, cc] of road.gridCells) {
              const rd = depthRef.current[rr * nx + cc] || 0;
              if (rd > maxDepthM) maxDepthM = rd;
            }
          }
        }
        let status: 'PASSABLE' | 'CAUTION' | 'IMPASSABLE' = 'PASSABLE';
        if (maxDepthM >= 0.30) {
          status = 'IMPASSABLE';
        } else if (maxDepthM >= 0.15) {
          status = 'CAUTION';
        }
        return {
          roadName: arteryName,
          maxDepthM: Math.round(maxDepthM * 1000) / 1000,
          status,
        };
      });

      const override = hospitalScreeningOverrides?.[facility.name];
      const hasImpassable =
        accessRoutes.some((a) => a.status === 'IMPASSABLE') ||
        (override ? override.maxAccessDepthM >= 0.30 || override.status === 'ISOLATED_INUNDATION' : false);
      const hasCaution =
        accessRoutes.some((a) => a.status === 'CAUTION') ||
        (override ? override.maxAccessDepthM >= 0.15 || override.status === 'CAUTION_ACCESS_RESTRICTED' : false);

      let overallStatus: HospitalExposureInfo['overallStatus'] = 'FULLY_ACCESSIBLE';
      if (hasImpassable) {
        overallStatus = 'ACCESS_COMPROMISED_ISOLATED';
      } else if (hasCaution || perimeterMaxDepthM >= 0.15) {
        overallStatus = 'CAUTION_ACCESS_RESTRICTED';
      }

      let summaryText = 'Campus ground structurally dry (elev ' + campusGroundElevationM.toFixed(1) + 'm). All screened ingress corridors below 15cm depth threshold (operational vehicular access unverified).';
      if (buildingStandingWaterDepthM >= 0.30) {
        summaryText = `Substantial direct flooding at facility coordinate (${(buildingStandingWaterDepthM * 100).toFixed(1)} cm). High screening risk.`;
      } else if (hasImpassable) {
        const blockedList = accessRoutes.filter((a) => a.status === 'IMPASSABLE').map((a) => a.roadName);
        const blocked = (blockedList.length > 0 ? blockedList : (override?.blockedArteries || facility.accessArteries)).join(', ');
        summaryText = `Campus ground structurally dry (${(buildingStandingWaterDepthM * 100).toFixed(1)} cm water, elev ${campusGroundElevationM.toFixed(1)}m). Screened access corridor exceeds 30cm depth threshold: ${blocked}. Rerouting indicated (real-world transit unverified).`;
      } else if (hasCaution) {
        summaryText = `Campus ground structurally dry; minor ponding on screened ingress corridors (15-30 cm). Operational screening caution.`;
      }

      return {
        facility,
        campusGroundElevationM: Math.round(campusGroundElevationM * 100) / 100,
        buildingStandingWaterDepthM: Math.round(buildingStandingWaterDepthM * 1000) / 1000,
        isBuildingDry,
        perimeterMaxDepthM: Math.round(perimeterMaxDepthM * 1000) / 1000,
        accessRoutes,
        overallStatus,
        summaryText,
      };
    },
    [dataset.criticalRoads, dataset.elevationMatrix, hospitalScreeningOverrides, nx, ny]
  );

  // Evaluate rich road corridor info
  const getRoadCorridorInfo = useCallback(
    (road: RoadSegment): RoadCorridorInfo => {
      let maxDepth = 0;
      let sumDepth = 0;
      let passable = 0;
      let caution = 0;
      let impassable = 0;

      for (const [r, c] of road.gridCells) {
        const d = depthRef.current[r * nx + c] || 0;
        if (d > maxDepth) maxDepth = d;
        sumDepth += d;

        if (d >= 0.30) impassable++;
        else if (d >= 0.15) caution++;
        else passable++;
      }

      const total = road.gridCells.length;
      const averageDepthM = total > 0 ? sumDepth / total : 0;

      let passability: RoadCorridorInfo['passability'] = 'PASSABLE';
      if (maxDepth >= 0.30) passability = 'IMPASSABLE';
      else if (maxDepth >= 0.15) passability = 'CAUTION';

      // Find hospitals linked to this road
      const connectedHospitals: string[] = [];
      for (const fac of dataset.criticalFacilities) {
        if (
          fac.accessArteries.some(
            (artery) =>
              road.name.toLowerCase().includes(artery.toLowerCase()) ||
              artery.toLowerCase().includes(road.name.toLowerCase())
          )
        ) {
          connectedHospitals.push(fac.name);
        }
      }

      return {
        road,
        maxDepthM: Math.round(maxDepth * 1000) / 1000,
        averageDepthM: Math.round(averageDepthM * 1000) / 1000,
        impassableCellsCount: impassable,
        cautionCellsCount: caution,
        passableCellsCount: passable,
        totalCellsCount: total,
        connectedHospitals,
        passability,
      };
    },
    [dataset.criticalFacilities, nx]
  );

  // Helper to extract full cell information
  const getCellInfo = useCallback(
    (row: number, col: number): CellHoverInfo => {
      const cellIndex = row * nx + col;
      const elevationM = dataset.elevationMatrix[row][col];
      const depth = depthRef.current[cellIndex] || 0;
      const { x: projectedX, y: projectedY } = gridToProjected(row, col);
      const { lat, lon } = gridToLatLon(row, col);
      const facility = facilityCellMap.get(`${row},${col}`);
      const drainageInlet = drainageCellMap.get(`${row},${col}`);
      const roadName = roadCellMap.get(`${row},${col}`);

      // Discrete depth band: 0 (<5cm), 1 (5-15cm), 2 (15-30cm), 3 (30-60cm), 4 (>=60cm)
      let depthBand = 0;
      if (depth >= 0.60) depthBand = 4;
      else if (depth >= 0.30) depthBand = 3;
      else if (depth >= 0.15) depthBand = 2;
      else if (depth >= 0.05) depthBand = 1;

      // Passability status
      let passabilityStatus: CellHoverInfo['passabilityStatus'] = 'DRY_PASSABLE';
      if (depth >= 0.30) {
        passabilityStatus = 'CRITICAL_IMPASSABLE';
      } else if (depth >= 0.10) {
        passabilityStatus = 'CAUTION_MINOR_PONDING';
      }

      // Delta comparison calculation
      let deltaWaterDepthM: number | undefined;
      let isAdversePondingCell = false;
      let adverseDepthDeltaM: number | undefined;
      if (baselineWaterDepth) {
        const baseD = baselineWaterDepth[cellIndex] || 0;
        deltaWaterDepthM = Math.round((baseD - depth) * 1000) / 1000;
        if (deltaWaterDepthM < -0.01) {
          isAdversePondingCell = true;
          adverseDepthDeltaM = Math.abs(deltaWaterDepthM);
        }
      }

      // Check for staged operational work order at this cell
      const stagedWorkOrder = workOrderCellMap.get(`${row},${col}`);

      // Rich hospital exposure
      const hospitalExposure = facility ? getHospitalExposure(facility) : undefined;

      // Rich road corridor info
      let roadCorridor: RoadCorridorInfo | undefined;
      if (roadName) {
        const matchingRoad = dataset.criticalRoads.find((r) => r.name === roadName);
        if (matchingRoad) {
          roadCorridor = getRoadCorridorInfo(matchingRoad);
        }
      }

      return {
        row,
        col,
        cellIndex,
        projectedX: Math.round(projectedX * 10) / 10,
        projectedY: Math.round(projectedY * 10) / 10,
        lat: Math.round(lat * 1000000) / 1000000,
        lon: Math.round(lon * 1000000) / 1000000,
        elevationM,
        waterDepthM: Math.round(depth * 1000) / 1000,
        waterSurfaceM: Math.round((elevationM + depth) * 1000) / 1000,
        facility,
        roadName,
        drainageInlet,
        stagedWorkOrder,
        isAdversePondingCell,
        adverseDepthDeltaM,
        passabilityStatus,
        depthBand,
        deltaWaterDepthM,
        hospitalExposure,
        roadCorridor,
      };
    },
    [
      baselineWaterDepth,
      dataset.criticalRoads,
      dataset.elevationMatrix,
      drainageCellMap,
      facilityCellMap,
      getHospitalExposure,
      getRoadCorridorInfo,
      nx,
      roadCellMap,
      waterDepth,
      workOrderCellMap,
    ]
  );

  // Hypsometric elevation coloring function
  const getElevationColor = useCallback(
    (z: number): string => {
      const norm = Math.max(0, Math.min(1, (z - minElevationM) / (maxElevationM - minElevationM)));
      const r = Math.round(10 + norm * 80);
      const g = Math.round(15 + norm * 95);
      const b = Math.round(20 + norm * 115);
      return `rgb(${r}, ${g}, ${b})`;
    },
    [maxElevationM, minElevationM]
  );

  // Main Render Routine (imperative via drawRef so refs/RaF can redraw without React renders)
  const drawScene = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    depthRef.current = waterDepthRef?.current ?? waterDepth;
    const waterDepthNow = depthRef.current;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    // Handle high-DPI crisp rendering
    const dpr = window.devicePixelRatio || 1;
    const container = containerRef.current;
    const width = container?.clientWidth || 800;
    const height = container?.clientHeight || 600;

    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.scale(dpr, dpr);

    const baseLayout = computeMapLayout(width, height, nx);
    layoutRef.current = baseLayout;
    const view = viewportRef.current;
    const originX = baseLayout.originX + view.panX;
    const originY = baseLayout.originY + view.panY;
    const displaySize = baseLayout.displaySize * view.zoom;
    const cellSize = displaySize / nx;

    const isBostonCatchment = nx === 64 && ny === 64 && dataset.modelledDrainageInlets.some((inlet) => inlet.inletId === 'CULVERT-01-BROOKLINE');

    // 1. Background Fill
    ctx.fillStyle = '#080c10'; // Onyx-950
    ctx.fillRect(0, 0, width, height);

    // 1b. Render Satellite Imagery Still (Boston Longwood only)
    if (activeLayers.satellite && satelliteImage && isBostonCatchment) {
      ctx.drawImage(satelliteImage, originX, originY, displaySize, displaySize);
    }

    // 2. Render 64x64 Terrain Elevation Raster
    if (activeLayers.terrain) {
      for (let r = 0; r < ny; r++) {
        for (let c = 0; c < nx; c++) {
          const z = dataset.elevationMatrix[r][c];
          ctx.fillStyle = activeLayers.satellite && isBostonCatchment
            ? 'rgba(0, 0, 0, 0.25)'
            : getElevationColor(z);
          ctx.fillRect(originX + c * cellSize, originY + r * cellSize, cellSize + 0.4, cellSize + 0.4);
        }
      }
    } else if (!activeLayers.satellite || !isBostonCatchment) {
      ctx.fillStyle = '#111822';
      ctx.fillRect(originX, originY, displaySize, displaySize);
    }

    // 3. Render Topographic Contour Lines (Every 5 meters)
    if (activeLayers.contours) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.lineWidth = 1;
      const contourInterval = 5.0; // 5 meters

      for (let r = 0; r < ny - 1; r++) {
        for (let c = 0; c < nx - 1; c++) {
          const z00 = dataset.elevationMatrix[r][c];
          const z10 = dataset.elevationMatrix[r][c + 1];
          const z01 = dataset.elevationMatrix[r + 1][c];

          const level0 = Math.floor(z00 / contourInterval) * contourInterval;
          const level1 = Math.floor(z10 / contourInterval) * contourInterval;
          const level2 = Math.floor(z01 / contourInterval) * contourInterval;

          if (level0 !== level1 || level0 !== level2) {
            ctx.beginPath();
            ctx.moveTo(originX + c * cellSize, originY + r * cellSize);
            ctx.lineTo(originX + (c + 1) * cellSize, originY + (r + 1) * cellSize);
            ctx.stroke();
          }
        }
      }
    }

    // 4. Render Overland Flood Water (Discrete Tactical Bands or Intervention Delta Mode)
    if (activeLayers.water) {
      ctx.save();

      if (viewMode === 'delta' && baselineWaterDepth) {
        // --- DELTA COMPARISON MODE (Avoided flood volume & drawdown) ---
        for (let r = 0; r < ny; r++) {
          for (let c = 0; c < nx; c++) {
            const idx = r * nx + c;
            const hBase = baselineWaterDepth[idx] || 0;
            const hPlan = waterDepthNow[idx] || 0;
            const delta = hBase - hPlan; // positive means plan avoided/reduced flood depth

            if (Math.abs(delta) >= 0.02) {
              const x = originX + c * cellSize;
              const y = originY + r * cellSize;

              if (delta > 0) {
                // Beneficial floodwater reduction / avoided surface water (Plan win!)
                // Bold emerald/cyan gradient so drawdown pops unmistakably at a glance
                const intensity = Math.min(1.0, (delta - 0.02) / 0.25);
                const alpha = delta >= 0.05 ? 0.55 + intensity * 0.37 : 0.35 + intensity * 0.25;
                ctx.fillStyle = delta >= 0.15
                  ? `rgba(6, 214, 160, ${alpha})`
                  : `rgba(16, 220, 160, ${alpha})`;
                ctx.fillRect(x, y, cellSize, cellSize);

                if (delta >= 0.10) {
                  ctx.strokeStyle = 'rgba(52, 211, 153, 0.9)';
                  ctx.lineWidth = 1.25;
                  ctx.strokeRect(x + 0.5, y + 0.5, cellSize - 1, cellSize - 1);
                }
              } else {
                // Local water deflection / accumulation (e.g. Behind sandbag barrier)
                const intensity = Math.min(1.0, (Math.abs(delta) - 0.02) / 0.30);
                const alpha = 0.40 + intensity * 0.40;
                ctx.fillStyle = `rgba(245, 158, 11, ${alpha})`;
                ctx.fillRect(x, y, cellSize, cellSize);

                // Highlight severe adverse deflection (>= 5cm localized water rise)
                if (delta <= -0.05) {
                  ctx.strokeStyle = 'rgba(239, 68, 68, 0.85)';
                  ctx.lineWidth = 1;
                  ctx.strokeRect(x + 0.5, y + 0.5, cellSize - 1, cellSize - 1);
                }
              }
            }
          }
        }
      } else {
        // --- STANDARD MODE: bilinearly smoothed translucent water (offscreen grid + smoothed upscale) ---
        if (!waterOffscreenRef.current) waterOffscreenRef.current = document.createElement('canvas');
        const off = waterOffscreenRef.current; off.width = nx; off.height = ny;
        const offCtx = off.getContext('2d');
        if (offCtx) {
          const img = offCtx.createImageData(nx, ny);
          for (let i = 0; i < nx * ny; i++) { const [r, g, b, a] = waterColorForDepth(waterDepthNow[i] || 0); img.data[i * 4] = r; img.data[i * 4 + 1] = g; img.data[i * 4 + 2] = b; img.data[i * 4 + 3] = a; }
          offCtx.putImageData(img, 0, 0);
          ctx.save(); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(off, originX, originY, displaySize, displaySize); ctx.restore();
          // Wet-edge contour where wet cells meet dry cells
          ctx.save(); ctx.strokeStyle = 'rgba(186, 230, 253, 0.38)'; ctx.lineWidth = 1; ctx.beginPath();
          for (let r = 0; r < ny; r++) for (let c = 0; c < nx; c++) { if ((waterDepthNow[r * nx + c] || 0) < 0.02) continue; const x = originX + c * cellSize, y = originY + r * cellSize;
            if (r === 0 || waterDepthNow[(r - 1) * nx + c] < 0.02) { ctx.moveTo(x, y); ctx.lineTo(x + cellSize, y); }
            if (c === 0 || waterDepthNow[r * nx + c - 1] < 0.02) { ctx.moveTo(x, y); ctx.lineTo(x, y + cellSize); } }
          ctx.stroke(); ctx.restore();
        }
        // Highlight cells where placements removed >= 5 cm of floodwater
        if (highlightDrawdown && baselineWaterDepth) {
          ctx.save();
          for (let r = 0; r < ny; r++) {
            for (let c = 0; c < nx; c++) {
              const idx = r * nx + c;
              const delta = (baselineWaterDepth[idx] || 0) - (waterDepthNow[idx] || 0);
              if (delta >= 0.05) {
                const x = originX + c * cellSize;
                const y = originY + r * cellSize;
                const intensity = Math.min(1.0, (delta - 0.05) / 0.25);
                ctx.fillStyle = `rgba(16, 220, 160, ${0.48 + intensity * 0.37})`;
                ctx.fillRect(x, y, cellSize, cellSize);
                ctx.strokeStyle = 'rgba(52, 211, 153, 0.9)';
                ctx.lineWidth = 1;
                ctx.strokeRect(x + 0.5, y + 0.5, cellSize - 1, cellSize - 1);
              }
            }
          }
          ctx.restore();
        }
      }
      ctx.restore();
    }

    // 5. Velocity-scaled directional flow arrows (surface-gradient, animated downstream march)
    if (activeLayers.vectors && activeLayers.water && viewMode === 'standard') {
      const phase = flowPhaseRef.current * cellSize * 0.6;
      for (let r = 2; r < ny - 2; r += 3) for (let c = 2; c < nx - 2; c += 3) {
        const h = waterDepthNow[r * nx + c]; if (h < 0.05) continue;
        const gradX = ((dataset.elevationMatrix[r][c - 1] + waterDepthNow[r * nx + c - 1]) - (dataset.elevationMatrix[r][c + 1] + waterDepthNow[r * nx + c + 1])) / 50;
        const gradY = ((dataset.elevationMatrix[r - 1][c] + waterDepthNow[(r - 1) * nx + c]) - (dataset.elevationMatrix[r + 1][c] + waterDepthNow[(r + 1) * nx + c])) / 50;
        const arrow = flowArrowForGradient(gradX, gradY, cellSize); if (!arrow) continue;
        const sx = originX + (c + 0.5) * cellSize + arrow.dirX * phase, sy = originY + (r + 0.5) * cellSize + arrow.dirY * phase;
        const ex = sx + arrow.dirX * arrow.length, ey = sy + arrow.dirY * arrow.length; const ang = Math.atan2(arrow.dirY, arrow.dirX);
        ctx.lineWidth = arrow.lineWidth + 1.6; ctx.strokeStyle = 'rgba(8,47,73,0.55)'; ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ex, ey); ctx.stroke();
        ctx.lineWidth = arrow.lineWidth; ctx.strokeStyle = 'rgba(224,242,254,0.92)'; ctx.fillStyle = 'rgba(224,242,254,0.95)';
        ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ex, ey); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(ex - arrow.headLen * Math.cos(ang - Math.PI / 6), ey - arrow.headLen * Math.sin(ang - Math.PI / 6)); ctx.lineTo(ex - arrow.headLen * Math.cos(ang + Math.PI / 6), ey - arrow.headLen * Math.sin(ang + Math.PI / 6)); ctx.closePath(); ctx.fill();
      }
    }

    // 6. Render Road Network Corridors (Segment-by-Segment Passability)
    if (activeLayers.roads) {
      for (const road of dataset.criticalRoads) {
        if (road.gridCells.length < 2) continue;

        const isRoadSelected = selectedRoadId === road.roadId;

        // Draw selected road glowing halo
        if (isRoadSelected) {
          ctx.beginPath();
          for (let i = 0; i < road.gridCells.length; i++) {
            const [r, c] = road.gridCells[i];
            const px = originX + (c + 0.5) * cellSize;
            const py = originY + (r + 0.5) * cellSize;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.strokeStyle = 'rgba(249, 115, 22, 0.75)'; // Orange halo
          ctx.lineWidth = 6.0;
          ctx.stroke();
        }

        // Draw individual segments colored by local cell water depth
        for (let i = 0; i < road.gridCells.length - 1; i++) {
          const [r1, c1] = road.gridCells[i];
          const [r2, c2] = road.gridCells[i + 1];

          const d1 = waterDepthNow[r1 * nx + c1] || 0;
          const d2 = waterDepthNow[r2 * nx + c2] || 0;
          const segDepth = Math.max(d1, d2);

          const p1x = originX + (c1 + 0.5) * cellSize;
          const p1y = originY + (r1 + 0.5) * cellSize;
          const p2x = originX + (c2 + 0.5) * cellSize;
          const p2y = originY + (r2 + 0.5) * cellSize;

          ctx.beginPath();
          ctx.moveTo(p1x, p1y);
          ctx.lineTo(p2x, p2y);

          if (segDepth >= 0.30) {
            // Impassable submerged corridor
            ctx.strokeStyle = 'rgba(239, 68, 68, 0.95)'; // Red-500
            ctx.lineWidth = 2.8;
          } else if (segDepth >= 0.15) {
            // Moderate ponding screening tier (15-30cm)
            ctx.strokeStyle = 'rgba(245, 158, 11, 0.90)'; // Amber-500
            ctx.lineWidth = 2.2;
          } else {
            // Fully passable corridor
            ctx.strokeStyle =
              road.highwayType === 'primary'
                ? 'rgba(248, 250, 252, 0.70)'
                : 'rgba(148, 163, 184, 0.45)';
            ctx.lineWidth = road.highwayType === 'primary' ? 1.8 : 1.2;
          }

          ctx.stroke();
        }
      }
    }

    // 7. Render Modelled Drainage Inlets (ANSI/NAPSG Storm Grates & Blocked Drain Hazard Markers)
    if (activeLayers.drainage) {
      for (const inlet of dataset.modelledDrainageInlets) {
        const [r, c] = inlet.gridCell;
        const px = originX + (c + 0.5) * cellSize;
        const py = originY + (r + 0.5) * cellSize;
        const isBlocked = blockedInletIds.includes(inlet.inletId);

        ctx.save();
        if (isBlocked) {
          // Blocked drain: high-contrast Red hazard circle + crisp white X (ANSI/INCITS 415-2006 Hazard)
          ctx.fillStyle = 'rgba(220, 38, 38, 0.35)';
          ctx.beginPath();
          ctx.arc(px, py, Math.max(10, cellSize * 1.4), 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = '#dc2626';
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(px, py, 6.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.moveTo(px - 3, py - 3);
          ctx.lineTo(px + 3, py + 3);
          ctx.moveTo(px + 3, py - 3);
          ctx.lineTo(px - 3, py + 3);
          ctx.stroke();
        } else {
          // Nominal open drain: steel-blue square storm-grate icon
          const gHalf = 5.5;
          ctx.fillStyle = 'rgba(2, 132, 199, 0.25)';
          ctx.beginPath();
          ctx.arc(px, py, Math.max(8, cellSize * 1.15), 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = '#0f172a';
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 1.4;
          ctx.fillRect(px - gHalf, py - gHalf, gHalf * 2, gHalf * 2);
          ctx.strokeRect(px - gHalf, py - gHalf, gHalf * 2, gHalf * 2);

          // 3 vertical storm grate bars
          ctx.strokeStyle = '#7dd3fc';
          ctx.lineWidth = 1.1;
          for (const dx of [-2.4, 0, 2.4]) {
            ctx.beginPath();
            ctx.moveTo(px + dx, py - gHalf + 2);
            ctx.lineTo(px + dx, py + gHalf - 2);
            ctx.stroke();
          }
        }
        ctx.restore();
      }
    }

    // 8. Render 5 Critical Medical Facilities (Hospital Exposure Distinction)
    if (activeLayers.facilities) {
      ctx.font = 'bold 9.5px monospace';
      const facilityLabels: {
        id: string;
        label: string;
        x: number;
        y: number;
        width: number;
        height: number;
        status: HospitalExposureInfo['overallStatus'];
      }[] = [];

      for (const fac of dataset.criticalFacilities) {
        const [r, c] = fac.gridCell;
        const px = originX + (c + 0.5) * cellSize;
        const py = originY + (r + 0.5) * cellSize;

        const isFacilitySelected = selectedFacilityId === fac.facilityId;
        const hospitalExp = getHospitalExposure(fac);

        // Outer Status Ring: Warning dashed ring if access compromised, green if accessible
        if (hospitalExp.overallStatus === 'ACCESS_COMPROMISED_ISOLATED') {
          ctx.strokeStyle = '#f59e0b'; // Amber alert ring
          ctx.lineWidth = 1.8;
          ctx.setLineDash([3, 2]);
          ctx.beginPath();
          ctx.arc(px, py, cellSize * 1.5, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
        } else if (hospitalExp.overallStatus === 'CAUTION_ACCESS_RESTRICTED') {
          ctx.strokeStyle = '#38bdf8'; // Sky blue caution ring
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(px, py, cellSize * 1.4, 0, Math.PI * 2);
          ctx.stroke();
        } else {
          ctx.strokeStyle = 'rgba(16, 185, 129, 0.6)'; // Green accessible ring
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(px, py, cellSize * 1.3, 0, Math.PI * 2);
          ctx.stroke();
        }

        // Selected halo
        if (isFacilitySelected) {
          ctx.strokeStyle = '#f97316';
          ctx.lineWidth = 3;
          ctx.strokeRect(px - 9, py - 9, 18, 18);
        }

        // Campus Badge: ANSI/INCITS 415-2006 / NAPSG Blue square with bold white "H" (red if building wet)
        ctx.fillStyle = hospitalExp.isBuildingDry ? '#1d4ed8' : '#b91c1c';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.5;

        const bSize = 7;
        ctx.fillRect(px - bSize, py - bSize, bSize * 2, bSize * 2);
        ctx.strokeRect(px - bSize, py - bSize, bSize * 2, bSize * 2);

        ctx.save();
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 10px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('H', px, py + 0.5);
        ctx.restore();

        if (px >= 0 && px <= width && py >= 0 && py <= height) {
          const label = view.zoom <= 1.5 || width < 960
            ? (COMPACT_FACILITY_MAP_LABELS[fac.facilityId] ?? fac.facilityId.replace(/^FAC-\d+-/, '').replace(/-/g, ' '))
            : (FACILITY_MAP_LABELS[fac.facilityId] ?? fac.name.replace(' Hospital', ''));
          facilityLabels.push({
            id: fac.facilityId,
            label,
            x: px,
            y: py,
            width: ctx.measureText(label).width + 6,
            height: 14,
            status: hospitalExp.overallStatus
          });
        }
      }

      const labelBounds = { left: 4, top: 4, right: width - 4, bottom: height - 4 };
      const placements = placeMapLabels(
        facilityLabels.map(({ id, x, y, width: labelWidth, height }) => ({
          id,
          x,
          y,
          width: labelWidth,
          height
        })),
        labelBounds
      );
      const labelsById = new Map(facilityLabels.map((label) => [label.id, label]));

      for (const placement of placements) {
        const facility = labelsById.get(placement.id);
        if (!facility || placement.width <= 6) continue;

        const nearestX = Math.max(placement.x, Math.min(facility.x, placement.x + placement.width));
        const nearestY = Math.max(placement.y, Math.min(facility.y, placement.y + placement.height));
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.65)';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(facility.x, facility.y);
        ctx.lineTo(nearestX, nearestY);
        ctx.stroke();

        ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
        ctx.fillRect(placement.x, placement.y, placement.width, placement.height);
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.55)';
        ctx.lineWidth = 0.8;
        ctx.strokeRect(placement.x, placement.y, placement.width, placement.height);

        ctx.fillStyle = facility.status === 'ACCESS_COMPROMISED_ISOLATED' ? '#fde047' : '#f8fafc';
        ctx.fillText(facility.label, placement.x + 3, placement.y + 10, placement.width - 6);
      }
    }

    // 8A. Render Adverse Ponding / Deflection Surcharge Hatches
    if (activeLayers.adversePonding !== false && baselineWaterDepth) {
      ctx.save();
      for (let r = 0; r < ny; r++) {
        for (let c = 0; c < nx; c++) {
          const idx = r * nx + c;
          const baseD = baselineWaterDepth[idx] || 0;
          const currD = waterDepthNow[idx] || 0;
          const delta = baseD - currD;
          // Local water rise > 1cm caused by intervention
          if (delta <= -0.01) {
            const x = originX + c * cellSize;
            const y = originY + r * cellSize;

            ctx.strokeStyle = delta <= -0.05 ? 'rgba(239, 68, 68, 0.95)' : 'rgba(245, 158, 11, 0.90)';
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.moveTo(x, y + cellSize);
            ctx.lineTo(x + cellSize, y);
            ctx.stroke();

            ctx.strokeStyle = delta <= -0.05 ? '#ef4444' : '#f59e0b';
            ctx.lineWidth = 1.5;
            ctx.strokeRect(x, y, cellSize, cellSize);
          }
        }
      }
      ctx.restore();
    }

    // Clip operational markers & annotations strictly inside the visible map viewport above the bottom telemetry bar
    const clipLeft = Math.max(0, originX);
    const clipTop = Math.max(0, originY);
    const clipRight = Math.min(width, originX + displaySize);
    const clipBottom = Math.min(height - 42, originY + displaySize);
    ctx.save();
    ctx.beginPath();
    ctx.rect(clipLeft, clipTop, Math.max(0, clipRight - clipLeft), Math.max(0, clipBottom - clipTop));
    ctx.clip();

    // 8B. Render Staged Operational Work Orders & Intervention Targets (filtered by activePlanId when set, deduped per grid cell)
    if (activeLayers.workOrders !== false && stagedWorkOrders && stagedWorkOrders.length > 0) {
      const dedupedByCell = new Map<string, OperationalWorkOrder>();
      for (const wo of stagedWorkOrders) {
        if (activePlanId && wo.planId !== activePlanId) continue;
        dedupedByCell.set(`${wo.targetLocation.gridCell[0]},${wo.targetLocation.gridCell[1]}`, wo);
      }
      for (const wo of dedupedByCell.values()) {
        const [r, c] = wo.targetLocation.gridCell;
        const px = originX + (c + 0.5) * cellSize;
        const py = originY + (r + 0.5) * cellSize;
        if (px < clipLeft - 24 || px > clipRight + 24 || py < clipTop - 24 || py > clipBottom + 24) continue;
        const isSelected = selectedWorkOrderId === wo.workOrderId;

        let targetColor = '#06b6d4'; // default cyan (Plan Beta)
        let planBadge = 'PUMP';
        if (wo.planId === 'plan-alpha') {
          targetColor = '#f97316'; // orange
          planBadge = 'BARRIER';

          // Draw physical barrier alignment path
          const barrierCells: [number, number][] = [[41, 26], [42, 26], [43, 27], [43, 28]];
          ctx.save();
          ctx.strokeStyle = '#f97316';
          ctx.lineWidth = 2.5;
          ctx.setLineDash([4, 2]);
          ctx.beginPath();
          for (let i = 0; i < barrierCells.length; i++) {
            const [br, bc] = barrierCells[i];
            const bx = originX + (bc + 0.5) * cellSize;
            const by = originY + (br + 0.5) * cellSize;
            if (i === 0) ctx.moveTo(bx, by);
            else ctx.lineTo(bx, by);
          }
          ctx.stroke();
          ctx.restore();
        } else if (wo.planId === 'plan-gamma') {
          targetColor = '#10b981'; // emerald
          planBadge = 'JETTING';
        }

        ctx.save();

        // Selected halo
        if (isSelected) {
          ctx.strokeStyle = '#f59e0b';
          ctx.lineWidth = 2.8;
          ctx.beginPath();
          ctx.arc(px, py, cellSize * 2.2, 0, Math.PI * 2);
          ctx.stroke();
        }

        // Outer Reticle Ring
        ctx.strokeStyle = targetColor;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(px, py, Math.max(10, cellSize * 1.45), 0, Math.PI * 2);
        ctx.stroke();

        // Standard ANSI/NAPSG Equipment / Action Icon
        if (wo.planId === 'plan-alpha') {
          // Orange flood barrier barricade bar with white diagonal hazard stripes
          ctx.fillStyle = '#f97316';
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.4;
          ctx.fillRect(px - 7, py - 4, 14, 8);
          ctx.strokeRect(px - 7, py - 4, 14, 8);
          ctx.beginPath();
          ctx.moveTo(px - 4, py + 4);
          ctx.lineTo(px, py - 4);
          ctx.moveTo(px + 1, py + 4);
          ctx.lineTo(px + 5, py - 4);
          ctx.stroke();
        } else if (wo.planId === 'plan-gamma') {
          // Emerald operational diamond with directional flow arrow
          ctx.fillStyle = '#059669';
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(px, py - 7);
          ctx.lineTo(px + 7, py);
          ctx.lineTo(px, py + 7);
          ctx.lineTo(px - 7, py);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(px - 3, py);
          ctx.lineTo(px + 3, py);
          ctx.moveTo(px + 1, py - 2.5);
          ctx.lineTo(px + 3.5, py);
          ctx.lineTo(px + 1, py + 2.5);
          ctx.stroke();
        } else {
          // Cyan Mobile Pump badge with "P" + upward outflow chevron
          ctx.fillStyle = '#0891b2';
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(px, py, 7, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.save();
          ctx.fillStyle = '#ffffff';
          ctx.font = 'bold 9.5px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('P', px, py + 0.5);
          ctx.restore();
          ctx.strokeStyle = '#67e8f9';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(px - 3, py - 9);
          ctx.lineTo(px, py - 12);
          ctx.lineTo(px + 3, py - 9);
          ctx.stroke();
        }

        // Tactical Badge Callout (offset per plan to avoid overlapping hospital & neighbor badges)
        ctx.font = 'bold 8.5px monospace';
        const tagText = `[${planBadge}: ${wo.stage === 'JIRA_LINKED' ? 'JIRA' : wo.stage === 'COMMANDER_STAGED' ? 'STAGED' : 'DRAFT'}]`;
        const tagWidth = ctx.measureText(tagText).width;
        const boxW = tagWidth + 6;
        const boxH = 13;

        let rawTagX = px - boxW / 2;
        let rawTagY = py - cellSize * 1.6 - boxH;
        if (wo.planId === 'plan-alpha') {
          rawTagY = py + cellSize * 1.6 + 2;
        } else if (wo.planId === 'plan-beta') {
          rawTagX = px - boxW - 6;
          rawTagY = py + cellSize * 1.6 + 2;
        } else if (wo.planId === 'plan-gamma') {
          rawTagX = px + 4;
          rawTagY = py - cellSize * 1.6 - boxH - 1;
        }
        const tagX = Math.max(clipLeft + 4, Math.min(clipRight - boxW - 4, rawTagX));
        const tagY = Math.max(clipTop + 4, Math.min(clipBottom - boxH - 4, rawTagY));

        ctx.fillStyle = 'rgba(8, 12, 16, 0.90)';
        ctx.fillRect(tagX, tagY, boxW, boxH);
        ctx.strokeStyle = targetColor;
        ctx.lineWidth = 0.8;
        ctx.strokeRect(tagX, tagY, boxW, boxH);

        ctx.save();
        ctx.fillStyle = '#f8fafc';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(tagText, tagX + boxW / 2, tagY + boxH / 2 + 0.5);
        ctx.restore();

        ctx.restore();
      }
    }

    // Render Custom Actions with Vector Icons and Pulse Animations
    if (customActions.length > 0) {
      const currentTime = Date.now();
      
      for (const a of customActions) {
        const px = originX + (a.col + 0.5) * cellSize;
        const py = originY + (a.row + 0.5) * cellSize;
        
        // Get color based on action type
        const color = a.type === 'PUMP' ? '#22d3ee' : a.type === 'BARRIER' ? '#f97316' : '#ef4444';
        
        // Check if there's a pulse animation for this action
        const pulseAnim = pulseAnimations?.find((p: { id: string }) => p.id === a.id);
        
        // Draw pulse rings if animation is active (within 1 second of placement)
        if (pulseAnim) {
          const elapsed = currentTime - pulseAnim.timestamp;
          if (elapsed < 1000) {
            // Calculate animation progress (0 to 1)
            const progress = elapsed / 1000;
            
            // Draw up to 3 staggered pulse rings
            for (let i = 0; i < 3; i++) {
              const ringProgress = Math.max(0, Math.min(1, (progress - i * 0.1) / 0.3));
              if (ringProgress > 0 && ringProgress <= 1) {
                const radius = cellSize * 1.7 + ringProgress * cellSize * 2;
                const alpha = 1 - ringProgress;
                
                ctx.save();
                ctx.strokeStyle = color;
                ctx.lineWidth = 2 * (1 - ringProgress);
                ctx.globalAlpha = alpha;
                ctx.beginPath();
                ctx.arc(px, py, radius, 0, Math.PI * 2);
                ctx.stroke();
                ctx.restore();
              }
            }
          }
        }
        
        // Draw bold, high-contrast vector icon based on action type
        ctx.save();
        if (a.type === 'PUMP') {
          // Outer halo + bold cyan mobile pump housing
          ctx.fillStyle = 'rgba(6, 182, 212, 0.25)';
          ctx.beginPath();
          ctx.arc(px, py, Math.max(13, cellSize * 1.4), 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = '#0891b2';
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(px, py, 9, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = '#ffffff';
          ctx.font = 'bold 11px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('P', px, py + 0.5);

          // Short directional discharge arrow pointing outward (north-east toward outlet)
          ctx.strokeStyle = '#67e8f9';
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.moveTo(px + 6, py - 6);
          ctx.lineTo(px + 18, py - 18);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(px + 11, py - 18);
          ctx.lineTo(px + 18, py - 18);
          ctx.lineTo(px + 18, py - 11);
          ctx.stroke();
        } else if (a.type === 'BARRIER') {
          // Bold deployable barrier wall segment (~2.5 cells wide) with dark outline + orange hazard stripes
          const wallHalfW = Math.max(14, cellSize * 1.35);
          ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
          ctx.fillRect(px - wallHalfW - 2, py - 7, wallHalfW * 2 + 4, 14);
          ctx.fillStyle = '#f97316';
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.8;
          ctx.fillRect(px - wallHalfW, py - 5, wallHalfW * 2, 10);
          ctx.strokeRect(px - wallHalfW, py - 5, wallHalfW * 2, 10);
          ctx.beginPath();
          for (let sx = -wallHalfW + 4; sx < wallHalfW - 2; sx += 7) {
            ctx.moveTo(px + sx, py + 5);
            ctx.lineTo(px + sx + 4, py - 5);
          }
          ctx.stroke();
        } else {
          // BLOCKAGE: Red hazard circle + white X
          ctx.fillStyle = '#dc2626';
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(px, py, 7, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(px - 3, py - 3);
          ctx.lineTo(px + 3, py + 3);
          ctx.moveTo(px + 3, py - 3);
          ctx.lineTo(px - 3, py + 3);
          ctx.stroke();
        }
        ctx.restore();

        // Compact badge label on custom / auto-suggested markers so they stand out clearly
        const isAuto = a.id.startsWith('auto-');
        const actionLabel =
          a.type === 'PUMP'
            ? isAuto
              ? 'AUTO PUMP'
              : 'CUSTOM PUMP'
            : a.type === 'BARRIER'
            ? isAuto
              ? 'AUTO BARRIER'
              : 'CUSTOM BARRIER'
            : 'BLOCKAGE';
        ctx.save();
        ctx.font = 'bold 8.5px monospace';
        const labelW = ctx.measureText(actionLabel).width + 8;
        const labelH = 13;
        const rawLX = px - labelW / 2;
        const rawLY = a.type === 'PUMP' ? py + 11 : py + 8;
        const lx = Math.max(clipLeft + 4, Math.min(clipRight - labelW - 4, rawLX));
        const ly = Math.max(clipTop + 4, Math.min(clipBottom - labelH - 4, rawLY));
        ctx.fillStyle = 'rgba(8, 12, 16, 0.92)';
        ctx.fillRect(lx, ly, labelW, labelH);
        ctx.strokeStyle = color;
        ctx.lineWidth = 1;
        ctx.strokeRect(lx, ly, labelW, labelH);
        ctx.fillStyle = '#f8fafc';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(actionLabel, lx + labelW / 2, ly + labelH / 2 + 0.5);
        ctx.restore();
      }
    }

    // End operational marker clip region
    ctx.restore();

    // 9. Render Hovered & Selected Cell Reticle
    const activeCell = selectedCell || hoverRef.current;
    if (activeCell) {
      const { row, col } = activeCell;
      if (row >= 0 && row < ny && col >= 0 && col < nx) {
        const px = originX + col * cellSize;
        const py = originY + row * cellSize;

        ctx.strokeStyle = '#f97316'; // Safety orange
        ctx.lineWidth = 1.5;
        ctx.strokeRect(px, py, cellSize, cellSize);

        ctx.strokeStyle = 'rgba(249, 115, 22, 0.25)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(originX, py + cellSize / 2);
        ctx.lineTo(originX + displaySize, py + cellSize / 2);
        ctx.moveTo(px + cellSize / 2, originY);
        ctx.lineTo(px + cellSize / 2, originY + displaySize);
        ctx.stroke();
      }
    }

    // 10. Computational Boundary Frame & Spatial Metadata
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.4)';
    ctx.lineWidth = 1;
    ctx.strokeRect(originX, originY, displaySize, displaySize);

    // Coordinate tick labels on border (kept inside visible canvas when left margin is tight)
    const yLabelX = originX >= 64 ? originX - 60 : Math.max(4, originX + 4);
    const yTopY = originY >= 16 ? originY + 10 : Math.max(12, originY + 12);
    const yBottomY = Math.min(height - 58, originY + displaySize - 4);
    ctx.font = '9px monospace';
    ctx.fillStyle = 'rgba(148, 163, 184, 0.78)';
    ctx.fillText(`X:${Math.round(xmin)}m`, Math.max(4, originX), Math.max(10, originY - 4));
    ctx.fillText(`X:${Math.round(xmax)}m`, Math.min(width - 60, originX + displaySize - 55), Math.max(10, originY - 4));
    ctx.fillText(`Y:${Math.round(ymax)}m`, yLabelX, yTopY);
    ctx.fillText(`Y:${Math.round(ymin)}m`, yLabelX, yBottomY);

    // North Arrow & Compass
    const compX = originX + displaySize - 18;
    const compY = originY + 22;
    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.moveTo(compX, compY - 10);
    ctx.lineTo(compX + 5, compY + 4);
    ctx.lineTo(compX, compY);
    ctx.lineTo(compX - 5, compY + 4);
    ctx.closePath();
    ctx.fill();
    ctx.font = 'bold 9px monospace';
    ctx.fillStyle = '#f8fafc';
    ctx.fillText('N', compX - 3, compY - 12);

    // Metric Scale Bar (400 meters) — positioned above the bottom-left telemetry pill
    const scaleBarM = 400;
    const scaleBarPx = (scaleBarM / 1600.0) * displaySize;
    const scaleX = Math.max(10, originX + 12);
    const scaleY = interactiveViewport
      ? Math.min(originY + displaySize - 12, height - 52)
      : originY + displaySize - 12;

    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.fillRect(scaleX - 4, scaleY - 14, scaleBarPx + 8, 20);
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(scaleX, scaleY);
    ctx.lineTo(scaleX + scaleBarPx, scaleY);
    ctx.stroke();

    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(scaleX, scaleY - 3);
    ctx.lineTo(scaleX, scaleY + 3);
    ctx.moveTo(scaleX + scaleBarPx, scaleY - 3);
    ctx.lineTo(scaleX + scaleBarPx, scaleY + 3);
    ctx.stroke();

    ctx.font = '9px monospace';
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(`${scaleBarM}m (EPSG:26986)`, scaleX + 4, scaleY - 5);

  }, [
    activeLayers,
    activePlanId,
    baselineWaterDepth,
    blockedInletIds,
    dataset,
    getElevationColor,
    getHospitalExposure,
    nx,
    ny,
    satelliteImage,
    selectedCell,
    selectedFacilityId,
    selectedRoadId,
    selectedWorkOrderId,
    stagedWorkOrders,
    customActions,
    highlightDrawdown,
    viewMode,
    waterDepth,
    xmax,
    xmin,
    ymax,
    ymin,
  ]);

  useEffect(() => { drawRef.current = drawScene; }, [drawScene]);
  useEffect(() => { drawScene(); }, [drawScene]);
  // Decoupled animation / live-depth polling: redraws canvas via ref without React re-renders.
  useEffect(() => {
    if (!waterDepthRef && !(activeLayers.vectors && activeLayers.water)) return;
    const id = setInterval(() => {
      flowPhaseRef.current = (flowPhaseRef.current + 0.15) % 1;
      const d = waterDepthRef?.current ?? null;
      if (d && d !== lastPolledDepthRef.current) { lastPolledDepthRef.current = d; drawRef.current?.(); }
      else if (activeLayers.vectors && activeLayers.water && viewMode === 'standard') drawRef.current?.();
    }, 120);
    return () => clearInterval(id);
  }, [waterDepthRef, activeLayers.vectors, activeLayers.water, viewMode]);

  const updateViewport = useCallback((next: ViewportTransform) => {
    const clamped = layoutRef.current ? clampViewportPan(next, layoutRef.current) : next;
    viewportRef.current = clamped;
    if (zoomLabelRef.current) zoomLabelRef.current.textContent = `${Math.round(clamped.zoom * 100)}%`;
    drawRef.current?.();
  }, []);
  const zoomBy = useCallback((factor: number) => {
    const canvas = canvasRef.current; if (!canvas) return;
    const rect = canvas.getBoundingClientRect(); const layout = layoutRef.current ?? computeMapLayout(rect.width, rect.height, nx);
    updateViewport(zoomAtPoint(viewportRef.current, factor, layout.originX + layout.displaySize / 2, layout.originY + layout.displaySize / 2, layout));
  }, [nx, updateViewport]);
  // Canvas-scoped wheel zoom: only zooms when Cmd/Ctrl is held so normal page scrolling is never hijacked.
  useEffect(() => {
    const canvas = canvasRef.current; if (!canvas || !interactiveViewport) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const layout = computeMapLayout(rect.width, rect.height, nx);
      updateViewport(zoomAtPoint(viewportRef.current, e.deltaY < 0 ? 1.05 : 1 / 1.05, e.clientX - rect.left, e.clientY - rect.top, layout));
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, [nx, interactiveViewport, updateViewport]);

  // Handle Mouse Events for Hover and Feature Selection (inverse mapping via mapViewport)
  const layoutFromEvent = (e: { clientX: number; clientY: number }) => {
    const canvas = canvasRef.current!; const rect = canvas.getBoundingClientRect();
    const layout = computeMapLayout(rect.width, rect.height, nx);
    return { rect, layout, x: e.clientX - rect.left, y: e.clientY - rect.top };
  };
  const handleMouseMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (dragRef.current) {
      const dx = e.clientX - dragRef.current.x, dy = e.clientY - dragRef.current.y;
      if (Math.hypot(dx, dy) > 4) dragRef.current.moved = true;
      if (dragRef.current.moved) { updateViewport({ ...viewportRef.current, panX: dragRef.current.panX + dx, panY: dragRef.current.panY + dy }); return; }
    }
    const { layout, x, y } = layoutFromEvent(e);
    const g = screenToGrid(x, y, layout, viewportRef.current, nx, ny);
    if (g) {
      hoverRef.current = { row: g.row, col: g.col };
      drawRef.current?.();
      const info = getCellInfo(g.row, g.col);
      onCellHover?.(info);

      // Stream plain-English hover details to the fixed right-side LIVE MAP INSPECTOR card
      let nextFeature: MapHoverFeature | null = null;
      const nearbyFacility = dataset.criticalFacilities.find(
        (f) => Math.abs(f.gridCell[0] - g.row) <= 1 && Math.abs(f.gridCell[1] - g.col) <= 1
      );
      const nearbyInlet = dataset.modelledDrainageInlets.find(
        (inlet) => Math.abs(inlet.gridCell[0] - g.row) <= 1 && Math.abs(inlet.gridCell[1] - g.col) <= 1
      );
      const nearbyCustom = customActions.find(
        (a) => Math.abs(a.row - g.row) <= 1 && Math.abs(a.col - g.col) <= 1
      );
      const nearbyWo = (stagedWorkOrders ?? []).find(
        (wo) => Math.abs(wo.targetLocation.gridCell[0] - g.row) <= 1 && Math.abs(wo.targetLocation.gridCell[1] - g.col) <= 1
      );

      if (nearbyFacility) {
        const exp = getHospitalExposure(nearbyFacility);
        const accessText =
          exp.overallStatus === 'ACCESS_COMPROMISED_ISOLATED'
            ? 'Access roads flooded ≥30 cm: verify alternate ambulance route.'
            : exp.overallStatus === 'CAUTION_ACCESS_RESTRICTED'
            ? 'Minor ponding (15–30 cm) on nearby corridors.'
            : 'Surrounding modeled access corridors <15 cm.';
        nextFeature = {
          title: `Hospital: ${nearbyFacility.name}`,
          detail: `${exp.isBuildingDry ? 'Building dry' : 'Building cell wet'} · ${accessText}`,
          accentClass: 'border-blue-500/80 text-blue-300',
        };
      } else if (nearbyInlet) {
        const isBlocked = blockedInletIds.includes(nearbyInlet.inletId);
        nextFeature = isBlocked
          ? {
              title: `Blocked Drain: ${nearbyInlet.name}`,
              detail: 'Field-reported blockage reducing drainage capacity and causing local surcharge.',
              accentClass: 'border-red-500/80 text-red-300',
            }
          : {
              title: `Open Drain: ${nearbyInlet.name}`,
              detail: `Nominal stormwater inlet (${nearbyInlet.inletId}) draining runoff.`,
              accentClass: 'border-sky-500/80 text-sky-300',
            };
      } else if (nearbyCustom) {
        const label =
          nearbyCustom.type === 'PUMP'
            ? `Auto-Suggested / Custom Mobile Pump [${nearbyCustom.row}, ${nearbyCustom.col}]`
            : nearbyCustom.type === 'BARRIER'
            ? `Auto-Suggested / Custom Flood Barrier [${nearbyCustom.row}, ${nearbyCustom.col}]`
            : `Custom Debris Blockage [${nearbyCustom.row}, ${nearbyCustom.col}]`;
        const detail =
          nearbyCustom.type === 'PUMP'
            ? `Extracts ponding water (${nearbyCustom.strength ?? 2} m³/s sink, 2D physics estimate).`
            : nearbyCustom.type === 'BARRIER'
            ? `Raises terrain crest (+${nearbyCustom.strength ?? 0.5} m) to deflect floodwater.`
            : 'Blocks surface flow & infiltration in this cell.';
        nextFeature = {
          title: label,
          detail,
          accentClass: nearbyCustom.type === 'PUMP' ? 'border-cyan-500/80 text-cyan-300' : 'border-orange-500/80 text-orange-300',
        };
      } else if (nearbyWo) {
        const planTitle =
          nearbyWo.planId === 'plan-alpha'
            ? 'Plan Alpha: Flood Barrier'
            : nearbyWo.planId === 'plan-beta'
            ? 'Plan Beta: Mobile Pump'
            : nearbyWo.planId === 'plan-gamma'
            ? 'Plan Gamma: Culvert Jetting'
            : 'Plan Custom: Combined Mix';
        nextFeature = {
          title: `${planTitle} (${nearbyWo.stage})`,
          detail: `Target [${nearbyWo.targetLocation.gridCell[0]}, ${nearbyWo.targetLocation.gridCell[1]}] · ${nearbyWo.targetLocation.name}`,
          accentClass: 'border-emerald-500/80 text-emerald-300',
        };
      } else if (info.isAdversePondingCell && info.adverseDepthDeltaM) {
        nextFeature = {
          title: `Adverse Rise (+${(info.adverseDepthDeltaM * 100).toFixed(1)} cm)`,
          detail: 'Blocked drain or barrier deflected additional runoff into this cell.',
          accentClass: 'border-amber-500/80 text-amber-300',
        };
      }
      onHoverFeature?.(nextFeature);
      return;
    }
    hoverRef.current = null;
    onHoverFeature?.(null);
    drawRef.current?.();
    onCellHover?.(null);
  };
  const handleMouseLeave = () => {
    hoverRef.current = null;
    onHoverFeature?.(null);
    drawRef.current?.();
    onCellHover?.(null);
  };
  const handleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (suppressClickRef.current) { suppressClickRef.current = false; return; }
    const { layout, x, y } = layoutFromEvent(e); const view = viewportRef.current; const cs = viewCellSize(layout, view);
    const g = screenToGrid(x, y, layout, view, nx, ny); if (!g) return;
    if (clickAnywhere) { onSelectRoad?.(null); onSelectFacility?.(null); onCellClick?.(getCellInfo(g.row, g.col)); return; }
    for (const wo of stagedWorkOrders ?? []) { const spt = gridToScreen(wo.targetLocation.gridCell[0], wo.targetLocation.gridCell[1], layout, view); if (Math.hypot(x - spt.x, y - spt.y) <= Math.max(18, cs)) { onSelectWorkOrder?.(wo); onCellClick?.(getCellInfo(wo.targetLocation.gridCell[0], wo.targetLocation.gridCell[1])); return; } }
    for (const fac of dataset.criticalFacilities) { const spt = gridToScreen(fac.gridCell[0], fac.gridCell[1], layout, view); if (Math.hypot(x - spt.x, y - spt.y) <= Math.max(15, cs * 0.8)) { onSelectFacility?.(fac); onCellClick?.(getCellInfo(fac.gridCell[0], fac.gridCell[1])); return; } }
    for (const road of dataset.criticalRoads) for (let i = 0; i < road.gridCells.length - 1; i++) {
      const a = gridToScreen(road.gridCells[i][0], road.gridCells[i][1], layout, view), b = gridToScreen(road.gridCells[i + 1][0], road.gridCells[i + 1][1], layout, view);
      const l2 = Math.hypot(b.x - a.x, b.y - a.y) ** 2; let t = l2 === 0 ? 0 : ((x - a.x) * (b.x - a.x) + (y - a.y) * (b.y - a.y)) / l2; t = Math.max(0, Math.min(1, t));
      if (Math.hypot(x - (a.x + t * (b.x - a.x)), y - (a.y + t * (b.y - a.y))) <= Math.max(8, cs * 0.5)) { onSelectRoad?.(road); onCellClick?.(getCellInfo(Math.round(road.gridCells[i][0] + t * (road.gridCells[i + 1][0] - road.gridCells[i][0])), Math.round(road.gridCells[i][1] + t * (road.gridCells[i + 1][1] - road.gridCells[i][1])))); return; }
    }
    onSelectRoad?.(null); onSelectFacility?.(null); onCellClick?.(getCellInfo(g.row, g.col));
  };

  return (
    <div ref={containerRef} className={`relative w-full h-full ${className}`}>
      <canvas
        ref={canvasRef}
        onPointerDown={(e) => { if (interactiveViewport && e.button === 0) { dragRef.current = { x: e.clientX, y: e.clientY, panX: viewportRef.current.panX, panY: viewportRef.current.panY, moved: false }; e.currentTarget.setPointerCapture(e.pointerId); } }}
        onPointerMove={handleMouseMove}
        onPointerUp={() => { if (dragRef.current?.moved) suppressClickRef.current = true; dragRef.current = null; }}
        onMouseLeave={handleMouseLeave}
        onClick={handleClick}
        className={`w-full h-full block touch-none rounded-lg ${interactiveViewport ? 'cursor-grab active:cursor-grabbing' : 'cursor-crosshair'}`}
      />
      {showViewportControls && interactiveViewport && (
        <div className="absolute right-3 top-3 z-30 flex items-center gap-1.5 bg-onyx-950/95 border border-onyx-700 rounded-lg px-2 py-1.5 text-[10px] font-mono shadow-lg backdrop-blur-sm">
          <button 
            type="button" 
            aria-label="Zoom in" 
            onClick={() => zoomBy(1.3)} 
            className="px-2.5 py-1 rounded-md bg-onyx-800 text-white font-bold hover:bg-onyx-700 transition-colors duration-150 focus:outline-none focus:ring-2 focus:ring-cyan-700/50"
          >
            +
          </button>
          <button 
            type="button" 
            aria-label="Zoom out" 
            onClick={() => zoomBy(1 / 1.3)} 
            className="px-2.5 py-1 rounded-md bg-onyx-800 text-white font-bold hover:bg-onyx-700 transition-colors duration-150 focus:outline-none focus:ring-2 focus:ring-cyan-700/50"
          >
            −
          </button>
          <span ref={zoomLabelRef} className="text-storm-200 w-10 text-center font-medium">100%</span>
          <button 
            type="button" 
            onClick={() => updateViewport(identityViewport())} 
            className="px-2.5 py-1 rounded-md bg-onyx-800 text-storm-100 hover:bg-onyx-700 hover:text-white transition-colors duration-150 focus:outline-none focus:ring-2 focus:ring-cyan-700/50"
          >
            Reset
          </button>
        </div>
      )}
      {interactiveViewport && (
        <div className="absolute right-3 bottom-3 z-20 pointer-events-none text-[9px] font-mono text-storm-300 bg-onyx-950/80 rounded-lg px-2 py-1 backdrop-blur-sm border border-onyx-800/50 shadow-sm">
          Use + / − or ⌘+Scroll to zoom · drag to pan
        </div>
      )}
    </div>
  );
};
