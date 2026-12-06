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

let onConfigureRegistered = false;
let activeOnConfigureGetter: (() => string) | null = null;

export const ValidatorConfig: React.FC<{ context: any }> = ({ context }) => {
  const savedConfig = parseWorkflowValidatorConfig(context?.extension?.validatorConfig);
  const [config, setConfig] = useState<ValidatorConfigValue>(savedConfig || initialConfig);
  const configRef = useRef(config);
  const readOnly = context?.extension?.configurationMode === 'view' ||
    context?.extension?.viewMode === 'view' ||
    context?.extension?.isReadOnly === true;

  useEffect(() => {
    configRef.current = config;
    activeOnConfigureGetter = () => JSON.stringify(validateWorkflowValidatorConfig(configRef.current));
  }, [config]);

  useEffect(() => {
    if (readOnly || onConfigureRegistered) return;
    onConfigureRegistered = true;
    activeOnConfigureGetter = () => JSON.stringify(validateWorkflowValidatorConfig(configRef.current));

    const registerWorkflowRules = async () => {
      try {
        const { workflowRules } = await import('@forge/jira-bridge');
        await workflowRules.onConfigure(() =>
          activeOnConfigureGetter
            ? activeOnConfigureGetter()
            : JSON.stringify(validateWorkflowValidatorConfig(configRef.current))
        );
      } catch (error) {
        console.error('[DELTA] Could not register workflow validator configuration', error);
      }
    };

    registerWorkflowRules();
  }, [readOnly]);

  const update = <K extends keyof ValidatorConfigValue>(key: K, value: ValidatorConfigValue[K]) => {
    setConfig((current) => ({ ...current, [key]: value }));
  };

  return (
    <main className="min-h-[320px] max-h-[360px] overflow-y-auto bg-onyx-950 p-3 text-white">
      <section className="mx-auto max-w-xl space-y-2.5 rounded-lg border border-onyx-700 bg-onyx-900 p-3">
        <header>
          <h1 className="text-base font-bold leading-tight">DELTA approval gate</h1>
          <p className="mt-0.5 text-xs text-storm-400">Configure the approver policy for this workflow transition.</p>
        </header>
        <label className="block space-y-0.5 text-xs">
          <span>Required approver project role</span>
          <input
            value={config.commanderRole}
            onChange={(event) => update('commanderRole', event.target.value)}
            disabled={readOnly}
            className="w-full rounded border border-onyx-700 bg-onyx-950 px-2.5 py-1.5 text-xs disabled:opacity-70"
          />
        </label>
        <label className="block space-y-0.5 text-xs">
          <span>Limit this rule to a Jira project (optional)</span>
          <input
            value={config.projectKey}
            onChange={(event) => update('projectKey', event.target.value.toUpperCase())}
            disabled={readOnly}
            maxLength={20}
            pattern="[A-Z][A-Z0-9_]{0,19}"
            placeholder="Blank applies to every project using this workflow"
            className="w-full rounded border border-onyx-700 bg-onyx-950 px-2.5 py-1.5 text-xs disabled:opacity-70"
            aria-label="Target Jira project key"
          />
          <p className="text-[11px] leading-snug text-storm-400">
            Set a project key when this workflow is shared; issues in other projects will bypass this DELTA gate.
          </p>
        </label>
        <label className="flex items-center gap-2 text-xs">
          <input
            type="checkbox"
            checked={config.allowAdminFallback}
            onChange={(event) => update('allowAdminFallback', event.target.checked)}
            disabled={readOnly}
          />
          Allow Jira Administrators as an approver fallback
        </label>
        <label className="block space-y-0.5 text-xs">
          <span>Strictness policy</span>
          <select
            value={config.strictnessPolicy}
            onChange={(event) => update('strictnessPolicy', event.target.value as ValidatorConfigValue['strictnessPolicy'])}
            disabled={readOnly}
            className="w-full rounded border border-onyx-700 bg-onyx-950 px-2.5 py-1.5 text-xs disabled:opacity-70"
          >
            <option value="standard">Standard — approved or dispatched decisions with a signed approver</option>
            <option value="strict">Strict — approved decisions with approver account ID and timestamp</option>
          </select>
        </label>
        {!readOnly && <p className="text-[11px] text-storm-400">Jira saves these settings when you select Add or Update.</p>}
      </section>
    </main>
  );
};
