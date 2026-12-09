# DELTA — Deterministic Flood Decision & Dispatch for Jira

DELTA is a Jira Forge app for exploring flood scenarios, comparing mitigation plans, recording human-approved decisions, and coordinating approved work through Jira. Its primary workflow is **Simulate → Decide → Dispatch**.

DELTA runs a deterministic 2D diffusive-wave hydraulic screening model inside Forge. Project-scoped simulation snapshots, decision records, crew configuration, and work-order state use Forge Key-Value Store (KVS). Solver calculations do not require external solver egress.

> **Scope:** DELTA is a screening and decision-support prototype, not a live flood forecast, field survey, engineering certification, or emergency-response system. The standard simulation flow uses benchmark and synthetic rainfall profiles; it does not ingest live weather, gauge, or field-sensor observations. A human Incident Commander remains responsible for approving decisions and real-world action.

## Find features in the app

Opening **DELTA Engine** from a Jira project shows the overview. Choose **Open Command Center** to enter the three-stage workspace. The Jira issue panel can also deep-link into the app.

| Surface | Where to find it | What it does |
| --- | --- | --- |
| Landing page and overview | Jira project page → **DELTA Engine** | Product overview, workflow entry, readiness, and current project context |
| Catchment and district controls | Header and **Catchment overview & data notes** | Switch Boston Longwood/Cedar Creek, inspect dataset notes, and import a custom catchment |
| **1. Simulate** | Command Center → Simulate | Rainfall profiles, solver playback, map/layers, disruptions, sandbox, and snapshots |
| **2. Decide** | Command Center → Decide | Compare plans, inspect impacts and evidence, and request approval |
| Decision briefing and records | Below the Decide view | Briefing, decision registry, audit details, integrity checks, and exports |
| **3. Dispatch** | Command Center → Dispatch | Review work orders, roster/workload, Jira dispatch, specialist subtasks, and outcomes |
| Jira issue panel | Open DELTA on a Jira issue | Issue-specific risk summary and linked DELTA decision/work-order context |
| Workflow approval validator | Jira workflow transition configuration | Require a qualifying project-bound decision for configured transitions |
| Proactive issue-created trigger | Runs when an issue is created | Optionally comment on a matching flood/drainage issue using the latest saved run |
| Rovo Hydraulic Advisor / MCP | Jira Rovo Chat or configured MCP client | Read authorized project context, evaluations, decisions, and what-if results |
| Governance settings and readiness | Header settings and overview | Configure approval, dispatch, trigger, and optional Confluence settings; inspect readiness |

## 1. Simulate

- **Rainfall profiles:** Select the NOAA Atlas 14 Boston Logan regional benchmark or one of the synthetic exploratory stress profiles. These are scenario inputs, not live storm observations or localized Longwood design certification.
- **Hydraulic solver:** Run and inspect the deterministic 2D diffusive-wave screening model, solver telemetry, water-balance disclosure, playback, and map layers. Boston Longwood / Muddy River is the primary preloaded `64 × 64` grid, approximately `25.2 m × 34.0 m` per cell in `EPSG:26986`.
- **Drainage disruptions:** Toggle modeled Brookline culvert blockage, Fenway channel choke, or Longwood sump-loss scenarios. DELTA compares the selected scenario with its nominal configuration and reports modeled drainage, depth, road, and facility-screening changes. These are hypothetical model inputs, not observations that a real asset is blocked.
- **Map inspection:** Explore water, flow vectors, roads, drainage assets, facilities, work orders, and other available layers. Inspect grid cells and mapped assets.
- **Auto-Suggest Placement:** Run the deterministic placement suggestion and inspect its modeled result. Suggestions are screening outputs only—not field-verified placement, operational optimization, or a dispatched crew plan.
- **Click-Anywhere Sandbox:** Add hypothetical pump, barrier, or blockage actions to a grid cell; adjust rainfall/strength; inspect the modeled comparison; undo/remove actions; or clear/reset the sandbox. These are simplified solver representations, not detailed equipment or field constraints.
- **Districts and custom data:** Switch to the simplified Cedar Creek `8 × 8` demonstration grid or import custom JSON/GeoJSON catchment data (up to 2 MB). A custom grid does not automatically have the same Boston asset inventory or coverage.
- **Save Snapshot:** Persist a simulation snapshot in project-scoped Forge KVS for downstream issue-panel, trigger, and Rovo context.

