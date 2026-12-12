# DELTA — Evidence Index (Updated 2026-12-12)

One-page proof map for judges, auditors, and release verification. Code baseline prior to this docs sync: commit `e68d15b` on `main`.

| Claim | Evidence | Status |
| --- | --- | --- |
| Public repository | `gh repo view commit-to-Noma/DELTA` → `visibility: PUBLIC`; `README.md`, `PRIVACY.md`, and `manifest.yml` on `main` | ✅ Verified |
| Competition tracks | Primary: **Apps for Specialized Industries** · Bonus track: **Best Agents — Rovo** | ✅ Aligned |
| Code & test gates | `npm run lint` clean · `npx vitest run --maxWorkers=1` **362/362 tests (35 files)** · `npm run build` clean · `npm run verify:mcp` (8 actions) · `forge lint` `"No issues found."` | ✅ Verified at `e68d15b` |
| Forge manifest modules | `jira:projectPage`, `jira:issuePanel`, `trigger` (`avi:jira:created:issue`), `jira:workflowValidator`, `rovo:agent` (`DELTA Hydraulic Advisor`, 4 starters), `rovo:skill`, `rovo:mcp` (`DELTA Hydraulic MCP`, 8 `GET` `action` tools), Custom UI `dist` | ✅ Verified in `manifest.yml` |
| Rovo skill & MCP parity | `skills/delta-hydraulic-advisor/SKILL.md` + `mcp/tools.json` verified via `npm run verify:mcp` (`8` actions: `get-simulation-status`, `evaluate-interventions`, `get-decision-record`, `simulate-what-if`, `list-decision-records`, `query-teamwork-graph`, `query-facility-dependencies`, `query-related-context`) | ✅ Verified |
| Forge environments | `development`: `delta-decision-engine` **v8.89.0** (`Runs on Atlassian` eligible, deployed on `one-atlas-xttm.atlassian.net` `PLAT`/`EO`) · `production`: pending final promotion | ✅ `development` v8.89.0 live |
| Privacy & `Runs on Atlassian` | `PRIVACY.md` + zero external solver egress (Forge KVS + Atlassian REST/Graph APIs only); `forge deploy -e development` reports `Runs on Atlassian` eligible | ✅ Verified |
| Live Jira Components & multi-role Subtasks | Live `PLAT` Components configured (`Mobile Pump Crew` → `Nomathemba Ncube`, `Flood Barrier Crew` → `Mitch Davis`, `Culvert Jetting Crew` → `Alana Grant`); `jsmDispatcher.js` + `crewRoster.js` dispatch `Priority: Highest`, `Due Date: Today`, native ADF Panels/Tables, Confluence `remotelink`, and 2–3 role-specific Subtasks (`TEST-NATIVE-03` passing) | ✅ Verified |
| Live Workflow Gate (`Done` block) | Verified live on `PLAT-33510` (`HTTP 400` `DELTA Gate Blocked` when unlinked); unit-tested in `tests/workflowValidator.test.ts` and `tests/pass3-storage-and-strict-gate.test.ts` | ✅ Block live-verified |
| Live Rovo `simulate-what-if` | Live-verified on `DELTA Hydraulic Advisor` in `PLAT`: computes real drainage (`> 0 m³`), reports 10-minute screening burst disclosure, never fabricates hospital/vehicle clearance; `FloodSimulationView.tsx` now propagates `atRiskFacilities` into `saveSimulationSnapshot` | ✅ Verified |
| Confluence audit playbook | Optional `Publish audit page to Confluence` in Step 2 writes to space `EO` and links back onto the dispatched Jira issue via `remotelink` | ✅ Implemented & tested |
| YouTube / Devpost / Marketplace | Final screen recording + Devpost submission pending | ⏳ Pending user recording |

## Final Pre-Submission Release Checklist
1. Record the 3:45–4:15 demo video using [`docs/competition/VIDEO_SCRIPT.md`](VIDEO_SCRIPT.md) on `one-atlas-xttm.atlassian.net` (`development` v8.89.0).
2. Capture the 8 Devpost gallery screenshots listed in `VIDEO_SCRIPT.md`.
3. Promote to production when ready: `forge deploy -e production --approve MAJOR_VERSION_RULE`.
