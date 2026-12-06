import React, { useState, useEffect } from 'react';
import { getContextSafe } from './services/forgeBridge';
import { AppShell } from './components/shell/AppShell';
import { IssuePanel } from './components/jira/IssuePanel';

const LandingPage = React.lazy(() =>
  import('./components/landing/LandingPage').then(({ LandingPage }) => ({ default: LandingPage }))
);
const ValidatorConfig = React.lazy(() =>
  import('./components/jira/ValidatorConfig').then(({ ValidatorConfig }) => ({ default: ValidatorConfig }))
);

export const App: React.FC = () => {
  // Check URL parameter: default to operational application shell for Forge integration,
  // allow ?view=landing for inspecting the landing page, and ?view=panel for Jira issue panel
  const initialMode = typeof window !== 'undefined'
    ? window.location.search.includes('view=landing')
      ? 'landing'
      : window.location.search.includes('view=panel')
      ? 'panel'
      : 'app'
    : 'app';

  const [currentMode, setCurrentMode] = useState<'landing' | 'app' | 'panel' | 'validator'>(initialMode);
  const [activeIssueKey, setActiveIssueKey] = useState<string>('');
  const [activeProjectKey, setActiveProjectKey] = useState<string>('');
  const [activeEnvId, setActiveEnvId] = useState<string>('');
  const [validatorContext, setValidatorContext] = useState<any>(null);
  const rootMinHeight =
    currentMode === 'app'
      ? 'min-h-[840px]'
      : currentMode === 'panel' || currentMode === 'validator'
        ? 'min-h-[360px]'
        : 'min-h-screen';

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
      }
    }
    checkForgeContext();
  }, []);

  const handleOpenFullApp = async () => {
    const projectKey = activeProjectKey || (activeIssueKey ? activeIssueKey.split('-')[0] : '');
    const targetPath = projectKey
      ? `/jira/software/projects/${projectKey}/apps/7c4b604a-2340-4df7-8c0a-8fd8e44b7a12/${activeEnvId || '2c4069ce-940e-4b66-a3a8-cc9841d69d60'}`
      : '/jira/your-work';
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
      {currentMode === 'validator' ? (
        <React.Suspense fallback={<div className="min-h-[360px] p-5 text-storm-400" role="status">Loading approval gate...</div>}>
          <ValidatorConfig context={validatorContext} />
        </React.Suspense>
      ) : currentMode === 'panel' ? (
        <div className="max-w-4xl mx-auto">
          <IssuePanel initialIssueKey={activeIssueKey} onOpenFullApp={handleOpenFullApp} />
        </div>
      ) : currentMode === 'landing' ? (
        <React.Suspense fallback={null}>
          <LandingPage onEnterApp={() => setCurrentMode('app')} />
        </React.Suspense>
      ) : (
        <AppShell onExitToLanding={() => setCurrentMode('landing')} />
      )}
    </div>
  );
};

export default App;
