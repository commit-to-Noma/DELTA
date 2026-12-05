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

  return (
    <div className={`${rootMinHeight} bg-onyx-950`}>
      {currentMode === 'validator' ? (
        <React.Suspense fallback={<div className="min-h-[360px] p-5 text-storm-400" role="status">Loading approval gate...</div>}>
          <ValidatorConfig context={validatorContext} />
        </React.Suspense>
      ) : currentMode === 'panel' ? (
        <div className="p-4 max-w-4xl mx-auto">
          <IssuePanel initialIssueKey={activeIssueKey} onOpenFullApp={() => setCurrentMode('app')} />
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
