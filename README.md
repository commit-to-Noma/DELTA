# DELTA — Deterministic Flood Decision & Dispatch for Jira

DELTA helps a municipal Incident Commander answer, during a storm: *which intervention reduces flood risk most, and how do we prove, approve, and dispatch that work in Jira?* It runs a deterministic 2D diffusive-wave hydraulic screening model directly inside Atlassian Forge, compares interventions against an identical baseline storm, records human-approved decisions in Forge Key-Value Store (KVS) with SHA-256 scenario integrity, and turns approved plans into crewed Jira tickets, per-specialist Jira Subtasks, and governed workflow transitions.

**Runs on Atlassian:** 100% Forge-native (`jira:projectPage`, `jira:issuePanel`, `jira:workflowValidator`, `jira:issueCreated` proactive trigger, `rovo:agent`, and `rovo:mcp` tools). Simulation state, decision records, crew rosters, and work orders stay inside your Atlassian tenant's Forge KVS with zero external solver egress.

---

## Core Operational Workflow

Opening **DELTA Engine** from a Jira project lands on the interactive overview; clicking **Open Command Center →** (or clicking **DELTA ENGINE** directly from a Jira Issue Panel) opens the 3-step operational workspace:

### 1. Simulate (`1. Simulate`)
- **2D Diffusive-Wave Screening Solver:** Runs on a `64 × 64` grid (`25.2 m × 34.0 m` cells in the preloaded Boston Longwood / Muddy River catchment; `EPSG:26986`).
- **Drainage Disruptions & Live Replanning:** Toggle modelled drainage inlet blockages or run deterministic **Auto-Suggest Placement** to recompute surface depths immediately.
- **Click-Anywhere Sandbox & Custom Districts:** Test ad-hoc pumps, barriers, or blockages anywhere on the grid, switch to the Cedar Creek 8×8 demonstration grid, or import a custom district via **Import Custom Catchment JSON…** (supports custom JSON and GeoJSON grids up to 2 MB).
- **Save Snapshot:** Persists the latest simulation run into project-scoped Forge KVS so Jira Issue Panels, proactive issue triggers, and Rovo share the same live snapshot.

### 2. Decide (`2. Decide`)
- **Identical-Storm Plan Comparison:** Evaluates Baseline, **Plan Alpha** (Modular Flood Barriers), **Plan Beta** (Mobile Suction Pump), and **Plan Gamma** (Culvert Hydro-Jetting) against the same storm and disruption state, with a **Swipe Slider** for side-by-side depth inspection.
- **Human-Approved Decision Records:** Only an authorized Incident Commander can approve a plan. The backend validates submitted baseline, intervention, and differential metrics against the stored KVS evaluation for the scenario hash and water-balance bounds, then writes an application-level KVS record (`DEC-*`) with SHA-256 integrity.
- **Opt-In Confluence Audit:** Ticking *Publish audit page to Confluence* on approval publishes a structured audit page to the configured or auto-discovered Confluence space.

### 3. Dispatch (`3. Dispatch`)
- **Multi-Agency Crew Roster & Live Jira Workload:** Configure on-duty municipal specialists (`HYDRO_JETTING`, `MOBILE_PUMP`, `FLOOD_BARRIER`, `EMS_LIAISON`) in Forge KVS, enriched with live open-ticket counts from Jira.
- **Parent Dispatch Ticket + Per-Specialist Jira Subtasks:** Clicking **DISPATCH LIVE JIRA ISSUE** creates a parent Jira work order assigned to the lowest-workload lead specialist (with Search-Before-Create JQL reconciliation and `operationId` idempotency) **and** automatically creates a dedicated Jira Subtask assigned to each picked specialist containing:
  - Native Jira `@mention`
  - **What You're Doing** (personal role brief & approved plan)
  - **Tools to Bring** (role-specific equipment checklist)
  - **Where to Deploy** (site name, WGS84, `EPSG:26986`, grid cell, access corridor)
  - **When & Priority** (issued timestamp & target deployment window)
- **Work Order Linking & After-Action Review:** Live dispatch automatically links the work order to the created Jira ticket (`ISSUE LINKED`), enabling post-incident depth & outcome logging.

---

## Governance, Jira Integration & Rovo AI

