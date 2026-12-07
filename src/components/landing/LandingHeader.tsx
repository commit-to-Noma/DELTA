import React, { useEffect, useRef, useState } from 'react';
import { DeltaLogo } from '../common/DeltaLogo';
import { ArrowRight } from 'lucide-react';

interface LandingHeaderProps {
  onEnterApp: () => void;
}

const NAV_ITEMS = [
  { id: 'problem', label: '01// PROBLEM' },
  { id: 'features', label: '02// WORKBENCH' },
  { id: 'workflow', label: '03// ENGINE' },
  { id: 'technologies', label: '04// ARCHITECTURE' },
] as const;

export const LandingHeader: React.FC<LandingHeaderProps> = ({ onEnterApp }) => {
  const [activeSectionId, setActiveSectionId] = useState<string | null>(null);
  const [scrollProgress, setScrollProgress] = useState<number>(0);
  const [indicator, setIndicator] = useState<{ left: number; width: number; visible: boolean }>({
    left: 0,
    width: 0,
    visible: false,
  });

  const navRef = useRef<HTMLElement | null>(null);
  const linkRefs = useRef<Record<string, HTMLAnchorElement | null>>({});

  useEffect(() => {
    const updateScrollState = () => {
      const docEl = document.documentElement;
      const scrollTop = window.scrollY || docEl.scrollTop || 0;
      const maxScroll = Math.max(1, docEl.scrollHeight - window.innerHeight);
      setScrollProgress(Math.min(1, Math.max(0, scrollTop / maxScroll)));

      const firstEl = document.getElementById(NAV_ITEMS[0].id);
      if (scrollTop < 160 && firstEl && firstEl.getBoundingClientRect().top > window.innerHeight * 0.45) {
        setActiveSectionId(null);
        return;
      }

      if (scrollTop + window.innerHeight >= docEl.scrollHeight - 40) {
        setActiveSectionId(NAV_ITEMS[NAV_ITEMS.length - 1].id);
        return;
      }

      const thresholdY = window.innerHeight * 0.35;
      let current: string | null = null;
      for (const item of NAV_ITEMS) {
        const el = document.getElementById(item.id);
        if (!el) continue;
        if (el.getBoundingClientRect().top <= thresholdY) {
          current = item.id;
        }
      }
      setActiveSectionId(current);
    };

    let rafId: number | null = null;
    const onScroll = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        updateScrollState();
      });
    };

    const observer = new IntersectionObserver(
      () => {
        updateScrollState();
      },
      { rootMargin: '-25% 0px -55% 0px', threshold: [0, 0.15, 0.4] }
    );

    for (const item of NAV_ITEMS) {
      const el = document.getElementById(item.id);
      if (el) observer.observe(el);
    }

    updateScrollState();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });

    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, []);

  useEffect(() => {
    const syncIndicator = () => {
      if (!activeSectionId) {
        setIndicator((prev) => (prev.visible ? { ...prev, visible: false } : prev));
        return;
      }
      const el = linkRefs.current[activeSectionId];
      if (!el) return;
      setIndicator({
        left: el.offsetLeft,
        width: el.offsetWidth,
        visible: true,
      });
    };

    syncIndicator();
    window.addEventListener('resize', syncIndicator, { passive: true });
    return () => window.removeEventListener('resize', syncIndicator);
  }, [activeSectionId]);

  return (
    <header className="sticky top-0 z-50 bg-onyx-950/90 backdrop-blur-md border-b border-onyx-800/80">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
        {/* Brand */}
        <DeltaLogo size="md" />

        {/* Tactical Nav Links with Sliding Active Indicator */}
        <nav ref={navRef} className="relative hidden md:flex items-center gap-1 font-mono text-xs text-storm-300">
          {/* Sliding active highlight pill + bottom safety-orange bar */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-0 bottom-0 rounded bg-onyx-850/90 border border-onyx-700/70 transition-all duration-300 ease-out"
            style={{
              transform: `translateX(${indicator.left}px)`,
              width: `${indicator.width}px`,
              opacity: indicator.visible ? 1 : 0,
            }}
          >
            <span className="absolute left-2 right-2 -bottom-[1px] h-[2px] rounded-full bg-safety-orange shadow-[0_0_8px_rgba(255,94,30,0.75)]" />
          </div>

          {NAV_ITEMS.map((item) => {
            const isActive = activeSectionId === item.id;
            return (
              <a
                key={item.id}
                ref={(el) => {
                  linkRefs.current[item.id] = el;
                }}
                href={`#${item.id}`}
                onClick={() => setActiveSectionId(item.id)}
                aria-current={isActive ? 'location' : undefined}
                className={`relative z-10 px-3 py-1.5 rounded transition-colors duration-200 ${
                  isActive
                    ? 'text-safety-orange font-semibold'
                    : 'text-storm-300 hover:text-storm-100 hover:bg-onyx-850/50'
                }`}
              >
                {item.label}
              </a>
            );
          })}
        </nav>

        {/* Action Controls */}
        <div className="flex items-center gap-3">
          <button
            onClick={onEnterApp}
            className="flex items-center gap-2 bg-safety-orange hover:bg-safety-hover text-white text-xs font-mono font-semibold px-4 py-2 rounded shadow-tactical transition-all duration-150 border border-safety-dark active:scale-95"
          >
            <span>Open Command Center</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Subtle Scroll Reading Progress Bar */}
      <div
        aria-hidden="true"
        className="h-[2px] w-full bg-safety-orange/85 origin-left transition-transform duration-75 ease-out"
        style={{ transform: `scaleX(${scrollProgress})` }}
      />
    </header>
  );
};
