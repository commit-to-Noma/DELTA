import React, { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import { loadBostonCatchment } from '../../data/catchmentLoader';

interface Particle {
  x: number;
  y: number;
  speed: number;
  life: number;
  maxLife: number;
  length: number;
  alpha: number;
}

interface RainRipple {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  alpha: number;
}

interface TerrainContourCanvasProps {
  className?: string;
  showCoordinates?: boolean;
}

export const TerrainContourCanvas: React.FC<TerrainContourCanvasProps> = ({
  className = '',
  showCoordinates = true,
}) => {
  const dataset = useMemo(() => loadBostonCatchment(), []);
  const { nx, ny, dx, dy } = dataset.metadata.grid;
  const { minElevationM, maxElevationM } = dataset.metadata.elevationStatistics;
  const crsLabel = dataset.metadata.spatialReference.authoritativeProjectedCRS;

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [coords, setCoords] = useState<{ x: number; y: number; elevation: number }>({
    x: 0,
    y: 0,
    elevation: Number(((minElevationM + maxElevationM) / 2).toFixed(1)),
  });
  const [flowActive, setFlowActive] = useState<boolean>(true);
  const [contourDensity, setContourDensity] = useState<'standard' | 'high'>('standard');
  const mousePosRef = useRef<{ x: number; y: number }>({ x: -1000, y: -1000 });
  const ripplesRef = useRef<RainRipple[]>([]);
  const lastRippleAtRef = useRef<number>(0);
  const animFrameId = useRef<number | null>(null);

  // Bilinear interpolation of real USGS 3DEP Boston Longwood elevationMatrix (m NAVD88)
  const getElevation = useCallback(
    (x: number, y: number, width: number, height: number): number => {
      if (width <= 0 || height <= 0) return minElevationM;
      const gx = Math.max(0, Math.min(nx - 1.001, (x / width) * (nx - 1)));
      const gy = Math.max(0, Math.min(ny - 1.001, (y / height) * (ny - 1)));
      const c0 = Math.floor(gx);
      const r0 = Math.floor(gy);
      const c1 = Math.min(nx - 1, c0 + 1);
      const r1 = Math.min(ny - 1, r0 + 1);
      const tx = gx - c0;
      const ty = gy - r0;
      const mat = dataset.elevationMatrix;
      const z00 = mat[r0]?.[c0] ?? minElevationM;
      const z10 = mat[r0]?.[c1] ?? minElevationM;
      const z01 = mat[r1]?.[c0] ?? minElevationM;
      const z11 = mat[r1]?.[c1] ?? minElevationM;
      const z0 = z00 + (z10 - z00) * tx;
      const z1 = z01 + (z11 - z01) * tx;
      return z0 + (z1 - z0) * ty;
    },
    [dataset.elevationMatrix, minElevationM, nx, ny]
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    let width = (canvas.width = canvas.parentElement?.clientWidth || 800);
    let height = (canvas.height = canvas.parentElement?.clientHeight || 600);

    const handleResize = () => {
      if (!canvas || !canvas.parentElement) return;
      width = canvas.width = canvas.parentElement.clientWidth;
      height = canvas.height = canvas.parentElement.clientHeight;
    };
    window.addEventListener('resize', handleResize);

    const particles: Particle[] = Array.from({ length: 90 }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      speed: 0.7 + Math.random() * 1.2,
      life: Math.random() * 200,
      maxLife: 150 + Math.random() * 120,
      length: 10 + Math.random() * 16,
      alpha: 0.25 + Math.random() * 0.45,
    }));

    const lowBasinCutoff = minElevationM + (maxElevationM - minElevationM) * 0.24;

    const render = () => {
      ctx.clearRect(0, 0, width, height);

      // 1. Real low-lying Muddy River / Longwood basin flood-depression shading
      const cellW = width / nx;
      const cellH = height / ny;
      for (let r = 0; r < ny; r++) {
        for (let c = 0; c < nx; c++) {
          const z = dataset.elevationMatrix[r]?.[c] ?? maxElevationM;
          if (z <= lowBasinCutoff) {
            const norm = Math.max(0, Math.min(1, (lowBasinCutoff - z) / (lowBasinCutoff - minElevationM)));
            ctx.fillStyle = `rgba(43, 127, 255, ${(0.06 + norm * 0.14).toFixed(3)})`;
            ctx.fillRect(c * cellW, r * cellH, cellW + 0.6, cellH + 0.6);
          }
        }
      }

      // 2. Subtle Coordinate Grid
      const gridSize = 48;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = 0; x < width; x += gridSize) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
      }
      for (let y = 0; y < height; y += gridSize) {
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
      }
      ctx.stroke();

      // 3. Real Boston Longwood Topographic Contour Isolines
      const stepY = contourDensity === 'high' ? 8 : 12;
      const stepX = 12;
      const contourInterval = contourDensity === 'high' ? 2.5 : 4.5;
      ctx.lineWidth = 1;

      for (let y = 0; y < height; y += stepY) {
        let inContour = false;
        ctx.beginPath();
        for (let x = 0; x < width; x += stepX) {
          const el = getElevation(x, y, width, height);
          const band = Math.floor(el / contourInterval);
          const nextEl = getElevation(x + stepX, y, width, height);
          const nextBand = Math.floor(nextEl / contourInterval);
          const vertEl = getElevation(x, y + stepY, width, height);
          const vertBand = Math.floor(vertEl / contourInterval);

          if (band !== nextBand || band !== vertBand) {
            const distToMouse = Math.hypot(x - mousePosRef.current.x, y - mousePosRef.current.y);
            const highlight = Math.max(0, 1 - distToMouse / 160);
            ctx.strokeStyle =
              highlight > 0.1
                ? `rgba(255, 107, 26, ${(0.22 + highlight * 0.55).toFixed(3)})`
                : 'rgba(148, 163, 184, 0.22)';
            if (!inContour) {
              ctx.moveTo(x, y);
              inContour = true;
            } else {
              ctx.lineTo(x, y);
            }
          } else {
            inContour = false;
          }
        }
        ctx.stroke();
      }

      // 4. Downward-Gradient Hydrological Flow Vectors from real terrain
      if (flowActive) {
        ctx.lineCap = 'round';
        for (const p of particles) {
          p.life += 1;
          if (p.life >= p.maxLife || p.x < 0 || p.x > width || p.y < 0 || p.y > height) {
            p.x = Math.random() * width;
            p.y = Math.random() * height;
            p.life = 0;
          }

          const eps = 8;
          const elC = getElevation(p.x, p.y, width, height);
          const elX = getElevation(p.x + eps, p.y, width, height);
          const elY = getElevation(p.x, p.y + eps, width, height);

          let gradX = -(elX - elC) * 1.4;
          let gradY = -(elY - elC) * 1.4;
          const mag = Math.hypot(gradX, gradY) || 0.001;
          gradX /= mag;
          gradY /= mag;

          p.x += gradX * p.speed;
          p.y += gradY * p.speed;

          const lifeRatio = Math.sin((p.life / p.maxLife) * Math.PI);
          ctx.strokeStyle = `rgba(43, 127, 255, ${(p.alpha * lifeRatio).toFixed(3)})`;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x - gradX * p.length, p.y - gradY * p.length);
          ctx.stroke();
        }
      }

      // 5. Interactive Rain-Ripple on hover/move
      const nextRipples: RainRipple[] = [];
      for (const rip of ripplesRef.current) {
        rip.radius += 1.4;
        rip.alpha *= 0.96;
        if (rip.radius < rip.maxRadius && rip.alpha > 0.02) {
          ctx.strokeStyle = `rgba(255, 107, 26, ${rip.alpha.toFixed(3)})`;
          ctx.lineWidth = 1.25;
          ctx.beginPath();
          ctx.arc(rip.x, rip.y, rip.radius, 0, Math.PI * 2);
          ctx.stroke();

          if (rip.radius > 10) {
            ctx.strokeStyle = `rgba(43, 127, 255, ${(rip.alpha * 0.7).toFixed(3)})`;
            ctx.beginPath();
            ctx.arc(rip.x, rip.y, rip.radius - 8, 0, Math.PI * 2);
            ctx.stroke();
          }
          nextRipples.push(rip);
        }
      }
      ripplesRef.current = nextRipples;

      animFrameId.current = requestAnimationFrame(render);
    };

    render();

    return () => {
      window.removeEventListener('resize', handleResize);
      if (animFrameId.current) cancelAnimationFrame(animFrameId.current);
    };
  }, [contourDensity, dataset.elevationMatrix, flowActive, getElevation, maxElevationM, minElevationM, nx, ny]);

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    mousePosRef.current = { x, y };

    const now = performance.now();
    if (now - lastRippleAtRef.current > 110) {
      lastRippleAtRef.current = now;
      ripplesRef.current.push({ x, y, radius: 4, maxRadius: 68, alpha: 0.55 });
      if (ripplesRef.current.length > 14) ripplesRef.current.shift();
    }

    const el = getElevation(x, y, rect.width, rect.height);
    setCoords({ x: Math.round(x), y: Math.round(y), elevation: Number(el.toFixed(1)) });
  };

  const handleMouseLeave = () => {
    mousePosRef.current = { x: -1000, y: -1000 };
  };

  return (
    <div className={`relative overflow-hidden ${className}`}>
      <canvas
        ref={canvasRef}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        className="w-full h-full block cursor-crosshair"
      />

      {/* Floating Tactical Canvas HUD Controls */}
      <div className="absolute top-4 right-4 flex items-center gap-2 bg-onyx-900/95 backdrop-blur-md px-3 py-1.5 rounded border border-onyx-800 text-xs font-mono select-none z-10 shadow-tactical">
        <button
          onClick={() => setFlowActive(!flowActive)}
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded transition-colors ${
            flowActive
              ? 'bg-hydro-500/20 text-blue-200 border border-hydro-500/50'
              : 'text-storm-200 hover:text-storm-50'
          }`}
          title="Toggle Hydrological Surface Flow Vectors"
        >
          <span className={`w-2 h-2 rounded-full ${flowActive ? 'bg-hydro-500' : 'bg-storm-500'}`} />
          <span>FLOW VECTORS: {flowActive ? 'ACTIVE' : 'OFF'}</span>
        </button>

        <div className="w-[1px] h-3.5 bg-onyx-700" />

        <button
          onClick={() => setContourDensity(contourDensity === 'standard' ? 'high' : 'standard')}
          className="px-2.5 py-1 rounded text-storm-200 hover:text-storm-50 hover:bg-onyx-800 transition-colors"
          title="Toggle Topographic Contour Interval"
        >
          CONTOURS: {contourDensity.toUpperCase()}
        </button>
      </div>

      {/* Technical Coordinate & Hydrological Readout Strip */}
      {showCoordinates && (
        <div className="absolute bottom-3 left-4 right-4 flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-storm-200 bg-onyx-950/95 backdrop-blur-sm px-3 py-2 rounded border border-onyx-700/80 pointer-events-none z-10">
          <div className="flex items-center gap-4">
            <span className="flex items-center gap-1.5 text-storm-200">
              <span>REFERENCE CRS: {crsLabel}</span>
            </span>
            <span className="hidden sm:inline text-onyx-700">|</span>
            <span className="hidden sm:inline text-storm-200">
              X:{coords.x.toString().padStart(4, '0')} Y:{coords.y.toString().padStart(4, '0')}
            </span>
          </div>

          <div className="flex items-center gap-4">
            <span className="text-storm-200">
              ELEVATION:{' '}
              <span className="text-storm-50 font-semibold">{coords.elevation.toFixed(1)}m</span>
            </span>
            <span className="text-onyx-700">|</span>
            <span className="text-storm-200">
              SOLVER GRID: {dx.toFixed(1)}m × {dy.toFixed(1)}m ({nx}×{ny})
            </span>
          </div>
        </div>
      )}
    </div>
  );
};
