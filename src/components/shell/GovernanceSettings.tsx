import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Settings } from 'lucide-react';
import { invokeSafe } from '../../services/forgeBridge';
import { parseCustomCatchmentPreset } from '../../simulation/customSandbox';
import { SiteReadinessCard } from './SiteReadinessCard';
import sampleCatchmentPreset from '../../data/sampleCatchmentPreset.json';
import { useIncidentWorkspace } from '../../context/IncidentWorkspaceContext';

export const GovernanceSettings: React.FC<{ open: boolean; onClose: () => void }> = ({ open, onClose }) => {
  const { dataset } = useIncidentWorkspace();
  const [form, setForm] = useState({ commanderRole: 'Incident Commanders', dispatchIssueType: 'Task', confluenceSpaceKey: '', proactiveTriggerEnabled: true });
  const [msg, setMsg] = useState('');
  const [catchmentJson, setCatchmentJson] = useState('');
  const [catchmentMessage, setCatchmentMessage] = useState('');
  useEffect(() => {
    if (!open) return;
    let active = true;
    invokeSafe('getGovernanceSettings')
      .then((r: any) => { if (active && r?.data) setForm(current => ({ ...current, ...r.data })); })
      .catch(error => { if (active) setMsg(error instanceof Error ? error.message : String(error)); });
    return () => { active = false; };
  }, [open]);
  if (!open) return null;
  const save = async () => {
    try {
      const r: any = await invokeSafe('saveGovernanceSettings', form);
      setMsg(r?.success ? 'Settings saved.' : r?.error?.message || 'Settings could not be saved.');
    } catch (error) {
      setMsg(error instanceof Error ? error.message : String(error));
    }
  };
  const seed = async () => { setMsg('Creating sample flood incident…'); const r: any = await invokeSafe('createSampleFloodIncident', {}); setMsg(r?.issueKey ? `Sample incident ${r.status === 'EXISTING' ? 'already exists' : 'created'}: ${r.issueKey}. Open it in Jira to see the proactive summary and validator gate.` : (r?.message || 'Could not create sample incident — open DELTA from a Jira project in Forge.')); };
  const validateCatchment = (source = catchmentJson) => {
    if (source.length > 1_000_000) {
      setCatchmentMessage('Import is too large to validate (maximum 1 MB).');
      return;
    }
    try {
      const preset = parseCustomCatchmentPreset(JSON.parse(source));
      setCatchmentMessage(`Validated ${preset.name}: ${preset.nx} × ${preset.ny} cells, ${preset.crs} (${preset.id}).`);
    } catch (error) {
      setCatchmentMessage(error instanceof Error ? error.message : String(error));
    }
  };
  const loadSampleCatchment = () => {
    const source = JSON.stringify(sampleCatchmentPreset, null, 2);
    setCatchmentJson(source);
    validateCatchment(source);
  };
  const importCatchmentFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    if (file.size > 1_000_000) {
      setCatchmentMessage('Import is too large to validate (maximum 1 MB).');
      return;
    }
    try {
      const source = await file.text();
      setCatchmentJson(source);
      validateCatchment(source);
    } catch (error) {
      setCatchmentMessage(error instanceof Error ? error.message : 'Could not read the selected catchment file.');
    }
  };
  return createPortal(<div className="fixed inset-0 z-[9999] flex justify-end" role="dialog" aria-label="Governance settings">
    <div className="absolute inset-0 bg-black/60" onClick={onClose} />
    <div className="relative w-full max-w-sm bg-onyx-900 border-l border-onyx-700 p-4 space-y-3 overflow-y-auto max-h-screen">
      <div className="flex justify-between items-center"><span className="font-mono text-xs font-bold flex items-center gap-2"><Settings className="w-4 h-4 text-safety-orange" />GOVERNANCE SETTINGS</span><button type="button" onClick={onClose} aria-label="Close settings"><X className="w-4 h-4" /></button></div>
      <SiteReadinessCard onCreateSampleIncident={seed} />
      <p className="text-[11px] text-storm-300">Persisted in Forge KVS. Role name is recorded for governance; live authorization still verifies Jira project roles server-side.</p>
      <label className="block text-[11px]">Incident Commander role<input value={form.commanderRole} onChange={e => setForm({ ...form, commanderRole: e.target.value })} className="mt-1 w-full bg-onyx-950 border border-onyx-700 rounded px-2 py-1.5" /></label>
      <label className="block text-[11px]">Default dispatch issue type<input value={form.dispatchIssueType} onChange={e => setForm({ ...form, dispatchIssueType: e.target.value })} className="mt-1 w-full bg-onyx-950 border border-onyx-700 rounded px-2 py-1.5" /></label>
      <label className="block text-[11px]">Confluence space key<input value={form.confluenceSpaceKey} onChange={e => setForm({ ...form, confluenceSpaceKey: e.target.value })} placeholder="e.g. OPS" className="mt-1 w-full bg-onyx-950 border border-onyx-700 rounded px-2 py-1.5" /></label>
      <label className="flex items-center gap-2 text-[11px]"><input type="checkbox" checked={form.proactiveTriggerEnabled} onChange={e => setForm({ ...form, proactiveTriggerEnabled: e.target.checked })} />Proactive flood trigger comments</label>
      <section className="space-y-2 rounded border border-onyx-700 bg-onyx-950 p-3">
        <h2 className="text-[11px] font-bold text-storm-100">Catchment portability</h2>
        <p className="text-[10px] text-storm-300">
          Active reference: {dataset.catchmentName}. The packaged default is Boston Longwood / Muddy River.
        </p>
        <button type="button" onClick={loadSampleCatchment} className="w-full rounded border border-onyx-700 bg-onyx-900 py-1.5 text-[10px] text-storm-200 hover:border-cyan-700">
          Load sample catchment preset
        </button>
        <label className="block text-[10px] text-storm-300">
          Import a custom catchment JSON file
          <input type="file" accept=".json,application/json" onChange={importCatchmentFile} className="mt-1 block w-full text-[10px] text-storm-300" />
        </label>
        <label className="block text-[10px] text-storm-300" htmlFor="catchment-json">Paste custom catchment JSON</label>
        <textarea id="catchment-json" value={catchmentJson} onChange={event => setCatchmentJson(event.target.value)} rows={4} className="w-full resize-y bg-onyx-900 border border-onyx-700 rounded px-2 py-1.5 text-[10px] font-mono" placeholder='{"name":"Sample catchment","crs":"EPSG:4326","nx":1,"ny":1,"dx":25,"dy":25,"elevations":[[1]]}' />
        <button type="button" onClick={() => validateCatchment()} className="w-full rounded border border-cyan-700 bg-cyan-950 py-1.5 text-[10px] text-cyan-200">Validate catchment JSON</button>
        <p className="text-[10px] text-storm-300">Validation is not deployment or solver activation. Run custom grids in the Simulation sandbox.</p>
        {catchmentMessage && <p className="text-[10px] text-cyan-200" role="status">{catchmentMessage}</p>}
      </section>
      <button type="button" onClick={save} className="w-full bg-safety-orange text-white rounded py-2 text-xs font-bold">Save settings</button>
      {msg && <div className="text-[11px] text-cyan-200 bg-onyx-950 rounded p-2" role="status">{msg}</div>}
    </div></div>, document.body);
};
