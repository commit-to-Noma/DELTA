import api, { route } from '@forge/api';

function hasForgeRuntime() {
  return typeof globalThis !== 'undefined' && (typeof globalThis.__forge_fetch__ === 'function' || typeof globalThis.__forge_local_fetch__ === 'function');
}

export function pickIssueType(issueTypes, preferred = 'Task') {
  const names = (Array.isArray(issueTypes) ? issueTypes : [])
    .filter((t) => t && (typeof t === 'string' || typeof t.name === 'string'))
    .map((t) => (typeof t === 'string' ? { name: t, subtask: false } : { name: t.name, subtask: !!t.subtask }));
  if (!names.length) return preferred || 'Task';
  const wanted = [preferred, 'Task', 'Incident', 'Story', 'Bug'].filter(Boolean);
  for (const w of wanted) {
    const hit = names.find((n) => n.name.toLowerCase() === String(w).toLowerCase());
    if (hit) return hit.name;
  }
  const nonSubtask = names.find((n) => !n.subtask);
  return (nonSubtask || names[0]).name;
}

export function pickSubtaskIssueType(issueTypes) {
  const subtasks = (Array.isArray(issueTypes) ? issueTypes : [])
    .filter((t) => t && typeof t.name === 'string' && t.subtask === true);
  if (!subtasks.length) return null;
  for (const w of ['Subtask', 'Sub-task']) {
    const hit = subtasks.find((t) => t.name.toLowerCase() === w.toLowerCase());
    if (hit) return hit.name;
  }
  return subtasks[0].name;
}

export async function resolveIssueTypeName(projectKey, options = {}) {
  const preferred = options.preferred || 'Task';
  if (!projectKey) return preferred;
  try {
    let project = null;
    if (typeof options.customJiraClient?.requestJira === 'function') {
      project = await options.customJiraClient.requestJira(`/rest/api/3/project/${projectKey}`, { method: 'GET', headers: { Accept: 'application/json' } });
    } else if (hasForgeRuntime()) {
      const resp = await api.asApp().requestJira(route`/rest/api/3/project/${projectKey}`);
      if (resp?.ok) project = await resp.json();
    }
    return pickIssueType(project?.issueTypes, preferred);
  } catch {
    return preferred;
  }
}

export async function resolveSubtaskIssueTypeName(projectKey, options = {}) {
  if (!projectKey) return null;
  try {
    let project = null;
    if (typeof options.customJiraClient?.requestJira === 'function') {
      project = await options.customJiraClient.requestJira(`/rest/api/3/project/${projectKey}`, { method: 'GET', headers: { Accept: 'application/json' } });
    } else if (hasForgeRuntime()) {
      const resp = await api.asApp().requestJira(route`/rest/api/3/project/${projectKey}`);
      if (resp?.ok) project = await resp.json();
    }
    return pickSubtaskIssueType(project?.issueTypes);
  } catch {
    return null;
  }
}
