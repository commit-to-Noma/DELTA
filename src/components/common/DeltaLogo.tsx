import React from 'react';

interface DeltaLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showLabel?: boolean;
  className?: string;
}

export const DeltaLogo: React.FC<DeltaLogoProps> = ({
  size = 'md',
  showLabel = true,
  className = '',
}) => {
  const sizeMap = {
    sm: { icon: 'w-6 h-6', text: 'text-base', sub: 'text-[9px]' },
    md: { icon: 'w-8 h-8', text: 'text-xl', sub: 'text-[10px]' },
    lg: { icon: 'w-12 h-12', text: 'text-3xl', sub: 'text-xs' },
  };

  const { icon, text, sub } = sizeMap[size];

  return (
    <div className={`flex items-center gap-3 ${className}`}>
      <img
        src="./delta-logo-dark.svg"
        alt={showLabel ? '' : 'DELTA logo'}
        aria-hidden={showLabel}
        width="48"
        height="48"
        className={`${icon} flex-shrink-0 object-contain`}
      />

      {showLabel && (
        <div className="flex flex-col select-none">
          <div className="flex items-center gap-2">
            <span className={`font-display font-bold ${text} tracking-wider text-storm-50 leading-none`}>
              DELTA
            </span>
            <span className="font-mono text-[9px] px-1.5 py-0.5 rounded bg-onyx-800 text-storm-400 border border-onyx-700 tracking-widest uppercase">
              V0.1.0-SPEC
            </span>
          </div>
          <span className={`font-mono ${sub} text-storm-400 tracking-widest uppercase mt-0.5`}>
            Terrain & Action Engine
          </span>
        </div>
      )}
    </div>
  );
};
