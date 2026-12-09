# DELTA — Flood Decision Support for Jira

DELTA is a Jira Forge app for exploring flood scenarios, comparing mitigation plans, recording human decisions, and preparing Jira work orders. Its main workflow is **Simulate → Decide → Dispatch**. It also includes a contextual Jira issue panel, a configurable workflow validator, a proactive issue-created trigger, an audit/records experience, and the DELTA Hydraulic Advisor for Rovo.

DELTA is a **screening and decision-support prototype**, not an operational flood forecast, field survey, engineering certification, or emergency-response system. A human Incident Commander remains responsible for approvals and any real-world action.

## What is in the app?

Some screens are deliberately nested or contextual. Use this map to find the full product rather than only the three primary steps.

| Surface | Where to find it | Purpose |
| --- | --- | --- |
| DELTA Engine shell | Jira project page → **DELTA Engine** | Main Simulate, Decide, and Dispatch workflow; district and storm selectors; readiness and settings |
| Catchment overview | Expand **Catchment overview & data notes** above the current stage | Dataset context, asset/data notes, and navigation to simulation |
| Simulation sandbox | **1. Simulate** | Storm inputs, map and layers, solver playback, drainage disruptions, custom actions, and custom preset tools |
| Intervention comparison | **2. Decide** | Evaluate and compare candidate plans, inspect impacts and evidence, and request human approval |
| Decision briefing and registry | Expand **Decision records, audit & export** below Decide | Briefing tabs, decision records, audit details, integrity checks, and exports |
| Work-order queue | **3. Dispatch** | Review templates and work orders, stage or link work, inspect crew planning, and record outcomes |
| Jira issue panel | Open the DELTA panel on an issue | Issue-specific saved snapshot, linked decision/work order context, and route back to the full app |
| Workflow rule | Jira project workflow → DELTA Decision Record Approval Gate | Validate issue transitions against a qualifying, project-bound human decision |
| Rovo / MCP | Jira Rovo Chat or configured MCP client | Query model status, evaluations, decisions, facilities, project context, and what-if scenarios |
| Proactive issue trigger | Runs when a Jira issue is created | Optionally comments on flood/drainage-related issues with the latest saved screening status |

### 1. Simulate

- Select a rainfall profile. The current catalogue includes a NOAA Atlas 14 Boston Logan **regional benchmark** and synthetic low, moderate, and high stress profiles. Synthetic scenarios are exploratory inputs, not official design storms.
- Run the 2D hydraulic screening model and explore its map, supported layers, cell/asset inspection, playback controls, and solver telemetry.
- Toggle the Brookline culvert blockage, Fenway channel choke, and Longwood sump-loss scenarios. The view compares disrupted and nominal results and reports drainage loss, depth changes, and road/hospital screening changes.
- Use the click-anywhere sandbox to try pump, barrier, and blockage actions; adjust its controls, undo/remove actions, clear the sandbox, or reset the Golden Journey.
- Open the solver/mass-balance disclosure and inspect custom preset/catchment tools.
- Save a simulation snapshot when you intentionally want to exercise the persistent Forge snapshot and issue-panel flow.

### 2. Decide

- Evaluate the candidate mitigation plans against the active storm and disruption inputs.
- Compare plan ranking, rationale, trade-offs, impact metrics, road and facility screening, threshold timing, and limitations.
- Inspect the map in the available comparison modes, including side-by-side, curtain/wipe, and signed-difference views.
- Open the approval flow to review the selected plan, rationale, authorizing user, scenario binding, and optional Confluence audit publication.
- Approval is a governance write: it records a decision and prepares operational work. It is not an automatic AI approval.

### Decision briefing, records, audit, and export

This feature is nested below the Decide view and is collapsed until opened. Its tabs and disclosures cover executive/hazard context, intervention details, decision records, stress comparisons, governance binding, limitations, and raw audit evidence. Depending on the available record, users can inspect scenario hashes and approval provenance, verify scenario integrity, copy or download Markdown, and download an HTML report.

The decision registry reads live Forge KVS records. A **WRITE TEST DECISION (DEC-TEST-0001)** control is also present for persistence testing; it writes data and should only be used in an isolated test installation.

### 3. Dispatch

- Filter and search work orders by stage, ID, plan, site, or linked issue. Example templates are separate from live operational work.
- Inspect the work-order target, coordinates, provenance classifications, supporting simulation evidence, adverse-consequence warnings, and solver-abstraction notices.
- Review the desk-side checklist and use **Locate on Map** to return to the associated plan/cell.
- Review the multi-agency roster, Jira-assignable users, agency/specialty/duty fields, and displayed workload.
- Stage a work order, bind it to a Jira issue, or create a live Jira issue from an eligible work order.
- On a Jira-linked order, open **Log Mission Outcome (After-Action Review)** to record predicted/observed depth, deployment time, effectiveness, and crew feedback.

