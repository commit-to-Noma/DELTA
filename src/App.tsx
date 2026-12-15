import React, { useState, useEffect } from 'react';
import { getContextSafe } from './services/forgeBridge';
import { AppShell } from './components/shell/AppShell';
import { IssuePanel } from './components/jira/IssuePanel';
import { DeltaLoadingScreen } from './components/common/DeltaLoadingScreen';

const LandingPage = React.lazy(() =>
  import('./components/landing/LandingPage').then(({ LandingPage }) => ({ default: LandingPage }))
);
const ValidatorConfig = React.lazy(() =>
  import('./components/jira/ValidatorConfig').then(({ ValidatorConfig }) => ({ default: ValidatorConfig }))
);

export const App: React.FC = () => {
  // Default to the landing page for Project Page entry; allow ?view=panel, ?view=app,
  // or a one-shot sessionStorage flag (from Issue Panel deep-linking) to enter directly.
  const initialMode = (() => {
    if (typeof window === 'undefined') return 'landing' as const;
    const search = window.location.search;
    if (search.includes('view=panel')) return 'panel' as const;
    if (search.includes('view=app')) return 'app' as const;
    try {
      if (window.sessionStorage.getItem('delta:openCommandCenter') === '1') {
        window.sessionStorage.removeItem('delta:openCommandCenter');
        return 'app' as const;
      }
    } catch {
      // Ignore storage access errors in restricted iframes
    }
    return 'landing' as const;
  })();

  const [currentMode, setCurrentMode] = useState<'landing' | 'app' | 'panel' | 'validator'>(initialMode);
  const [isResolvingContext, setIsResolvingContext] = useState<boolean>(
    () => typeof window !== 'undefined' && window.self !== window.top && !window.location.search.includes('view=')
  );
  const [activeIssueKey, setActiveIssueKey] = useState<string>('');
  const [activeProjectKey, setActiveProjectKey] = useState<string>('');
  const [activeEnvId, setActiveEnvId] = useState<string>('');
  const [validatorContext, setValidatorContext] = useState<any>(null);
  const rootMinHeight =
    currentMode === 'app'
      ? 'min-h-[840px]'
      : currentMode === 'panel' || currentMode === 'validator'
        ? ''
        : 'min-h-screen';

  useEffect(() => {
    const isEmbeddedPanel = currentMode === 'panel' || currentMode === 'validator';
    document.documentElement.classList.toggle('delta-embedded-panel', isEmbeddedPanel);
    document.body.classList.toggle('delta-embedded-panel', isEmbeddedPanel);
    return () => {
      document.documentElement.classList.remove('delta-embedded-panel');
      document.body.classList.remove('delta-embedded-panel');
    };
  }, [currentMode]);

  useEffect(() => {
    async function checkForgeContext() {
      try {
        const ctx = await getContextSafe();
        if (ctx?.extension?.type === 'jira:issuePanel') {
          setCurrentMode('panel');
          if (ctx.extension.issue?.key) {
            setActiveIssueKey(ctx.extension.issue.key);
          }
          if (ctx.extension.project?.key) {
            setActiveProjectKey(ctx.extension.project.key);
          }
          if (ctx.environmentId) {
            setActiveEnvId(ctx.environmentId);
          }
        } else if (ctx?.extension?.type === 'jira:workflowValidator' ||
                   ctx?.moduleKey === 'delta-decision-record-validator') {
          setValidatorContext(ctx);
          setCurrentMode('validator');
        }
      } catch (e) {
        console.warn('[DELTA] Context check notice:', e);
      } finally {
        setIsResolvingContext(false);
      }
    }
    checkForgeContext();
  }, []);

  const handleOpenFullApp = async () => {
    const projectKey = activeProjectKey || (activeIssueKey ? activeIssueKey.split('-')[0] : '');
    const targetPath = projectKey
      ? `/jira/software/projects/${projectKey}/apps/7c4b604a-2340-4df7-8c0a-8fd8e44b7a12/${activeEnvId || '2c4069ce-940e-4b66-a3a8-cc9841d69d60'}?view=app`
      : '/jira/your-work';
    try {
      window.sessionStorage.setItem('delta:openCommandCenter', '1');
    } catch {
      // Ignore storage access errors in restricted iframes
    }
    try {
      const bridge = await import('@forge/bridge');
      if (bridge?.router?.navigate) {
        await bridge.router.navigate(targetPath);
        return;
      }
      if (bridge?.router?.open) {
        await bridge.router.open(targetPath);
        return;
      }
    } catch {
      // Standalone preview fallback outside Forge iframe
    }
    setCurrentMode('app');
  };

  return (
    <div className={`${rootMinHeight} ${currentMode === 'panel' ? 'bg-transparent' : 'bg-onyx-950'}`}>
      {isResolvingContext ? (
        <DeltaLoadingScreen message="Loading…" />
      ) : currentMode === 'validator' ? (
        <React.Suspense fallback={<DeltaLoadingScreen compact message="Loading approval gate…" />}>
          <ValidatorConfig context={validatorContext} />
        </React.Suspense>
      ) : currentMode === 'panel' ? (
        <div className="w-full">
          <IssuePanel initialIssueKey={activeIssueKey} onOpenFullApp={handleOpenFullApp} />
        </div>
      ) : currentMode === 'landing' ? (
        <React.Suspense fallback={<DeltaLoadingScreen message="Loading…" />}>
          <LandingPage onEnterApp={() => setCurrentMode('app')} />
        </React.Suspense>
      ) : (
        <AppShell onExitToLanding={() => setCurrentMode('landing')} />
      )}
    </div>
  );
};

export default App;
