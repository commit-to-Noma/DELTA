import api, { route } from '@forge/api';
import { getDecision } from './decisionStorage.js';

function hasForgeRuntime() {
  return typeof globalThis !== 'undefined' && (typeof globalThis.__forge_fetch__ === 'function' || typeof globalThis.__forge_local_fetch__ === 'function');
}

function buildAbsoluteConfluenceUrl(webui, baseUrl) {
  if (!webui) return null;
  try {
    const target = new URL(webui, baseUrl);
    if (!/^https?:$/.test(target.protocol)) return null;
    if (target.pathname.startsWith('/wiki/')) return target.href;

    const basePath = baseUrl ? new URL(baseUrl).pathname.replace(/\/$/, '') : '';
    const wikiPrefix = basePath.endsWith('/wiki') ? basePath : '/wiki';
    target.pathname = `${wikiPrefix}${target.pathname.startsWith('/') ? '' : '/'}${target.pathname}`;
    return target.href;
  } catch {
    return null;
  }
}

export function buildAuditStorageHtml(decision) {
  const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const num = (v, d = 3) => (typeof v === 'number' && Number.isFinite(v) ? v.toFixed(d) : '—');
  const b = decision.baselineMetrics || {}; const i = decision.interventionMetrics || {}; const d = decision.differentialMetrics || {};
  const jira = decision.linkedIssueKey ? `<p>Jira issue: <a href="/browse/${esc(decision.linkedIssueKey)}">${esc(decision.linkedIssueKey)}</a></p>` : '';
  return `<h1>DELTA Decision Audit ${esc(decision.decisionId)}</h1><p>Project: ${esc(decision.projectKey || '')}</p><p>Status: ${esc(decision.status)}</p><p>Plan: ${esc(decision.chosenPlan?.name)}</p><p>Incident Commander: ${esc(decision.humanApprover?.displayName)} (${esc(decision.humanApprover?.role)}) · Account ID: ${esc(decision.humanApprover?.accountId)}</p><p>Scenario hash: ${esc(decision.scenarioHash)}</p>${jira}<table><tbody><tr><th>Metric</th><th>Baseline</th><th>Intervention</th><th>Difference</th></tr><tr><td>Surface storage (m³)</td><td>${num(b.currentStorageM3, 1)}</td><td>${num(i.currentStorageM3, 1)}</td><td>${num(d.avoidedSurfaceVolumeM3, 1)}</td></tr><tr><td>Peak depth (m)</td><td>${num(b.maxWaterDepthM)}</td><td>${num(i.maxWaterDepthM)}</td><td>${num(d.peakDepthReductionM)}</td></tr><tr><td>Impassable roads</td><td>${b.impassableRoadCount ?? '—'}</td><td>${i.impassableRoadCount ?? '—'}</td><td>${d.protectedRoadCount ?? '—'}</td></tr></tbody></table><p>Rationale: ${esc(decision.engineeringRationale)}</p>`;
}

async function listSpaces(options) {
  const client = options.customConfluenceClient;
  if (typeof client?.listSpaces === 'function') return await client.listSpaces();
  if (typeof client?.requestConfluence === 'function') {
    const data = await client.requestConfluence('/wiki/api/v2/spaces?limit=5', { method: 'GET' });
    return data?.results || data?.values || [];
  }
  if (hasForgeRuntime()) {
    const resp = await api.asApp().requestConfluence(route`/wiki/api/v2/spaces?limit=5`);
    if (!resp.ok) throw new Error(`Confluence space discovery failed with HTTP ${resp.status}: ${await resp.text()}`);
    const data = await resp.json();
    return data?.results || data?.values || [];
  }
  return null;
}

export async function discoverConfluenceSpaces(options = {}) {
  return await listSpaces(options);
}