Work-order cards may include planning assumptions and example recommendations. A displayed recommendation is not proof of crew assignment, field verification, or task completion.

### Jira integrations

- **Issue panel:** contextual view of saved simulation impact and any linked decision/work order, with navigation back to DELTA. Validate it on an actual issue; the in-app project-page preview may not have issue context.
- **Workflow validator:** blocks configured transitions unless it finds an approved decision linked to the issue and bound to the correct project. It checks status, human approver/role, and—in strict mode—approver identity and approval timestamp. Project scope and administrator fallback are configurable. Attach/configure this rule carefully because it changes Jira workflow behavior.
- **Proactive trigger:** on issue creation, flood-related terms (for example flood, drainage, culvert, stormwater, or Brookline) can trigger a deduplicated DELTA comment. The comment uses the latest stored run or states that no run exists; the Governance Settings toggle can disable it.
- **Governance settings/readiness:** inspect the approver role, dispatch issue type, optional Confluence space, trigger setting, readiness checks, and sample-incident option. Saving settings or creating a sample incident changes stored data.

### Rovo Hydraulic Advisor and MCP actions

The DELTA Hydraulic Advisor is configured as a Jira Rovo agent. Its eight declared actions are:

1. `get-simulation-status` — current stored model/run status and active disruptions.
2. `evaluate-interventions` — candidate plan results for the active scenario.
3. `get-decision-record` — retrieve one decision by ID.
4. `simulate-what-if` — run a parameterized rainfall-scale and Brookline-blockage scenario.
5. `list-decision-records` — list available decision records.
6. `query-teamwork-graph` — project issues and spatial/context nodes.
7. `query-facility-dependencies` — a healthcare facility's drainage dependencies.
8. `query-related-context` — combine project/Teamwork Graph context and best-effort related context, optionally including a facility.

Reads require an authorized Jira project context; the resolver scopes results to the project. What-if runs a solver calculation but does not approve or dispatch. Teamwork Graph and related external context may be unavailable; responses should disclose that instead of presenting invented results. The agent must not be treated as an operational authority.

## Important limitations and known gaps

- **The header's “Import Custom Catchment JSON…” item is currently a no-op.** Separate custom JSON/GeoJSON and validation tools exist in the simulation sandbox/settings, but they do not make that header item a working district importer or turn every custom grid into a fully integrated Boston-style map and asset inventory.
- Boston Longwood is the reference dataset. Cedar Creek is a simplified demonstration grid; its asset coverage is not equivalent to Boston's.
- The rainfall benchmark is regional (Boston Logan), not a localized Longwood frequency curve. Synthetic profiles are not official design storms.
- The solver view discloses an anisotropic grid of approximately **25.2 m × 34.0 m**. In particular, the Brookline culvert is represented as an unrouted point sink with heuristic capacity, not a field-verified conveyance curve.
- Depth, drainage, facility, and road results are model-derived screening outputs. A road threshold is not a real-time passability report; hospital access screening is not certification of building access, road clearance, or emergency-vehicle routes.
- The backend validates submitted decision metrics against stored evaluation data and physical/water-balance bounds; it does not rerun the PDE solver when a decision is recorded. Decision records are application-level Forge KVS records with scenario hashes, **not a cryptographic ledger**.
- Standalone/local-storage fallbacks can help inspect the UI, but they are not proof that live Forge, Jira, Confluence, or Rovo integrations succeeded. Verify integrations in the intended Jira development installation.
- Example work-order templates are not live Jira issues. A real decision and eligible work order are needed to test real dispatch.

## Safe test order

Start with read-only checks and use a dedicated Jira development/demo project for anything that writes data.

| Phase | Check | Writes or external effects? |
| --- | --- | --- |
| 0. Shell and settings | Navigate the three stages; inspect readiness/settings; test desktop/mobile navigation | Opening is read-only; saving settings or creating a sample incident writes data |
| 1. Catchment | Expand overview; switch Boston Longwood/Cedar Creek; inspect custom-import affordances | Switching is app state; custom header import currently does nothing |
| 2. Simulation | Run profiles; inspect map/layers/assets; test playback, sandbox actions, disruptions, reset, disclosures | Scenario exploration is generally transient; **Save Snapshot** persists a Forge snapshot |
| 3. Decision | Compare plans, map modes, evidence, and stale-result handling | Comparison is read-only; **Approve Decision** writes a record and prepares work |
| 4. Records | Inspect nested briefing, registry, exports, and hash verification | Viewing/exporting is generally read-only; **WRITE TEST DECISION** writes Forge KVS |
| 5. Dispatch | Inspect templates/cards, filters, map location, task checklist, roster, after-action flow | Task toggles, stage/bind, roster save, and outcome save persist; live dispatch creates a Jira issue |
| 6. Jira panel/trigger | Inspect a panel on an actual issue; validate no-run and linked-record states | Linking can write; creating a matching issue may post a Jira comment |
| 7. Workflow gate | Test block/pass, wrong project/role/status, and strict signature requirements | Rule configuration and transitions affect Jira; use a throwaway issue and demo workflow |
| 8. Rovo/MCP | Test all eight actions, units, project scoping, unavailable-source messaging, and what-if caveats | Actions are read-oriented; what-if computes a scenario but is not approval/dispatch |

