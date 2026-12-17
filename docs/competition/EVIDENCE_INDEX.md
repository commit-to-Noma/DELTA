# DELTA: Evidence Index (Updated 2026-12-15)

One-page proof map for judges, auditors, and release verification. Code baseline: **v8.117.0** (`development` environment).

| Claim | Evidence | Status |
| --- | --- | --- |
| Public repository | `gh repo view commit-to-Noma/DELTA` -> `visibility: PUBLIC`; `README.md`, `docs/PRIVACY.md`, and `manifest.yml` on `main` | ✅ Verified |
| Competition tracks | Primary: **Apps for Specialized Industries** (Hospital Healthcare Operations, Campus Facilities & Municipal Emergency Management) · 4 Bonus Tracks: **Best Rovo Agents**, **Best App with Atlassian MCP**, **Best Teamwork Graph Integration**, **Best Marketplace Published App** | ✅ Aligned |
| Code & test gates | `npm run lint` clean · `npx vitest run --maxWorkers=1` **376/376 tests (36 files)** · `npm run build` clean · `npm run verify:mcp` (8 actions) · `forge lint` `"No issues found."` | ✅ Verified at `v8.117.0` |
| 32-combo 2D solver sweep | Swept all 4 storm profiles x 8 blockage combos x 4 plans (128 evaluations): **0** Step 1<->Step 2 parity mismatches, **0** `avoided > baseline` errors. Golden Demo (`NOAA 50-Year 104.2 mm` on `25.0 m x 25.0 m` `2.56 km²` grid + 3 blockages + `Plan Custom`): `231,161 -> 184,017 m³` (`+47,144 m³`), `1` corridor (`Longwood Avenue`) & `1` hospital (`Boston Children's Hospital`) cleared, `+3.0 cm` across `~0.25 ha` (`4 grid cells`) | ✅ Verified |
| Official protocols & realism | **USGS 3DEP** elevation + **OpenStreetMap** (`EPSG:26986`), **NOAA Atlas 14** (`104.2 mm` 50-Year preparedness benchmark), `2 MB` Custom Catchment GeoJSON portability, `≥30 cm` screening threshold, **Policy Tolerance** (`0 / 3 / 5 cm`) + `Commander Override`, **FEMA NIMS/ICS Task Forces** (`20` responders across `3` Task Forces) | ✅ Verified in code, Landing Page & README |
| Forge manifest modules | `jira:projectPage`, `jira:issuePanel`, `trigger` (`avi:jira:created:issue`), `jira:workflowValidator`, `rovo:agent` (`DELTA Hydraulic Advisor`, 4 starters), `rovo:skill`, `rovo:mcp` (`DELTA Hydraulic MCP`, 8 `GET` `action` tools), Custom UI `dist` | ✅ Verified in `manifest.yml` |
| Rovo skill & MCP parity | `skills/delta-hydraulic-advisor/SKILL.md` + `mcp/tools.json` verified via `npm run verify:mcp` (`8` actions: `get-simulation-status`, `evaluate-interventions`, `get-decision-record`, `simulate-what-if`, `list-decision-records`, `query-teamwork-graph`, `query-facility-dependencies`, `query-related-context`); auto-chains to `simulate-what-if` when KVS is unseeded | ✅ Verified |
| Forge environments | `development`: `delta-decision-engine` **v8.117.0** (`Runs on Atlassian` eligible) · `production`: `v4.0.0` (awaiting final promotion of `v8.117.0`) | ✅ `development` v8.117.0 live |
| Privacy & `Runs on Atlassian` | `docs/PRIVACY.md` + zero external solver egress (Forge KVS + Atlassian REST/Graph APIs only); `forge deploy -e development` reports `Runs on Atlassian` eligible | ✅ Verified |
| Live Jira Components & Core 6 Dispatch | Live `PLAT` plan-specific Components (`Mobile Pump Crew`, `Flood Barrier Crew`, `Culvert Jetting Crew`), live JQL workload balancing (`maxResults=50`), `(Component Lead · N open)` labels, named `@mention` crews + auto-Watchers, `delta-flood-impact-map.png` native Jira attachment, `Start/Due Date` + `Original Estimate`, `Linked work items` (`Relates`), Confluence playbook default-on + `remotelink`, and interactive ADF `taskList` subtask checklists | ✅ Verified in code & `tests/resolvers/jsmDispatcher.test.ts` |
| Live Workflow Gate (`Done` block/pass) | Verified live on `PLAT-33525` (**BLOCKED**) and `PLAT-33522` (**PASSED**); unit-tested in `tests/resolvers/workflowValidator.test.ts` and `tests/resolvers/pass3-storage-and-strict-gate.test.ts` | ✅ Live-verified |
| Live Rovo `simulate-what-if` | Live-verified on `DELTA Hydraulic Advisor` in `PLAT`: computes real drainage (`77.81 m³`), reports 10-minute screening burst disclosure, never fabricates hospital/vehicle clearance | ✅ Verified |
| YouTube / Devpost / Marketplace | Live YouTube demo published ([Watch Demo](https://youtu.be/vibGFiLO0As)); Shareable Install Link, Marketplace review ticket, and Devpost submission pending | ✅ Video Live |

## Final Pre-Submission Release Checklist
1. Promote `v8.117.0` to `production` (`forge deploy -e production`) and generate the Forge Shareable Install Link.
2. Test the Shareable Install Link on a fresh Atlassian Cloud site (including Rovo auto-chaining to `simulate-what-if`).
3. Live YouTube demo video published: [https://youtu.be/vibGFiLO0As](https://youtu.be/vibGFiLO0As).
4. Submit the Atlassian Marketplace review ticket, replace the two placeholder links in `README.md`, and submit on Devpost.