- **Workflow Approval Gate (`jira:workflowValidator`):** Attach **DELTA Decision Record Approval Gate** to a transition (such as *Done*) so unlinked issues are blocked (`HTTP 400`) until linked to an approved DELTA Decision Record for that project. Shared workflows can be scoped via Target Project Key in the validator rule settings.
- **Issue Panel (`jira:issuePanel`):** Displays the project's Live Catchment Risk Summary, linked Decision Record status, and a direct **DELTA ENGINE** deep link into `1. Simulate`.
- **Proactive Issue Trigger (`jira:issueCreated`):** Posts a single deduplicated DELTA risk summary comment when a flood or drainage issue is created (reporting `NO_RUN` honestly if no snapshot exists yet).
- **8 Read-Only Rovo & `rovo:mcp` Tools (`DELTA Hydraulic Advisor`):**
  - `get-simulation-status`
  - `evaluate-interventions`
  - `simulate-what-if`
  - `list-decision-records`
  - `get-work-order-for-issue`
  - `query-teamwork-graph`
  - `query-related-context`
  - `get-my-deployment-status`
  - All Rovo read tools verify project access as the calling Jira user.

```mermaid
flowchart LR
  UI[Jira Project Page / Issue Panel] --> R[Forge Resolver]
  R --> S[2D Hydraulic Solver + Intervention Engine]
  R --> K[(Forge KVS: snapshots / decisions / crew / work orders)]
  R --> J[Jira REST v3: roles, parent ticket, per-specialist subtasks]
  R --> T[Teamwork Graph + Confluence Context]
  R --> C[Confluence Audit Export - Opt-in]
  RV[Rovo Agent + rovo:mcp Tools] --> R
  W[jira:workflowValidator] --> K
```

---

## Installation & Admin Configuration

```bash
npm install
npm run build
forge deploy -e development
forge install --site <your-site>.atlassian.net --product jira
```

1. **Incident Commander Role:** In Jira Project Settings → *Access / Project Roles*, assign authorized commanders to the `Incident Commanders` role (or configure the role name in DELTA's header **Settings** drawer).
2. **Rovo Agent Access:** In Atlassian Admin → **AI and Rovo → Agents → DELTA Hydraulic Advisor → Add to group**, add your Jira users group so responders see the agent in Rovo Chat.
3. **Atlassian MCP (`rovo:mcp`):** In Atlassian Admin → **Connected Apps → delta-decision-engine → Tools**, toggle **Expose tools to MCP-compatible apps** ON (exact schemas documented in [mcp/SKILL.md](mcp/SKILL.md)).
4. **Workflow Approval Gate:** In Project Settings → **Workflows → Edit workflow → Done** transition → **Validate details → Add rule → Marketplace Rules → DELTA Decision Record Approval Gate** → set Target Project Key if the workflow is shared → **Update workflow**.

---

## Verification

```bash
npm run lint && npm test && npm run build && npm run verify:mcp && forge lint
```

- `npm run verify:mcp` checks parity across all 8 Rovo / MCP actions and input schemas.
- `PRIVACY.md` documents zero-egress Forge KVS data handling ([PRIVACY.md](PRIVACY.md)).

---

## Modeling Scope, Security & Governance Boundaries

DELTA is a hydraulic screening and operational coordination system; the following scope boundaries apply by design:

- **Datasets:** **Boston Longwood / Muddy River** is the primary preloaded `64 × 64` catchment dataset (`EPSG:26986`). **Cedar Creek** (`8 × 8`) is a simplified secondary demonstration grid for quick district-switching tests and does not carry equivalent asset coverage.
- **Simplified Culvert & Grid Physics:** The solver uses an anisotropic `~25.2 m × 34.0 m` grid where the Brookline culvert is modeled as an unrouted point sink with heuristic capacity rather than a field-verified conveyance curve.
- **Regional Rainfall Benchmark:** Default storm profiles use the NOAA Atlas 14 point precipitation benchmark for Boston Logan Airport (`Station 19-0770`, ~3 km northeast of Longwood), and stress profiles are synthetic inputs rather than official localized engineering design storms.
- **Screening-Only Outputs:** Modeled water depths, road thresholds, and hospital access summaries are physics-derived screening approximations — not real-time passability sensors or certified emergency-vehicle routing.
- **Application-Level KVS Audit (Not a Cryptographic Ledger):** Decision records are stored in Forge KVS with SHA-256 scenario hashes, physical-bounds checks, and water-balance checks against stored evaluations. The backend validates against stored evaluation data and does not re-run the 2D PDE solver during approval.
- **External Context Availability:** `query-teamwork-graph` and `query-related-context` depend on external Atlassian Teamwork Graph and Confluence availability and return explicit `*_UNAVAILABLE` status codes when those services cannot be reached.
