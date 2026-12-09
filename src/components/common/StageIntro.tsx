import React from 'react';

export const StageIntro: React.FC<{ subtitle: string }> = ({ subtitle }) => (
  <div className="rounded-lg border border-onyx-800 bg-onyx-950/75 px-3.5 py-2.5">
    <p className="text-xs text-storm-200 leading-relaxed">
      <span className="font-mono font-bold text-storm-100 uppercase tracking-wide">What to do here: </span>
      {subtitle}
    </p>
  </div>
);
