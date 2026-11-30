# DELTA — Evidence Index (Step 1 Verification, 2026-11-30)

One-page proof map for judges, auditors, and future sessions. Commit `31f050f` on `main`.

| Claim | Evidence | Status |
|---|---|---|
| Public repo | `gh repo view commit-to-Noma/DELTA` → `visibility: PUBLIC`; raw README/PRIVACY/manifest all HTTP 200 | ✅ Verified |
| Category | README: Codegeist 2026, Apps for Specialized Industries | ✅ Verified |
| Code gates | `npm run lint` clean · `npm test` **269/269 (23 files)** · `npm run build` clean · `forge lint` "No issues found" (forge CLI 16.0.0) | ✅ Verified at HEAD |
| Manifest platform | `jira:projectPage`, `jira:issuePanel`, `trigger` (avi:jira:created:issue), `jira:workflowValidator`, `rovo:agent` (4 starters), `rovo:skill`, `rovo:mcp` (7 GET `action` tools), Custom UI `dist` | ✅ Verified in `manifest.yml` |
| Rovo skill | `skills/delta-hydraulic-advisor/SKILL.md`: name=folder, `allowed-tools` = 7 `dependencies.tools`, agent `skills:` attached | ✅ Verified |
| Production install | `forge install list -e production`: nomathembancube2005 Jira+Confluence v3 Up-to-date; dev: one-atlas v5 Up-to-date | ✅ Verified |
| Privacy / RoA | `PRIVACY.md` (Forge KVS only, no egress); production "Runs on Atlassian" eligible | ✅ Verified |
| GitHub About | Description + topics `codegeist-2026`, `atlassian-forge`, `rovo` set via `gh repo edit` | ✅ Done 2026-11-30 |
| TWG live return | Code: `requestTeamworkGraph` (`api.asUser()`, op `delta_TeamworkGraphSearch`, errors parsed, 25-cap, backoff, honest `TWG_UNAVAILABLE`). `forge logs -e development` returned no lines (retention/no recent invocation), so a live return is **not yet re-proven**. No `read:graph:*` scopes added — spike inconclusive, do not add scopes on speculation | ⚠️ Needs one live Rovo call (prep below) |
| External MCP call | Endpoint `https://mcp.atlassian.com/forge/7c4b604a-2340-4df7-8c0a-8fd8e44b7a12`; toggle + `scripts/verify-rovo-mcp.mjs` exist; no recorded external-client call yet | ⚠️ Prep below |
| Gate Block→Pass | Block proven live (HTTP 400, PLAT-33511). Pass after linking approved DEC record not yet recorded | ⚠️ Prep below |
| Confluence audit page | Generated in space `EO` during Golden Journey; visual format not yet inspected this round | ⚠️ Prep below |
| YouTube / Devpost / Marketplace | Not yet created/submitted — only remaining Stage One blockers | ❌ Pending (Step 3) |

## Prep: exact next live steps (user in browser, ~10 min)
1. **TWG spike:** Rovo Chat → DELTA Hydraulic Advisor → "What Jira incidents and Confluence runbooks relate to Brookline Culvert?" Note whether context returns live nodes or `TWG_UNAVAILABLE`; then report back for `forge logs` correlation.
2. **Gate pass:** DELTA Engine → approve a Decision Record linked to `PLAT-33511` → move `PLAT-33511` to Done (must pass; screenshot both block and pass).
3. **Confluence:** open the audit page in space `EO` from the approval result; check summary table, metrics, scenarioHash, Jira link render cleanly.
4. **External MCP:** enable Connected Apps toggle (Admin → Connected Apps → delta-decision-engine → Tools ON), connect Copilot/Claude/Cursor to the endpoint above, call `get-simulation-status`, screenshot the result.