async function createPage(body, options, resolvedSpace) {
  const client = options.customConfluenceClient;
  if (typeof client?.requestConfluence === 'function') return await client.requestConfluence('/wiki/rest/api/content', { method: 'POST', body });
  if (typeof client?.createPage === 'function') return await client.createPage(body);
  if (hasForgeRuntime()) {
    // /wiki/rest/api/content was removed by Atlassian (HTTP 410 Gone); v2 pages API requires the numeric spaceId.
    const spaceId = resolvedSpace?.id ?? resolvedSpace?.spaceId;
    if (!spaceId) { const e = new Error('Could not resolve a Confluence space ID for audit export: no Confluence space was found on this site.'); e.code = 'CONFLUENCE_NO_SPACE_AVAILABLE'; throw e; }
    const v2Body = { spaceId: String(spaceId), status: 'current', title: body.title, body: { representation: 'storage', value: body.body.storage.value } };
    const resp = await api.asApp().requestConfluence(route`/wiki/api/v2/pages`, { method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json' }, body: JSON.stringify(v2Body) });
    if (!resp.ok) { const e = new Error(`Confluence API failed with HTTP ${resp.status}: ${await resp.text()}`); e.code = 'CONFLUENCE_API_FAILURE'; throw e; }
    return await resp.json();
  }
  const e = new Error('Confluence audit export requires a Forge runtime with Confluence access. No page was created outside Forge.'); e.code = 'CONFLUENCE_UNAVAILABLE_OUTSIDE_FORGE'; throw e;
}

const spaceKeyOf = (s) => s?.key || s?.spaceKey || null;

/** Opt-in only: callers (UI checkbox, OFF by default) must explicitly invoke this. Space key is optional: a missing/unknown key (e.g. DELTA on a fresh demo site) falls back to the first available space. */
export async function publishAuditToConfluence(payload = {}, options = {}) {
  const { decisionId } = payload;
  if (!decisionId) { const e = new Error('decisionId is required'); e.code = 'MISSING_DECISION_ID'; throw e; }
  const decisionResult = await getDecision(decisionId, options.storageOverride || null);
  if (!decisionResult.success || !decisionResult.data) { const e = new Error(`Decision Record '${decisionId}' was not found`); e.code = 'DECISION_NOT_FOUND'; throw e; }
  const decision = decisionResult.data;

  let resolvedSpaceKey = typeof payload.spaceKey === 'string' && payload.spaceKey.trim() ? payload.spaceKey.trim() : null;
  let resolvedSpace = null;
  let spaceDiscovered = false;
  let spaces = null;
  try { spaces = await listSpaces(options); } catch { spaces = null; }
  if (Array.isArray(spaces) && spaces.length > 0) {
    resolvedSpace = spaces.find(s => spaceKeyOf(s) === resolvedSpaceKey) || spaces[0];
    if (!resolvedSpaceKey || spaceKeyOf(resolvedSpace) !== resolvedSpaceKey) spaceDiscovered = true;
    resolvedSpaceKey = spaceKeyOf(resolvedSpace);
  }
  if (!resolvedSpaceKey) {
    const e = new Error('No Confluence space available for audit export: provide a space key in the approval form, or create a Confluence space on this site first.'); e.code = 'CONFLUENCE_NO_SPACE_AVAILABLE'; throw e;
  }

  const makeBody = (key) => ({ type: 'page', title: `DELTA Decision Audit ${decision.decisionId}`, space: { key }, body: { storage: { value: buildAuditStorageHtml(decision), representation: 'storage' } } });
  let result;
  try {
    result = await createPage(makeBody(resolvedSpaceKey), options, resolvedSpace);
  } catch (err) {
    // Provided/default key may not exist on this site (e.g. DELTA): discover and retry once.
    if (!spaceDiscovered && /404|space/i.test(err.message || '')) {
      let discovered = null;
      try { discovered = await listSpaces(options); } catch { discovered = null; }
      const fallback = Array.isArray(discovered) && discovered.length ? discovered[0] : null;
      const fallbackKey = spaceKeyOf(fallback);
      if (!fallbackKey || fallbackKey === resolvedSpaceKey) throw err;
      result = await createPage(makeBody(fallbackKey), options, fallback);
      resolvedSpaceKey = fallbackKey; resolvedSpace = fallback; spaceDiscovered = true;
    } else throw err;
  }
  if (!result?.id) { const e = new Error('Confluence did not return a created page id. Export cannot be confirmed.'); e.code = 'CONFLUENCE_API_FAILURE'; throw e; }
  const webui = result._links?.webui || null;
  const base = result._links?.base || options.context?.siteUrl || options.context?.site?.url || null;
  const pageUrl = buildAbsoluteConfluenceUrl(webui, base);
  return { success: true, pageId: result.id, pageUrl, links: result._links || null, decisionId, spaceKey: resolvedSpaceKey, spaceDiscovered };
}