For visual review at each phase, note layout/spacing, contrast, legibility, keyboard focus, loading/empty/error states, responsive overflow, and whether labels distinguish **example**, **derived**, **assumption**, and **live** data.

## Data integrity and governance

- The human Incident Commander is the decision authority. DELTA does not autonomously approve or dispatch.
- Approval and workflow validation use Jira project context and role authorization; configure roles and project scope for the target installation.
- A work order's staged/reviewed state is a desk-side planning state, not field execution or safety certification.
- Live issue creation, proactive comments, roster/decision changes, and audit publication are external or persistent side effects. Test them only where you have permission and expect those records to remain.
- The app is designed for Forge-hosted Jira integration. Review [PRIVACY.md](PRIVACY.md) and [manifest.yml](manifest.yml) for declared permissions and modules.

## Install and configure a test installation

Use the install URL generated for your app and target site in the Atlassian developer console. Do not copy a signed, site-specific install URL into public documentation.

For a local development setup:

```bash
npm install
npm run build
forge deploy
forge install --site <your-site> --product jira
```

In the Jira project where you will test:

1. Add authorized users to the configured Incident Commanders project role (or configure the intended approval policy).
2. Attach **DELTA Decision Record Approval Gate** only to the workflow transitions you intend to protect, then configure project scope, approver role, strictness, and any allowed administrator fallback.
3. Enable the **DELTA Hydraulic Advisor** for the relevant Jira user group in Atlassian administration.
4. If testing MCP clients, enable the app's MCP tool exposure in the connected-app settings.
5. Use a demo issue/project for approval, dispatch, issue-created trigger, roster changes, and workflow transitions.

The workflow validator blocks transitions when its configuration is missing or a qualifying issue-bound human decision cannot be found. A shared workflow should be explicitly scoped to the intended project.

## Development and verification

```bash
npm run dev
npm run lint
npm test
npm run build
npm run verify:mcp
forge lint
```

Feature-focused test files include:

- Simulation/data: `tests/hydraulicSolver.test.ts`, `tests/phase1Map.test.ts`, `tests/disruptionEngine.test.ts`, `tests/bostonDataset.test.ts`, `tests/catchmentSwitching.test.ts`
- Decide/records: `tests/interventionEngine.test.ts`, `tests/decisionRecords.test.ts`, `tests/decisionBriefingWorkflow.test.ts`
- Dispatch: `tests/workOrderWorkflow.test.ts`, `tests/sprintCCrewRoster.test.ts`, `tests/sprintDAfterAction.test.ts`
- Jira/Rovo: `tests/issuePanel.test.ts`, `tests/workflowValidator.test.ts`, `tests/rovoProjectScope.test.ts`, `tests/rovoReadOnlySafety.test.ts`, `tests/rovoAndTeamworkGraph.test.ts`
- Cross-feature/performance: `tests/operationalWorkspaceIntegration.test.ts`, `tests/performance.test.ts`, `tests/uiStressComparison.test.ts`

Automated tests validate code paths; they do not replace visual review in Jira or prove that a particular Forge installation, Jira permission, Rovo agent, or external integration is configured correctly.

## Architecture at a glance

```mermaid
flowchart LR
  UI[Jira project page and issue panel] --> F[Forge resolver]
  F --> S[Hydraulic solver and intervention engine]
  F --> K[(Forge KVS: runs, decisions, work orders)]
  F --> J[Jira: roles, issues, dispatch]
  F --> T[Teamwork Graph and related context]
  F --> C[Optional Confluence audit publication]
  R[Rovo agent and MCP actions] --> F
  W[Jira workflow validator] --> K
  I[Jira issue-created trigger] --> J
```

Useful implementation entry points: [src/App.tsx](src/App.tsx), [src/components/shell/AppShell.tsx](src/components/shell/AppShell.tsx), [src/context/IncidentWorkspaceContext.tsx](src/context/IncidentWorkspaceContext.tsx), [src/components/shell/views/FloodSimulationView.tsx](src/components/shell/views/FloodSimulationView.tsx), [src/components/shell/views/InterventionsView.tsx](src/components/shell/views/InterventionsView.tsx), [src/components/shell/views/DecisionBriefingView.tsx](src/components/shell/views/DecisionBriefingView.tsx), [src/components/shell/views/OperationalTicketsView.tsx](src/components/shell/views/OperationalTicketsView.tsx), and [src/resolvers/index.js](src/resolvers/index.js).
