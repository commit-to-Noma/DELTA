import React from 'react';

interface DeltaLoadingScreenProps {
  message?: string;
  compact?: boolean;
}

/**
 * Official, zero-overhead branded loading screen with a large low-opacity logo watermark,
 * bold DELTA wordmark, and "Decision Engine for Local Terrain & Action" subtitle.
 */
export const DeltaLoadingScreen: React.FC<DeltaLoadingScreenProps> = ({
  message = 'Loading…',
  compact = false,
}) => (
  <div
    role="status"
    aria-live="polite"
    className={`relative w-full ${compact ? 'min-h-[280px]' : 'min-h-screen'} flex flex-col items-center justify-center overflow-hidden bg-onyx-950 px-6 py-12 text-center select-none`}
  >
    {/* Large, subtly opaque background watermark */}
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 flex items-center justify-center"
    >
      <div className="absolute w-72 h-72 sm:w-96 sm:h-96 rounded-full bg-safety-orange/5 blur-3xl" />
      <img
        src="./delta-logo-dark.svg"
        alt=""
        className="w-72 h-72 sm:w-96 sm:h-96 object-contain opacity-[0.07]"
      />
    </div>

    {/* Foreground brand lockup */}
    <div className="relative z-10 flex flex-col items-center gap-3">
      <img
        src="./delta-logo-dark.svg"
        alt="DELTA"
        className="w-14 h-14 object-contain opacity-95 drop-shadow-[0_0_24px_rgba(255,107,26,0.22)]"
      />
      <div className="text-3xl sm:text-4xl font-bold tracking-[0.26em] text-white pl-[0.26em]">
        DELTA
      </div>
      <div className="text-xs sm:text-sm font-mono uppercase tracking-[0.14em] pl-[0.14em] text-storm-200">
        Decision Engine for Local Terrain &amp; Action
      </div>

      <div className="mt-2 w-44 h-0.5 bg-onyx-800 rounded-full overflow-hidden" aria-hidden="true">
        <div className="w-full h-full animate-pulse bg-gradient-to-r from-transparent via-safety-orange to-transparent" />
      </div>
      <span className="text-[11px] font-mono text-storm-300 tracking-wide">
        {message}
      </span>
    </div>
  </div>
);
