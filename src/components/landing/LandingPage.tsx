import React, { useEffect } from 'react';
import { LandingHeader } from './LandingHeader';
import { HeroSection } from './HeroSection';
import { ProblemSolutionSection } from './ProblemSolutionSection';
import { InteractiveFeatureWorkbench } from './InteractiveFeatureWorkbench';
import { WorkflowSection } from './WorkflowSection';
import { TechStackSection } from './TechStackSection';
import { MissionVisionFooter } from './MissionVisionFooter';

interface LandingPageProps {
  onEnterApp: () => void;
}

export const LandingPage: React.FC<LandingPageProps> = ({ onEnterApp }) => {
  useEffect(() => {
    const targets = Array.from(document.querySelectorAll<HTMLElement>('[data-reveal]'));
    if (!targets.length) return;

    if (typeof IntersectionObserver === 'undefined') {
      targets.forEach((el) => el.classList.add('delta-reveal-visible'));
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add('delta-reveal-visible');
            observer.unobserve(entry.target);
          }
        }
      },
      { rootMargin: '0px 0px -8% 0px', threshold: 0.08 }
    );

    targets.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  return (
    <div className="min-h-screen bg-onyx-950 text-storm-100 flex flex-col selection:bg-safety-orange selection:text-white">
      <LandingHeader onEnterApp={onEnterApp} />
      <main className="flex-1">
        <HeroSection onEnterApp={onEnterApp} />
        <ProblemSolutionSection />
        <InteractiveFeatureWorkbench />
        <WorkflowSection />
        <TechStackSection />
      </main>
      <MissionVisionFooter onEnterApp={onEnterApp} />
    </div>
  );
};
