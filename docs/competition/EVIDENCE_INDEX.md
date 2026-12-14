# DELTA — Evidence Index (Updated 2026-12-12)

One-page proof map for judges, auditors, and release verification. Code baseline: **v8.93.0** (`a578c62` on `main`, `development` environment).

| Claim | Evidence | Status |
| --- | --- | --- |
| Public repository | `gh repo view commit-to-Noma/DELTA` → `visibility: PUBLIC`; `README.md`, `docs/PRIVACY.md`, and `manifest.yml` on `main` | ✅ Verified |
| Competition tracks | Primary: **Apps for Specialized Industries** · Bonus track: **Best Agents — Rovo** | ✅ Aligned |
| Code & test gates | `npm run lint` clean · `npx vitest run --maxWorkers=1` **362/362 tests (35 files)** · `npm run build` clean · `npm run verify:mcp` (8 actions) · `forge lint` `"No issues found."` | ✅ Verified at `v8.92.0`/`v8.93.0` |
| 32-combo 2D solver sweep | Swept all 4 storm profiles × 8 blockage combos × 4 plans (128 evaluations): **0** Step 1↔Step 2 parity mismatches, **0** `avoided > baseline` errors. Golden Demo (`NOAA 50-Year 104.2 mm` on `25.0 m × 25.0 m` `2.56 km²` grid + 3 blockages + `Plan Custom`): `231,161 → 184,017 m³` (`+47,144 m³`), `1` corridor & `1` hospital screening improved, `+3.0 cm` across `~0.25 ha` | ✅ Verified |
| Official protocols & realism | **USGS 3DEP** elevation + **OpenStreetMap** (`EPSG:26986`), **NOAA Atlas 14** (`104.2 mm` 50-Year), `≥30 cm (12 in)` corridor threshold, **Boston Deployable Flood Barrier Guidance** downstream-diversion rule + `Commander Override`, **FEMA NIMS/ICS Task Forces** (`20` responders across `3` Task Forces) | ✅ Verified in code, Landing Page & README |
| Forge manifest modules | `jira:projectPage`, `jira:issuePanel`, `trigger` (`avi:jira:created:issue`), `jira:workflowValidator`, `rovo:agent` (`DELTA Hydraulic Advisor`, 4 starters), `rovo:skill`, `rovo:mcp` (`DELTA Hydraulic MCP`, 8 `GET` `action` tools), Custom UI `dist` | ✅ Verified in `manifest.yml` |
| Rovo skill & MCP parity | `skills/delta-hydraulic-advisor/SKILL.md` + `mcp/tools.json` verified via `npm run verify:mcp` (`8` actions: `get-simulation-status`, `evaluate-interventions`, `get-decision-record`, `simulate-what-if`, `list-decision-records`, `query-teamwork-graph`, `query-facility-dependencies`, `query-related-context`) | ✅ Verified |
| Forge environments | `development`: `delta-decision-engine` **v8.93.0** (`Runs on Atlassian` eligible, `one-atlas-xttm.atlassian.net` `PLAT`/`EO`) · `production`: **untouched** (`v3` on `nomathembancube2005.atlassian.net`, pending explicit promotion) | ✅ `development` v8.93.0 live |
| Privacy & `Runs on Atlassian` | `docs/PRIVACY.md` + zero external solver egress (Forge KVS + Atlassian REST/Graph APIs only); `forge deploy -e development` reports `Runs on Atlassian` eligible | ✅ Verified |
| Live Jira Components & Core 6 Dispatch | Live `PLAT` plan-specific Components (`Mobile Pump Crew`, `Flood Barrier Crew`, `Culvert Jetting Crew`), live JQL workload balancing (`maxResults=50`), named `@mention` crews + auto-Watchers, `Start/Due Date` + `Original Estimate`, `Linked work items` (`Relates`), and interactive ADF `taskList` subtask checklists | ✅ Verified in code & `tests/jsmDispatcher.test.ts` |
| Live Workflow Gate (`Done` block) | Verified live on `PLAT-33510` (`HTTP 400` `DELTA Gate Blocked` when unlinked); unit-tested in `tests/workflowValidator.test.ts` and `tests/pass3-storage-and-strict-gate.test.ts` | ✅ Block live-verified |
| Live Rovo `simulate-what-if` | Live-verified on `DELTA Hydraulic Advisor` in `PLAT`: computes real drainage (`77.81 m³`), reports 10-minute screening burst disclosure, never fabricates hospital/vehicle clearance; `atRiskFacilities` propagated into `saveSimulationSnapshot` | ✅ Verified |
| YouTube / Devpost / Marketplace | Final screen recording + Devpost submission pending | ⏳ Pending user recording |

## Final Pre-Submission Release Checklist
1. Record the 3:45–4:15 demo video using [`docs/competition/VIDEO_SCRIPT.md`](VIDEO_SCRIPT.md) on `one-atlas-xttm.atlassian.net` (`development` v8.93.0).
2. Capture the 8 Devpost gallery screenshots listed in `VIDEO_SCRIPT.md`.
3. Promote to production only when ready: `forge deploy -e production --approve MAJOR_VERSION_RULE` and upgrade `nomathembancube2005.atlassian.net`.