The interface label **Live Solver Progression** refers to playback of a configured simulation profile; it does not mean DELTA is receiving live weather or sensor data.

## 2. Decide

- Evaluate the candidate plans—Baseline, **Plan Alpha** (Modular Flood Barriers), **Plan Beta** (Mobile Suction Pump), and **Plan Gamma** (Culvert Hydro-Jetting)—against the active scenario.
- Compare rankings, rationale, trade-offs, hydraulic impacts, road and facility screening, thresholds, and limitations. Candidate plans are evaluated against the same active storm and disruption inputs for comparison.
- Inspect comparisons with available map modes, including side-by-side, curtain/wipe, and signed-difference views.
- Review the selected plan, rationale, scenario binding, authorizing user, and optional Confluence audit publication before approval. The backend checks submitted metrics against the stored evaluation for the scenario hash and physical/water-balance bounds.
- Approval is a governance action: an authorized Incident Commander records the decision and prepares dispatchable work. DELTA does not autonomously approve a plan.

## Decision briefing, records, audit, and export

The briefing and registry are available below the Decide view. They include executive/hazard context, intervention details, stress comparisons, governance binding, limitations, decision records, and audit evidence. Depending on the record, users can inspect scenario hashes and approval provenance, verify scenario integrity, copy/download Markdown, or download an HTML report.

The registry reads project-scoped Forge KVS records. **WRITE TEST DECISION (DEC-TEST-0001)** is a persistence test control: it writes data and should only be used in an isolated test installation.

Decision records use application-level KVS storage and SHA-256 scenario hashes. They are not a cryptographic ledger. The backend validates submitted decision metrics against stored evaluation data and physical/water-balance bounds; recording a decision does not rerun the PDE solver.

## 3. Dispatch

- Filter and search work orders by stage, ID, plan, site, or linked Jira issue. Example templates are not live tickets.
- Inspect targets, coordinates, provenance, supporting simulation evidence, adverse-consequence warnings, and solver-abstraction notices. Use **Locate on Map** to return to the associated plan/cell.
- Configure the multi-agency roster and specialties in DELTA; Jira-assignable users and open-ticket workload inform dispatch recommendations.
- **Dispatch is explicitly initiated by a user after approval.** Clicking **DISPATCH LIVE JIRA ISSUE** creates a Jira parent work order, assigns the selected lead specialist when available, and creates assigned Jira Subtasks for selected specialists when the project supports subtasks. Subtasks can include a role brief, tools, deployment location, and timing/priority.
- Dispatch uses Jira search-before-create reconciliation and `operationId` idempotency safeguards, and reports when Jira cannot create a subtask. The created Jira work order is linked back to DELTA.
- Use **Log Mission Outcome (After-Action Review)** on a linked work order to record predicted/observed depth, deployment timing, effectiveness, and crew feedback.

Approval prepares a work order; it does **not** dispatch automatically. DELTA currently includes roster configuration and workload views, while the actual ticket assignment and work tracking occur in Jira.

## Jira integrations

- **Issue panel (`jira:issuePanel`):** Shows a project/catchment risk summary and linked decision or work-order context, with a deep link back to DELTA. Test it on an actual Jira issue.
- **Workflow validator (`jira:workflowValidator`):** Can block configured transitions unless an approved decision is linked to the issue and bound to the correct project. It checks decision status and human approval; strictness, project scope, and administrator fallback are configurable. Attach it only to intended transitions and test with a demo workflow.
- **Proactive trigger (`jira:issueCreated`):** Can post one deduplicated DELTA risk-summary comment on a matching flood/drainage issue. It uses the latest stored run or reports that no run exists. The Governance Settings toggle controls the trigger.
- **Governance settings/readiness:** Inspect approval role, dispatch issue type, optional Confluence space, trigger setting, readiness checks, and sample-incident option. Saving settings or creating a sample incident changes stored data.

