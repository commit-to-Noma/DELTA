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
    sm: { icon: 'w-6 h-6', text: 'text-base' },
    md: { icon: 'w-8 h-8', text: 'text-xl' },
    lg: { icon: 'w-12 h-12', text: 'text-3xl' },
  };

  const { icon, text } = sizeMap[size];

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
        <div className="flex select-none">
          <span className={`font-display font-bold ${text} tracking-wider text-storm-50 leading-none`}>
            DELTA
          </span>
        </div>
      )}
    </div>
  );
};
