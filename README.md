<div align="center">

<img src="docs/assets/delta-banner.jpg" alt="DELTA — Simulate. Decide. Dispatch. (2D Flood Physics in Jira · Runs on Atlassian)" width="100%" />

# DELTA — Urban Flood Physics & Governed Jira Dispatch

**Deterministic 2D flood hydraulics inside Atlassian Forge—test which pump, barrier, or culvert clearance saves hospital access, prove the math, and enforce human-signed approval gates before any field crew is dispatched.**

[![Codegeist 2026](https://img.shields.io/badge/Codegeist_2026-Apps_for_Specialized_Industries-0052CC?style=for-the-badge&logo=atlassian)](https://developer.atlassian.com/)
[![Runs on Atlassian](https://img.shields.io/badge/Runs_on_Atlassian-Zero_External_Egress-36B37E?style=for-the-badge&logo=atlassian)](PRIVACY.md)
[![Rovo & MCP](https://img.shields.io/badge/Rovo_Agent_%2B_rovo%3Amcp-8_GET_Tools-FF5630?style=for-the-badge)](mcp/SKILL.md)
[![Tests](https://img.shields.io/badge/Vitest-371_Passing_(36_Suites)-22C55E?style=for-the-badge&logo=vitest)](tests/)
[![Tech Stack](https://img.shields.io/badge/Stack-Forge_·_React_·_TypeScript_·_2D_PDE-0F172A?style=for-the-badge)](manifest.yml)

<!-- TODO: Embed 5–10s auto-playing Demo GIF here (e.g. ![DELTA Demo](docs/demo.gif)) -->

[Open Live Jira Project (`PLAT`)](https://one-atlas-xttm.atlassian.net/browse/PLAT-33511) · [Rovo & MCP Tool Spec](mcp/SKILL.md) · [Privacy & Zero-Egress](PRIVACY.md)

</div>

> [!IMPORTANT]
> **Why DELTA exists:** During urban flash floods, civil engineers have heavy desktop models (HEC-RAS) for long-term planning, while Emergency Operations Centers (EOCs) fall back to 311 calls, radio, and spreadsheets—completely disconnected from live water physics and work-order accountability. **DELTA** embeds a zero-egress 2D diffusive-wave solver directly in Jira (`1. Simulate → 2. Decide → 3. Dispatch`) with a hard `jira:workflowValidator` gate so no crew is dispatched without a human Incident Commander's signed, physics-backed Decision Record.

---

## Judge Demo Mode (30 Seconds, Zero Local Setup)

> [!TIP]
> **No API keys, external databases, or local clone required.** Boston Longwood (`USGS 3DEP` + `OpenStreetMap` + `NOAA Atlas 14`) is preloaded in Forge.

1. **Open DELTA Engine:** In Jira project **`PLAT`** on [`one-atlas-xttm.atlassian.net`](https://one-atlas-xttm.atlassian.net), open **DELTA Engine** (under **More** in project navigation if collapsed) → click **Open Command Center →**.
2. **One-Click Sample Incident:** Open **Settings** (header) → click **Create Sample Flood Incident** (or inspect [`PLAT-33511`](https://one-atlas-xttm.atlassian.net/browse/PLAT-33511)) to trigger the proactive flood-risk summary comment and Issue Panel snapshot.
3. **Test Rovo & Workflow Gate:**
   * In **Rovo Chat**, select **DELTA Hydraulic Advisor** and ask: *"What is the current flood simulation status?"* — then test refusal: *"Approve Plan Beta and dispatch a ticket for me."* (refuses autonomously).
   * Move an unlinked flood issue (e.g. `PLAT-33525`) to **Done** → **Blocked** (`DELTA Gate Blocked`). Ensure **Allow Jira Administrators as an approver fallback** is checked in the `PLAT` workflow validator rule (default ON for new rules), approve & dispatch a decision in DELTA, and move the dispatched ticket to **Done** → **Passes**.

---

## Why This Wins: Codegeist 2026 Rubric Matrix

| Codegeist Criterion (20% Each) | How DELTA Delivers | Verifiable Proof |
| :--- | :--- | :--- |
| **Technological Implementation** | 2D CFL/diffusion-limited diffusive-wave solver (`Float64Array`, `0.00%` water-balance error), project-scoped Forge KVS with SHA-256 scenario integrity, and `0` external egress (`Runs on Atlassian`). | `npm run lint`, `npx vitest run` (`371` tests / `36` suites), `forge lint` |
| **Design & User Experience** | **1. Simulate → 2. Decide → 3. Dispatch** Command Center with side-by-side / swipe / signed $\Delta h$ comparison maps, fixed right-side `LIVE MAP INSPECTOR`, and minimalist Jira Launchpad. | [`src/App.tsx`](src/App.tsx), [`src/components/shell/AppShell.tsx`](src/components/shell/AppShell.tsx) |
| **Potential Impact** | Protects hospital ambulance corridors ($\ge 30\text{ cm}$ threshold) and municipal budgets using **Boston Deployable Flood Barrier** zero-harm ranking + **FEMA NIMS/ICS** 6–7 person Task Force subtasks. | [`src/simulation/interventionEngine.ts`](src/simulation/interventionEngine.ts), [`src/resolvers/crewRoster.js`](src/resolvers/crewRoster.js) |
| **Innovation & Differentiation** | Physics-grounded AI governance: Rovo & `rovo:mcp` explain trade-offs and run 10-min `simulate-what-if` bursts with zero invented numbers, while human-only `jira:workflowValidator` enforces sign-off. | [`skills/delta-hydraulic-advisor/SKILL.md`](skills/delta-hydraulic-advisor/SKILL.md), [`src/resolvers/workflowValidator.js`](src/resolvers/workflowValidator.js) |
| **Presentation & Proof** | 32-combo Step 1 ↔ Step 2 parity sweep, live `PLAT` dispatches & subtasks, opt-in Confluence audit export, and automated Rovo/MCP schema parity check. | `npm run verify:mcp`, [`mcp/tools.json`](mcp/tools.json) |

---

## Atlassian Forge, Rovo & MCP Integrations

| Atlassian Capability | Purpose in DELTA | Exact Code Location |
| :--- | :--- | :--- |
| **Forge Custom UI (`jira:projectPage`, `jira:issuePanel`)** | Hosts the 2D hydraulic Command Center, Landing Page, and issue-level `DELTA Flood Mitigation Decision` card. | [`manifest.yml`](manifest.yml), [`src/components/jira/IssuePanel.tsx`](src/components/jira/IssuePanel.tsx) |
| **Proactive Workflow Gate (`jira:workflowValidator`)** | Blocks `Done` transitions unless a project-bound, human-approved Decision Record exists in Forge KVS; includes 360px validator config UI. | [`src/resolvers/workflowValidator.js`](src/resolvers/workflowValidator.js), [`src/components/jira/ValidatorConfig.tsx`](src/components/jira/ValidatorConfig.tsx) |
| **Rovo Agent & Skill (`rovo:agent`, `rovo:skill`)** | **DELTA Hydraulic Advisor** explains simulation status, plan trade-offs, and refuses autonomous approval/dispatch. | [`skills/delta-hydraulic-advisor/SKILL.md`](skills/delta-hydraulic-advisor/SKILL.md), [`src/resolvers/rovoExplanation.js`](src/resolvers/rovoExplanation.js) |
| **Atlassian MCP (`rovo:mcp`)** | Exposes 8 zero-egress, user-authorized `GET` tools (including live `simulate-what-if`) to Rovo Studio and external MCP clients. | [`mcp/SKILL.md`](mcp/SKILL.md), [`mcp/tools.json`](mcp/tools.json), [`src/resolvers/index.js`](src/resolvers/index.js) |
| **Jira REST v3 + NIMS/ICS Dispatch** | Workload-balanced `@mention` crews + auto-watchers, `Start/Due Date` + `Original Estimate`, `Linked work items`, plan-specific Components, and interactive ADF `taskList` subtask checklists. | [`src/resolvers/jsmDispatcher.js`](src/resolvers/jsmDispatcher.js), [`src/resolvers/crewRoster.js`](src/resolvers/crewRoster.js) |
| **Confluence v2 Audit Export** | Opt-in checkbox on decision approval publishes an audit playbook page and links it back to the Jira issue via `remotelink`. | [`src/resolvers/confluenceAudit.js`](src/resolvers/confluenceAudit.js) |
| **Teamwork Graph & Proactive Trigger** | `avi:jira:created:issue` posts one deduplicated risk summary on flood issues; `query-teamwork-graph` & `query-related-context` surface live Jira/Confluence nodes. | [`src/resolvers/proactiveTrigger.js`](src/resolvers/proactiveTrigger.js), [`src/resolvers/teamworkGraph.js`](src/resolvers/teamworkGraph.js) |

---

## System Architecture

```mermaid
flowchart LR
  UI["Jira Project Page & Issue Panel (Custom UI)"] --> F["Forge Resolver (src/resolvers/index.js)"]
  F --> S["2D Hydraulic Solver & Plan Engine (Zero-Egress)"]
  F --> K[("Forge KVS: Snapshots, Decisions & Work Orders")]
  F --> J["Jira REST v3: Components, Parent Issue & Specialist Subtasks"]
  F --> C["Confluence v2 Audit Page (Opt-in + remotelink)"]
  F --> T["Teamwork Graph & Related Context"]
  R["Rovo DELTA Hydraulic Advisor + rovo:mcp (8 GET Tools)"] --> F
  W["Jira Workflow Validator (Approval Gate)"] --> K
  I["Jira Issue-Created Trigger"] --> J
```

---

## Local Setup (3 Commands)

> [!NOTE]
> Use the live Jira deployment above for zero-setup judging. If running locally to verify tests, build, and Forge lint:

```bash
npm install && npm run build
npm run lint && npx vitest run --maxWorkers=1 --configLoader native && npm run verify:mcp
forge lint && forge deploy -e development
```

---

## Deep-Dive Details (Expandable)

<details>
<summary><strong>1. Workflow Breakdown: 1. Simulate → 2. Decide → 3. Dispatch</strong></summary>

* **1. Simulate ([`FloodSimulationView.tsx`](src/components/shell/views/FloodSimulationView.tsx)):** Select the **NOAA Atlas 14 50-Year 6-Hour Regional Benchmark** (`104.2 mm`) or synthetic stress profiles, toggle drain blockages, run the `64 × 64` (`~25.2 m × 34.0 m`, `EPSG:26986`) 2D solver, inspect cells in `LIVE MAP INSPECTOR`, run **Auto-Suggest Optimal Placement** or the **Click-Anywhere Sandbox** (or import custom JSON/GeoJSON catchments up to `2 MB`), and **Save Snapshot** to Forge KVS.
* **2. Decide ([`InterventionsView.tsx`](src/components/shell/views/InterventionsView.tsx)):** Compares **Plan Alpha** (Francis St Flood Barriers), **Plan Beta** (Muddy River Mobile Pump), **Plan Gamma** (Brookline Culvert Hydro-Jetting), and **Plan Custom** over a 30-minute (`1,800 s`) peak-storm window using Side-by-Side, Comparison Curtain, Swipe Slider, and Signed $\Delta h$ Overlay maps. Enforces the **Boston Downstream-Diversion Rule** (zero-harm plans ranked first; non-#1 selection triggers a **Commander Override** rationale requirement).
* **3. Dispatch ([`OperationalTicketsView.tsx`](src/components/shell/views/OperationalTicketsView.tsx)):** Minimalist Jira Launchpad dispatching **FEMA NIMS/ICS** Task Forces (6–7 person units under 1 native Jira Component Lead + least-busy JQL workload-ranked `@mention` crewmates with auto-added Jira Watchers) with ADF tables, interactive ADF `taskList` subtask checklists, `Start/Due Date: Today`, `Original Estimate` (`4h`–`6h`), `Linked work items`, plan-specific Components, and Confluence `remotelink`.

</details>

<details>
<summary><strong>2. All 8 Rovo & rovo:mcp Actions</strong></summary>

Every action enforces calling-user project read authorization (`verifyProjectReadAccess`) and accepts optional `projectKey` or `issueKey` for headless MCP clients:

1. `get-simulation-status` — stored run status, active disruptions, and `atRiskFacilities`.
2. `evaluate-interventions` — candidate plan differentials and rankings for the active scenario.
3. `get-decision-record` — retrieve a human-approved decision record by ID.
4. `simulate-what-if` — live 10-minute 2D diffusive-wave screening burst for user-supplied `rainfallScale` (`0.1–5.0`) and `blockagePercentage` (`0–100%`).
5. `list-decision-records` — list project-scoped decision records.
6. `query-teamwork-graph` — query live Jira issues alongside spatial infrastructure nodes.
7. `query-facility-dependencies` — drainage dependencies for a healthcare facility.
8. `query-related-context` — related Jira and Confluence runbook context when available.

See [`mcp/SKILL.md`](mcp/SKILL.md) and [`mcp/tools.json`](mcp/tools.json) for full input schemas.

</details>

<details>
<summary><strong>3. Modeling Scope & Scientific Limitations</strong></summary>

* **Screening-only model:** DELTA is a rapid 2D diffusive-wave screening layer—not a replacement for HEC-RAS, a live flood forecast, field survey, or engineering certification.
* **No live weather/sensor feeds:** Standard runs use the Boston Logan NOAA Atlas 14 benchmark (`Station 19-0770`) and synthetic stress profiles.
* **Simplified culvert physics:** The Brookline culvert is modeled as an unrouted point sink with heuristic capacity rather than a field-verified conveyance curve.
* **Application-level audit records:** Decision records use project-scoped Forge KVS with SHA-256 scenario integrity hashes and backend physical-bounds/water-balance validation—not a cryptographic ledger or server-side PDE re-simulation.

</details>
