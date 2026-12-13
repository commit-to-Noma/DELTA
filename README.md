# DELTA — Deterministic Flood Decision & Dispatch for Jira

**DELTA brings deterministic 2D flood physics directly into Jira—so Incident Commanders can test which pump, barrier, or culvert clearance saves hospital access in seconds, prove the math, and enforce human-signed approval gates before any field crew is dispatched.**

DELTA is a Jira Forge app (`Runs on Atlassian` eligible, zero external solver egress) for modeling urban flood scenarios, comparing mitigation plans on an equal footing, recording human-approved decisions, and delegating approved field execution to Jira. Its three-step workflow is **1. Simulate → 2. Decide → 3. Dispatch**.

### Verifiable Proof

| Proof Dimension | Verified Result | How to Verify |
| --- | --- | --- |
| **Static & Type Safety** | `0` errors across frontend + Forge resolvers | `npm run lint` |
| **Step 1 ↔ Step 2 Physics Parity** | 36 test files (`370` tests), 32-combo parity sweep (`0` mismatches) + `0.00%` itemized water-balance conservation error | `npx vitest run` |
| **Rovo & `rovo:mcp` Schema Parity** | All 8 `GET` tools match `manifest.yml`, `mcp/tools.json`, and `SKILL.md` | `npm run verify:mcp` |
| **Live Governance Gate** | `jira:workflowValidator` blocks unlinked transitions (`DELTA Gate Blocked`) and passes only with a project-bound KVS approval | `tests/workflowValidator.test.ts` + Jira `Done` transition |
| **Forge Platform Compliance** | `Runs on Atlassian` eligible, zero external egress, zero `forge lint` errors | `npm run build && forge lint` |

> **Operational Realism & Scientific Scope:** DELTA is a rapid 2D diffusive-wave screening layer—not a replacement for HEC-RAS, a live flood forecast, field survey, or engineering certification. Standard runs use benchmark and synthetic rainfall profiles (no live radar or sensor feeds), and FEMA NIMS/ICS Task Force headcounts & BWSC/PWD/BPD equipment lists are reference-based pre-staging templates requiring Incident Commander verification. A human Incident Commander retains sole authority to approve plans and authorize real-world action.

---

## Find features in the app

Opening **DELTA Engine** from a Jira project opens the **DELTA Landing Page**. Click **Open Command Center →** to enter the three-step workspace (`1. Simulate → 2. Decide → 3. Dispatch`), or click **Explore Engine** to jump to the technical architecture overview. Opening **DELTA Engine** from inside a Jira Issue Panel jumps directly into the Command Center.

| Surface | Where to find it | What it does |
| --- | --- | --- |
| Landing page & overview | Jira project page → **DELTA Engine** | Product overview, workflow entry, and project context |
| Catchment switcher & data notes | Header and **Catchment overview & data notes** | Inspect Boston Longwood dataset notes or import a custom JSON/GeoJSON catchment |
| **1. Simulate** | Command Center → **1. Simulate** | Active incident setup (rainfall profile + modeled drain blockages), 2D solver playback, `LIVE MAP INSPECTOR`, `Auto-Suggest Optimal Placement`, sandbox, and `Save Snapshot` |
| **2. Decide** | Command Center → **2. Decide** | 4-plan comparison (`Plan Alpha`, `Plan Beta`, `Plan Gamma`, `Plan Custom`), aligned comparison maps, Hospital & Road Access Impact table, zero-harm ranking + **Commander Override** approval modal, `Audit, Stress Matrix & Export` tab, and optional Confluence publication |
| **3. Dispatch** | Command Center → **3. Dispatch** | Minimalist Jira Launchpad: native Jira Components, 2–3 role-specific multi-teammate Subtasks with split equipment, `Priority: Highest`, `Due Date: Today`, native ADF Panels/Tables, Confluence playbook link, and `Link existing issue` |
| Jira issue panel | Open **DELTA Flood Mitigation Decision** on a Jira issue | Issue-specific catchment risk summary (with dark-themed preview in the Command Center sidebar) and linked DELTA decision context |
| Workflow approval gate | Jira workflow transition (`jira:workflowValidator`) | Blocks configured transitions (such as `Done`) unless an approved, project-bound DELTA Decision Record is linked in Forge KVS |
| Proactive issue-created trigger | Runs on `avi:jira:created:issue` | Posts one deduplicated risk-summary comment on matching flood/drainage issues using the latest project-scoped saved snapshot |
| **DELTA Hydraulic Advisor** (Rovo / MCP) | Jira Rovo Chat or MCP client | 8 zero-egress `GET` actions including live 10-minute `simulate-what-if`, `evaluate-interventions`, `query-teamwork-graph`, and `query-related-context` |
| Governance settings | Header settings | Configure approval role, dispatch issue type, optional Confluence space, and proactive trigger policy |