## Rovo Hydraulic Advisor and MCP

The DELTA Hydraulic Advisor exposes these eight read actions through Rovo/MCP:

1. `get-simulation-status` — current stored model/run status and active disruptions.
2. `evaluate-interventions` — candidate plan results for the active scenario.
3. `get-decision-record` — retrieve a decision by ID.
4. `simulate-what-if` — run a parameterized rainfall-scale and Brookline-blockage scenario as a 10-minute peak-intensity screening burst, not a full storm.
5. `list-decision-records` — list available decision records.
6. `query-teamwork-graph` — query authorized Jira project and spatial/context nodes.
7. `query-facility-dependencies` — retrieve a facility's drainage dependencies.
8. `query-related-context` — retrieve available related Jira/Confluence context.

Read actions require authorized Jira project context and are scoped to that project. A what-if action computes a configured screening scenario; it does not approve or dispatch. What-if results are not proof of hospital access, road passability, or emergency-vehicle clearance. Teamwork Graph or Confluence context can be unavailable; report unavailable data rather than inventing results.

See [`mcp/SKILL.md`](mcp/SKILL.md) and [`mcp/tools.json`](mcp/tools.json) for the action instructions and schemas.

## Modeling scope and important limitations

- **No live event feed:** The standard simulation workflow does not ingest current weather, radar, rain gauges, IoT water levels, or field-reported blockage state. The NOAA Atlas 14 point-precipitation benchmark is for Boston Logan (Station 19-0770), about 3 km northeast of Longwood; synthetic stress profiles are exploratory inputs, not official localized engineering storms.
- **Screening-only outputs:** Modeled water depth, drainage, road thresholds, and hospital-access summaries are not real-time passability data or safety certification. The current visible facility screening is focused on medical campuses and is not a comprehensive inventory of every critical facility.
- **Simplified hydraulics:** The anisotropic grid is approximately `25.2 m × 34.0 m`. The Brookline culvert is modeled as an unrouted point sink with heuristic capacity, not a field-verified conveyance curve.
- **Placement and sandbox:** Auto-suggested or sandbox placements do not account for all real-world access, crew, equipment, permitting, or deployment constraints. Treat them as model experiments, not operational instructions.
- **Catchment coverage:** Boston Longwood is the reference dataset. Cedar Creek is a simplified `8 × 8` demonstration grid with less asset coverage. Imported grids may not include Boston-style facilities, roads, or drainage assets.
- **Decision integrity:** Decision records are application-level Forge KVS records with scenario hashes and validation checks, not a cryptographic ledger or independent solver rerun.
- **External context:** Teamwork Graph, Jira, and optional Confluence features depend on tenant configuration, permissions, and service availability. Local or standalone UI fallbacks do not prove that a live Forge integration succeeded.
- **Side effects:** Snapshot/decision writes, roster edits, Jira dispatch and subtasks, issue-created comments, workflow transitions, after-action records, and optional Confluence publication can persist data or affect other users.

## Safe test order

Use a dedicated Jira development/demo project for anything that writes data. Start with read-only checks and deliberately proceed to persistence or Jira side effects.

