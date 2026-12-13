import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, RefreshCw, Settings, Sparkles } from 'lucide-react';
import { invokeSafe } from '../../services/forgeBridge';

interface SiteReadinessCardProps {
  onCreateSampleIncident?: () => void;
  compact?: boolean;
  onOpenSettings?: () => void;
}

interface SiteReadiness {
  projectKey: string | null;
  commander: { status: string; role: string | null; requiredRole: string | null };
  confluence: { status: string; spaceKey: string | null; spaceName: string | null };
}

export const SiteReadinessCard: React.FC<SiteReadinessCardProps> = ({
  onCreateSampleIncident,
  compact = false,
  onOpenSettings
}) => {
  const [readiness, setReadiness] = useState<SiteReadiness | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await invokeSafe('getSiteReadiness');
      if (!result?.success || !result.commander || !result.confluence) {
        throw new Error(result?.error?.message || 'Live readiness checks are unavailable in this preview.');
      }
      setReadiness(result);
    } catch (reason) {
      setReadiness(null);
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const commanderReady = readiness?.commander.status === 'READY';
  const confluenceReady = readiness?.confluence.status === 'READY';
  const indicator = (ready: boolean) => ready
    ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
    : <AlertTriangle className="w-3.5 h-3.5 text-amber-300" />;

  if (compact) {
    const ready = commanderReady && confluenceReady;
    return (
      <button
        type="button"
        onClick={onOpenSettings}
        disabled={!onOpenSettings}
        className="inline-flex max-w-[220px] items-center gap-1.5 rounded border border-onyx-700 bg-onyx-950 px-2 py-1 text-[10px] text-storm-200 disabled:cursor-default"
        aria-label="Site readiness. Open settings for details."
        title={error || (ready
          ? `Commander: ${readiness?.commander.role}; Confluence: ${readiness?.confluence.spaceKey || 'discovered'}`
          : 'Open settings to review Jira role and Confluence readiness')}
      >
        {loading ? (
          <RefreshCw className="h-3 w-3 animate-spin text-cyan-300" />
        ) : ready ? indicator(true) : indicator(false)}
        <Settings className="h-3 w-3 text-storm-300 shrink-0" />
        <span className="truncate">
          {loading
            ? 'Checking readiness'
            : ready || error
              ? 'Governance Settings'
              : commanderReady
                ? 'Confluence setup needed'
                : 'Commander access needed'}
        </span>
      </button>
    );
  }

  return (
    <section className="rounded border border-onyx-700 bg-onyx-950 p-3 space-y-2" aria-label="Site readiness">
      <div className="flex items-center justify-between">
        <h2 className="text-[11px] font-bold uppercase tracking-wide text-storm-200">Site readiness</h2>
        <button type="button" onClick={() => void refresh()} disabled={loading} className="text-storm-300 hover:text-white disabled:opacity-50" aria-label="Refresh site readiness">
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>
      {loading && <p className="text-[10px] text-storm-300">Checking Jira role and Confluence space…</p>}
      {error && <p className="text-[10px] text-amber-200" role="status">{error}</p>}
      {!loading && readiness && (
        <div className="space-y-2 text-[10px]">
          <div className="flex gap-2">
            {indicator(commanderReady)}
            <div>
              <p className="text-storm-100">Commander role {commanderReady ? `verified: ${readiness.commander.role}` : 'not verified'}</p>
              {!commanderReady && readiness.commander.status === 'ROLE_REQUIRED' && (
                <p className="mt-0.5 text-amber-200">
                  Ask a Jira project administrator to add your account to the {readiness.commander.requiredRole} role
                  {readiness.projectKey ? ` in ${readiness.projectKey}` : ''} (Project settings → People).
                </p>
              )}
              {readiness.commander.status === 'PROJECT_REQUIRED' && <p className="mt-0.5 text-amber-200">Open DELTA from a Jira project to check your role.</p>}
              {readiness.commander.status === 'CHECK_FAILED' && <p className="mt-0.5 text-amber-200">Could not verify Jira role membership. Approval remains server-authorized.</p>}
            </div>
          </div>
          <div className="flex gap-2">
            {indicator(confluenceReady)}
            <p className="text-storm-100">
              {confluenceReady
                ? `Confluence space discovered: ${readiness.confluence.spaceName || readiness.confluence.spaceKey || 'available'}${readiness.confluence.spaceKey ? ` (${readiness.confluence.spaceKey})` : ''}`
                : readiness.confluence.status === 'NO_SPACE'
                  ? 'No Confluence space found; create one or leave audit publishing unchecked.'
                  : readiness.confluence.status === 'CHECK_UNAVAILABLE'
                    ? 'Confluence discovery is unavailable outside Forge.'
                    : 'Confluence space discovery failed; audit publishing may not be available.'}
            </p>
          </div>
          {onCreateSampleIncident && (
            <div className="flex items-center justify-between gap-2 border-t border-onyx-800 pt-2">
              <span className="flex items-center gap-2 text-storm-100">
                <Sparkles className="w-3.5 h-3.5 text-cyan-300" />
                Sample flood incident
              </span>
              <button type="button" onClick={onCreateSampleIncident} className="rounded border border-cyan-700 px-2 py-1 text-cyan-200 hover:bg-cyan-950">
                Create / open
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