---

## 1. Simulate

- **Active Incident Setup:** Choose the **NOAA Atlas 14 50-Year 6-Hour Regional Benchmark** (Boston Logan Station 19-0770, `104.2 mm`) or synthetic exploratory stress profiles, and toggle modeled drain blockages (**Brookline Avenue Culvert**, **Fenway Emerald Necklace Choke Point**, **Longwood Low Basin Sump**). These are scenario inputs for planning comparison, not live weather or field-sensor observations.
- **2D Diffusive-Wave Hydraulic Solver:** Runs deterministically inside Forge on the preloaded Boston Longwood Medical Area / Muddy River `64 × 64` grid (`~25.2 m × 34.0 m` cells in `EPSG:26986`), built from **USGS 3DEP** elevation and **OpenStreetMap** roads, buildings, and hospitals. The **Flood Depth** layer and simulated scenario banner reflect the active storm and blockage state.
- **Right-Side `LIVE MAP INSPECTOR` & Symbology:** Hover over any cell, hospital, drain, or mitigation marker to stream plain-English telemetry into the fixed right-side `LIVE MAP INSPECTOR` without covering the map. At default zoom (`<= 1.5x`), hospital markers render compact codes (`BCH`, `BWH`, `DFCI`, `BIDMC-W`, `BIDMC-E`) so labels never collide with mitigation badges; full hospital names appear in the inspector on hover.
- **Auto-Suggest Optimal Placement & Sandbox:** Run **Auto-Suggest Optimal Placement** to place protective mitigations (Mobile Pump and Flood Barrier) on deepest ponding cells, and toggle **Unmitigated** vs **With Placements** to inspect modeled flood reduction. Use the **Click-Anywhere Sandbox** to test custom placements or import custom JSON/GeoJSON catchments (up to `2 MB`).
- **Save Snapshot:** Persists the project-scoped simulation snapshot—including peak depth, surface storage, active disruptions, and computed `atRiskFacilities`—into Forge KVS for the Jira Issue Panel, proactive trigger, and Rovo.

---

## 2. Decide

