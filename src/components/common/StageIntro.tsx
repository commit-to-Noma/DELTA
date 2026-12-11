import React from 'react';

export const StageIntro: React.FC<{ subtitle: string }> = ({ subtitle }) => (
  <p className="text-xs text-storm-200 leading-snug px-0.5">
    {subtitle}
  </p>
);