| Phase | Check | Writes or external effects? |
| --- | --- | --- |
| 0. Overview | Navigate the landing page, overview, settings, and readiness states | Navigation is read-only; saving settings or creating a sample incident writes data |
| 1. Catchment | Expand data notes; switch Boston/Cedar Creek; test valid/invalid custom JSON and GeoJSON imports | Switching/importing changes app state; verify imported coverage before relying on it |
| 2. Simulate | Run profiles; inspect map/layers/assets; test playback, disruptions, sandbox, reset, and disclosures | Most exploration is transient; **Save Snapshot** persists a Forge record |
| 3. Decide | Compare plans, map modes, evidence, and stale-result handling | Comparison is read-only; **Approve Decision** writes a decision and prepares work |
| 4. Records | Inspect briefing, registry, exports, and integrity checks | Viewing/exporting is generally read-only; **WRITE TEST DECISION** writes Forge KVS |
| 5. Dispatch | Inspect templates/cards, filters, map location, roster, and task details | Roster/task/outcome changes persist; live dispatch creates Jira parent/subtask issues |
| 6. Jira panel/trigger | Inspect a panel on an actual issue; test no-run and linked-record states | Linking can write; creating a matching issue may post a Jira comment |
| 7. Workflow gate | Test pass/block, wrong project/role/status, and strict approval requirements | Rule configuration and transitions affect Jira; use a throwaway issue and demo workflow |
| 8. Rovo/MCP | Test all eight actions, units, project scoping, unavailable-source messaging, and what-if caveats | Reads and what-if calculations do not approve or dispatch; verify authorization/configuration |

At each phase, note layout/spacing, contrast, legibility, keyboard focus, loading/empty/error states, responsive overflow, and whether labels distinguish **example**, **derived**, **assumption**, and **live** data.

## Install and configure a test installation

Use the install URL generated for your app and target site in the Atlassian developer console. Do not copy a signed, site-specific install URL into public documentation.

```bash
npm install
npm run build
forge deploy -e development
forge install --site <your-site>.atlassian.net --product jira
```

In the Jira project where you will test:

1. Assign authorized commanders to the configured **Incident Commanders** project role, or configure the intended approval policy in DELTA settings.
2. Attach **DELTA Decision Record Approval Gate** only to intended workflow transitions. Configure project scope, approver role, strictness, and any allowed administrator fallback.
3. Enable **DELTA Hydraulic Advisor** for the relevant Jira user group in Atlassian administration.
4. If testing MCP clients, enable the app's MCP tool exposure in connected-app settings.
5. Use a demo issue/project for approval, dispatch, issue-created trigger, roster changes, and workflow transitions.

A shared workflow should be explicitly scoped to the intended project. The validator can block transitions when configuration is missing or a qualifying issue-bound human decision cannot be found.

## Development and verification

```bash
npm run dev
npm run lint
npm test
npm run build
npm run verify:mcp
forge lint
```

`npm run verify:mcp` checks declared Rovo/MCP action parity and schemas. Tests cover simulation and catchment data, intervention/decision workflows, dispatch and roster behavior, Jira integrations, Rovo project scoping, and UI/performance cases. Automated tests do not replace visual review in Jira or prove that a particular Forge installation, Jira permission, Rovo agent, or external integration is configured correctly.

Review [`PRIVACY.md`](PRIVACY.md) for the app's data handling and [`manifest.yml`](manifest.yml) for declared Forge permissions and modules.

## Architecture at a glance

```mermaid
flowchart LR
  UI[Jira project page and issue panel] --> F[Forge resolver]
  F --> S[Hydraulic solver and intervention engine]
  F --> K[(Forge KVS: snapshots, decisions, roster, work orders)]
  F --> J[Jira: roles, parent issues, specialist subtasks]
  F --> T[Teamwork Graph and related context]
  F --> C[Optional Confluence audit publication]
  R[Rovo agent and MCP actions] --> F
  W[Jira workflow validator] --> K
  I[Jira issue-created trigger] --> J
```

Useful implementation entry points: [`src/App.tsx`](src/App.tsx), [`src/components/shell/AppShell.tsx`](src/components/shell/AppShell.tsx), [`src/context/IncidentWorkspaceContext.tsx`](src/context/IncidentWorkspaceContext.tsx), [`src/components/shell/views/FloodSimulationView.tsx`](src/components/shell/views/FloodSimulationView.tsx), [`src/components/shell/views/InterventionsView.tsx`](src/components/shell/views/InterventionsView.tsx), [`src/components/shell/views/DecisionBriefingView.tsx`](src/components/shell/views/DecisionBriefingView.tsx), [`src/components/shell/views/OperationalTicketsView.tsx`](src/components/shell/views/OperationalTicketsView.tsx), and [`src/resolvers/index.js`](src/resolvers/index.js).