- **4-Plan Apples-to-Apples Comparison:** Evaluates **Plan Alpha** (Rapid Deployable Flood Barriers at Francis St), **Plan Beta** (High-Capacity Mobile Pump at Muddy River Retention Invert `[17, 25]`), **Plan Gamma** (Culvert Hydro-Jetting at Brookline Ave `[17, 26]`), and **Plan Custom** (your Step 1 Auto-Suggested / Sandbox mix) over the same 30-minute (`1,800 s`) peak-storm screening window.
- **Aligned Visual Map Modes:** Compare `CURRENT SITUATION (NO ACTION)` against `AFTER [PLAN] (PROJECTED)` using **Side-by-Side**, **Comparison Curtain**, **Swipe Slider**, or **Signed Δh Overlay** (highlighting localized drawdown vs adverse deflection, with a clear note when `Plan Gamma` shows `+0 m³` because Brookline Culvert is not blocked).
- **Hospital & Road Access Impact + Real-World Units:** Always-visible **Hospital & Road Access Impact** screening table using the **≥30 cm (12 in)** impassable-corridor emergency/ambulance safety threshold, plus adverse-deflection readouts translated into real-world units (hectares, `m²`, and approximate street segments).
- **Boston Downstream-Diversion Rule & Commander Override:** Following **Boston Deployable Flood Barrier Guidance**, every barrier or pump plan is checked for offsite/downstream water diversion—ranking zero-harm plans first in **Plan Ranking Breakdown**. Selecting a non-#1 plan triggers an explicit **Commander Override** banner inside the **Approve Decision & Record It** modal, requiring documented engineering rationale before recording.
- **Audit, Stress Matrix & Export + Confluence:** Switch to the **Audit, Stress Matrix & Export** tab for the multi-scenario stress matrix, SHA-256 scenario integrity verification, Markdown/HTML export, and optional **Confluence** audit playbook publication.

---

## 3. Dispatch (Minimalist Jira Launchpad)

Step 3 delegates field coordination, people, equipment, and lifecycle tracking directly to **Jira**:

- **Compact Launchpad Card:** Displays a single-line Plan + Target Site summary, a compact **Jira Dispatch Split** table with total mobilized responder headcount (`18–20+` responders across 3 Task Forces in a severe storm), `Priority: Highest · Due: Today` (surfacing dispatched work in Jira Calendar, Timeline, and Your Work), and one primary CTA (**Dispatch to Jira** → **Open PLAT-XXXXX in Jira ↗**), plus a subtle **Link existing issue** toggle.
- **FEMA NIMS/ICS Task Forces, Native Components & Multi-Role Subtasks:** Under **FEMA NIMS/ICS** span of control, each Jira Subtask assigns **1 Task Force Leader** (native Jira Component Lead) overseeing a **6–7 person** field unit—never 2 lone workers:
  - **BWSC EFS / Water Sector** (`Mobile Pump Crew`, 6 personnel): **FEMA NIMS Type 1–2** trailer-mounted diesel dewatering pumps (`3,000–4,200 GPM`, `8"–10"` cam-lock hoses).
  - **Boston PWD + BPD Traffic Liaison** (`Flood Barrier Crew`, 7 personnel): modular aluminum post-and-plate barriers, water-filled PVC bladders, sandbag seal kits, and BPD road-closure / hospital-corridor clearance.
  - **BWSC Operations** (`Culvert Jetting Crew`, 7 personnel): Vactor vacuum truck, high-pressure hydro-jetting/flusher truck, backhoe, and dump truck.
  Creating a dispatch sets `Priority: Highest` and `Due Date: Today`, formats descriptions with native **ADF Panels and Tables**, attaches the published **Confluence** playbook via Jira `remotelink`, and spawns the role-specific Jira Subtasks assigned to distinct `PLAT` teammates.

---

## Jira & Rovo Extensions

- **Issue Panel (`jira:issuePanel`):** Renders **DELTA Flood Mitigation Decision** on Jira issues with the project's saved simulation snapshot (`Pending Step 2 comparison` until a matching Step 2 run is saved, or the linked decision's avoided volume/depth delta) and a dark-themed sidebar preview inside the Command Center.
- **Workflow Validator (`jira:workflowValidator`):** Enforces **DELTA Decision Record Approval Gate** on configured transitions (e.g., `Done`), returning `DELTA Gate Blocked` unless an approved, project-bound decision record is linked to the issue in Forge KVS.
- **Proactive Trigger (`avi:jira:created:issue`):** Automatically posts one deduplicated DELTA risk-summary comment on newly created flood/drainage issues using the project's saved snapshot.
- **Rovo `DELTA Hydraulic Advisor` & MCP (`rovo:mcp`):** Exposes 8 zero-egress `GET` actions scoped to the authorized Jira project:
  1. `get-simulation-status` — stored run status, active disruptions, and `atRiskFacilities`.
  2. `evaluate-interventions` — candidate plan differentials and rankings for the active scenario.
  3. `get-decision-record` — retrieve a human-approved decision record by ID.
  4. `simulate-what-if` — live 10-minute 2D diffusive-wave screening burst for user-supplied `rainfallScale` and `blockagePercentage` (with explicit screening disclosure; never certifies hospital or vehicle clearance).
  5. `list-decision-records` — list project-scoped decision records.
  6. `query-teamwork-graph` — query live Jira issues alongside spatial infrastructure nodes.
  7. `query-facility-dependencies` — drainage dependencies for a healthcare facility.
  8. `query-related-context` — related Jira and Confluence runbook context when available.

