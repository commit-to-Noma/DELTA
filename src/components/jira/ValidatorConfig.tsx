import React, { useEffect, useRef, useState } from 'react';
import { parseWorkflowValidatorConfig, validateWorkflowValidatorConfig } from '../../shared/validatorConfig.js';

type ValidatorConfigValue = {
  commanderRole: string;
  allowAdminFallback: boolean;
  strictnessPolicy: 'standard' | 'strict';
  projectKey: string;
};

const initialConfig: ValidatorConfigValue = {
  commanderRole: 'Incident Commanders',
  allowAdminFallback: false,
  strictnessPolicy: 'standard',
  projectKey: ''
};

export const ValidatorConfig: React.FC<{ context: any }> = ({ context }) => {
  const savedConfig = parseWorkflowValidatorConfig(context?.extension?.validatorConfig);
  const [config, setConfig] = useState<ValidatorConfigValue>(savedConfig || initialConfig);
  const configRef = useRef(config);
  const readOnly = context?.extension?.configurationMode === 'view' ||
    context?.extension?.viewMode === 'view' ||
    context?.extension?.isReadOnly === true;

  useEffect(() => {
    configRef.current = config;
  }, [config]);

  useEffect(() => {
    if (readOnly) return;
    
    let isMounted = true;
    
    const registerWorkflowRules = async () => {
      try {
        const { workflowRules } = await import('@forge/jira-bridge');
        if (isMounted) {
          workflowRules.onConfigure(() => JSON.stringify(validateWorkflowValidatorConfig(configRef.current)))
            .catch((error) => console.error('[DELTA] Could not register workflow validator configuration', error));
        }
      } catch (error) {
        console.warn('[DELTA] Forge bridge not available outside Jira environment:', error);
      }
    };
    
    registerWorkflowRules();
    
    return () => {
      isMounted = false;
    };
  }, [readOnly]);

  const update = <K extends keyof ValidatorConfigValue>(key: K, value: ValidatorConfigValue[K]) => {
    setConfig((current) => ({ ...current, [key]: value }));
  };

  return (
    <main className="min-h-[360px] bg-onyx-950 p-5 text-white">
      <section className="mx-auto max-w-xl space-y-4 rounded-lg border border-onyx-700 bg-onyx-900 p-5">
        <header>
          <h1 className="text-lg font-bold">DELTA approval gate</h1>
          <p className="mt-1 text-sm text-storm-400">Configure the approver policy for this workflow transition.</p>
        </header>
        <label className="block space-y-1 text-sm">
          <span>Required approver project role</span>
          <input
            value={config.commanderRole}
            onChange={(event) => update('commanderRole', event.target.value)}
            disabled={readOnly}
            className="w-full rounded border border-onyx-700 bg-onyx-950 px-3 py-2 disabled:opacity-70"
          />
        </label>
        <label className="block space-y-1 text-sm">
          <span>Limit this rule to a Jira project (optional)</span>
          <input
            value={config.projectKey}
            onChange={(event) => update('projectKey', event.target.value.toUpperCase())}
            disabled={readOnly}
            maxLength={20}
            pattern="[A-Z][A-Z0-9_]{0,19}"
            placeholder="Blank applies to every project using this workflow"
            className="w-full rounded border border-onyx-700 bg-onyx-950 px-3 py-2 disabled:opacity-70"
            aria-label="Target Jira project key"
          />
          <p className="text-xs text-storm-400">
            Set a project key when this workflow is shared; issues in other projects will bypass this DELTA gate.
          </p>
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={config.allowAdminFallback}
            onChange={(event) => update('allowAdminFallback', event.target.checked)}
            disabled={readOnly}
          />
          Allow Jira Administrators as an approver fallback
        </label>
        <label className="block space-y-1 text-sm">
          <span>Strictness policy</span>
          <select
            value={config.strictnessPolicy}
            onChange={(event) => update('strictnessPolicy', event.target.value as ValidatorConfigValue['strictnessPolicy'])}
            disabled={readOnly}
            className="w-full rounded border border-onyx-700 bg-onyx-950 px-3 py-2 disabled:opacity-70"
          >
            <option value="standard">Standard — approved or dispatched decisions with a signed approver</option>
            <option value="strict">Strict — approved decisions with approver account ID and timestamp</option>
          </select>
        </label>
        {!readOnly && <p className="text-xs text-storm-400">Jira saves these settings when you select Add or Update.</p>}
      </section>
    </main>
  );
};