See [`mcp/SKILL.md`](mcp/SKILL.md) and [`mcp/tools.json`](mcp/tools.json) for action schemas and instructions.

---

## Modeling scope and important limitations

- **No live weather or sensor feeds:** Standard runs use the Boston Logan NOAA Atlas 14 benchmark (`Station 19-0770`) and synthetic stress profiles, not live radar, rain gauges, or IoT sensors.
- **Screening-only outputs:** Modeled depth, the **≥30 cm (12 in)** road-access threshold, and hospital access summaries are planning-level approximations, not real-time passability reports or certified emergency-vehicle routing.
- **Simplified culvert physics:** The Boston Longwood grid (`USGS 3DEP` + `OpenStreetMap` in `EPSG:26986`) is `64 × 64` (`~25.2 m × 34.0 m` cells), and the Brookline culvert is modeled as an unrouted point sink with heuristic capacity rather than a field-verified conveyance curve.
- **Application-level audit records:** Decision records use project-scoped Forge KVS with SHA-256 scenario integrity hashes and backend metric validation — not a cryptographic ledger.

---

## Development and verification

```bash
npm install
npm run lint
npm test
npm run build
npm run verify:mcp
forge lint
```

To deploy to Forge `development`:

```bash
forge deploy -e development
forge install --site <your-site>.atlassian.net --product jira
```

Review [`PRIVACY.md`](PRIVACY.md) for data handling and [`manifest.yml`](manifest.yml) for declared Forge modules and scopes.

---

## Architecture at a glance

```mermaid
flowchart LR
  UI["Jira Project Page & Issue Panel (Custom UI)"] --> F["Forge Resolver"]
  F --> S["2D Hydraulic Solver & Plan Engine (Zero-Egress)"]
  F --> K[("Forge KVS: Snapshots, Decisions & Work Orders")]
  F --> J["Jira REST API: Native Components, Parent Issue & Multi-Role Subtasks"]
  F --> C["Confluence Playbook & Audit Page (remotelink)"]
  F --> T["Teamwork Graph & Related Context"]
  R["Rovo DELTA Hydraulic Advisor (8 GET Tools / MCP)"] --> F
  W["Jira Workflow Validator (Approval Gate)"] --> K
  I["Jira Issue-Created Trigger"] --> J
```

Key entry points: [`src/App.tsx`](src/App.tsx), [`src/components/shell/AppShell.tsx`](src/components/shell/AppShell.tsx), [`src/components/shell/views/FloodSimulationView.tsx`](src/components/shell/views/FloodSimulationView.tsx), [`src/components/shell/views/InterventionsView.tsx`](src/components/shell/views/InterventionsView.tsx), [`src/components/shell/views/OperationalTicketsView.tsx`](src/components/shell/views/OperationalTicketsView.tsx), [`src/components/jira/IssuePanel.tsx`](src/components/jira/IssuePanel.tsx), [`src/resolvers/index.js`](src/resolvers/index.js), [`src/resolvers/jsmDispatcher.js`](src/resolvers/jsmDispatcher.js), and [`src/resolvers/crewRoster.js`](src/resolvers/crewRoster.js).
