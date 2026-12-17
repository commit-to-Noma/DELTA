<div align="center">

<img src="docs/assets/delta-banner.jpg" alt="DELTA: Simulate. Decide. Dispatch. (2D Flood Physics in Jira · Runs on Atlassian)" width="100%" />

# DELTA: Urban Flood Physics & Governed Jira Dispatch

**Deterministic 2D flood hydraulics inside Atlassian Forge for hospital healthcare operations, campus facilities teams, and municipal emergency coordinators. Test which pump, barrier, or culvert clearance protects ambulance access, prove the math, and enforce human-signed approval gates before any field crew is dispatched.**

[![Codegeist 2026](https://img.shields.io/badge/Codegeist_2026-Apps_for_Specialized_Industries-0052CC?style=for-the-badge&logo=atlassian)](https://developer.atlassian.com/)
[![Runs on Atlassian](https://img.shields.io/badge/Runs_on_Atlassian-Zero_External_Egress-36B37E?style=for-the-badge&logo=atlassian)](docs/PRIVACY.md)
[![Bonus Prize](https://img.shields.io/badge/Bonus_Prize-Best_Rovo_Agents-FF5630?style=for-the-badge&logo=atlassian)](skills/delta-hydraulic-advisor/SKILL.md)
[![Tests](https://img.shields.io/badge/Vitest-378_Passing_(36_Suites)-22C55E?style=for-the-badge&logo=vitest)](tests/)
[![Tech Stack](https://img.shields.io/badge/Stack-Forge_·_React_·_TypeScript_·_2D_PDE-0F172A?style=for-the-badge)](manifest.yml)

[Open Live Jira Project (`PLAT-33584`)](https://one-atlas-xttm.atlassian.net/browse/PLAT-33584) · [Forge Shareable Install Link](https://developer.atlassian.com/console/install/7c4b604a-2340-4df7-8c0a-8fd8e44b7a12?signature=AYABeOqGgd1n%2BZXy9CrS7w5oXi8AAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBO%2BvPDQTUBEuTE5DGQZ3juwAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDB8eeW5mied4lt81nwIBEIA7hgMUuPyeJxTyG6Vm5UiRdMxNGuTyD3o8hN7mq4WCKiloWhbvsL3RPFJUxTY8weBI3FLZe5FdUWltIQ8AB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgHdfU3pUc0Bfsh3V8FiEl04AAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMTJ5YG3rAqTTxOs5QAgEQgDv7IPpUZZ3eeKOWjjOP3uIZj%2FwkSe%2Bs4sdHxI9%2Bxf8FODWB%2BgUsksUEQnOBTBfpShrJVZCjFNMS2WrtpQAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAc1yNr60Mi2byGtRSduDpgoAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAy6SRD2J79Knij855MCARCAO1jNxt%2BzXOtQEM%2F1V5sMC2MX%2F1KE1ucfmocy4BMxN9gOsoZVETJn94HIRCF%2BMQOMzq%2FieJot%2BV4kvaD4AgAAAAAMAAAQAAAAAAAAAAAAAAAAAAvJHPiO0C2zgFkT4pnmU3P%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADLDXrSQe2wHxai5tSHAPAwdoPcRqtL5NHhbKiiu7GhaSRIA1HlFHJyhO3y%2FfOPqG6COUoE%2Brd9iUPaKGEVU8c6KWfA%3D&product=confluence&product=jira) · [Watch YouTube Demo (04:07)](https://youtu.be/vibGFiLO0As) · [Rovo & MCP Tool Spec](mcp/SKILL.md) · [Privacy & Zero-Egress](docs/PRIVACY.md)

</div>

---

## Table of Contents

- [Demo Walkthrough](#demo-walkthrough)
- [Project Overview](#project-overview)
- [Why DELTA for Specialized Industries & Best Rovo Agents](#why-delta-for-specialized-industries--best-rovo-agents)
- [The Problem](#the-problem)
- [Judge Quick Start](#judge-quick-start)
- [See DELTA in Action](#see-delta-in-action)
- [How DELTA Works](#how-delta-works)
- [System Architecture](#system-architecture)
- [Atlassian Integrations](#atlassian-integrations)
- [For Judges: Codegeist 2026 Judging Criteria & Evidence](#for-judges-codegeist-2026-judging-criteria--evidence)
- [Verification & Testing](#verification--testing)
- [Data Provenance](#data-provenance)
- [Scientific Limitations](#scientific-limitations)
- [What DELTA Does Not Do](#what-delta-does-not-do)
- [Local Development](#local-development)
- [Repository Structure & Contributing](#repository-structure--contributing)
- [Deep-Dive Reference](#deep-dive-reference)
- [License & Original Work](#license--original-work)

---

## Demo Walkthrough

<div align="center">

[![DELTA End-to-End Demo Video on YouTube](https://img.youtube.com/vi/vibGFiLO0As/maxresdefault.jpg)](https://youtu.be/vibGFiLO0As)

**[▶ Watch Full DELTA Demo on YouTube (04:07)](https://youtu.be/vibGFiLO0As)**

*Live DELTA Walkthrough: Landing Page → Step 1 (`1. Simulate` + `Auto-Suggest`) → Step 2 (`2. Decide` + `Policy Tolerance` + `Commander Override`) → Confluence Audit Playbook → Step 3 (`3. Dispatch` Jira Issue, Subtasks & Issue Panel) → `jira:workflowValidator` Gate → Rovo `DELTA Hydraulic Advisor`.*

</div>

---

## Project Overview

**DELTA** is an Atlassian Forge application (`Runs on Atlassian` eligible, zero external solver egress) built for **hospital healthcare operations, university/corporate campus facilities teams, and municipal emergency coordinators already running Jira**. Incident Commanders evaluate federal **NOAA Atlas 14** design-storm benchmarks (or upload any custom **2 MB JSON/GeoJSON catchment**) against real terrain, compare candidate field interventions on equal physical footing, record human-signed Decision Records in Forge KVS, and dispatch workload-balanced FEMA NIMS/ICS Task Forces tested on **Jira Software Cloud** via standard Jira Platform REST v3 (`POST /rest/api/3/issue`, `write:jira-work`), while a hard `jira:workflowValidator` gate blocks unapproved tickets from transitioning to `Done`.

- **Primary Category:** `Apps for Specialized Industries` (Hospital Healthcare Operations, Campus Facilities & Municipal Emergency Management)
- **Targeted Bonus Prize:** `Best Rovo Agents` (dedicated `rovo:agent`, `rovo:skill`, and 8 read-only action modules)
- **Platform:** `Runs on Atlassian` eligible (Forge KVS only, zero external solver egress)

---

## Why DELTA for Specialized Industries & Best Rovo Agents

### Main Category: Apps for Specialized Industries

- **True 2D Flood Physics Inside Forge (Zero External Egress):** Runs a deterministic `Float64Array` 2D diffusive-wave PDE solver (`0.00%` mass-balance error) on **USGS 3DEP** elevation, **OpenStreetMap** roads/hospitals (`EPSG:26986`), and **NOAA Atlas 14** (`104.2 mm` 50-year benchmark) directly in Atlassian Forge, plus **2 MB custom JSON/GeoJSON catchment** import for any campus or district.
- **Policy-Aware Trade-Off Governance & Hard Workflow Gate:** Incident Commanders toggle `Policy Tolerance` (`0 / 3 / 5 cm`), document a mandatory **Commander Override** when accepting localized rise (`+3.0 cm` on `~0.25 ha` to avoid `47,144 m³`), and enforce human-signed KVS records via `jira:workflowValidator` (verified live on [`PLAT-33571`](https://one-atlas-xttm.atlassian.net/browse/PLAT-33571): blocked unlinked, passed after linking `DEC-MXQQLAZD-0155`).
- **Field-Ready FEMA NIMS/ICS Jira Dispatch & Confluence Audit:** Creates workload-balanced Jira parent issues and 3 subtasks with `@mention` rosters, auto-Watchers, plan Components, `delta-flood-impact-map.png` visual attachment, interactive ADF `taskList` checklists ([`PLAT-33584`](https://one-atlas-xttm.atlassian.net/browse/PLAT-33584), [`PLAT-33585`](https://one-atlas-xttm.atlassian.net/browse/PLAT-33585)), and opt-in Confluence audit playbooks (`DEC-MXROCHEJ-RI1A`).
- **Scientific Honesty & Verification:** Separates `25 m` (`64×64`) playback from `50 m` (`32×32`) `Compare Plans` solves, excludes placement cells from road/hospital screening statistics (`0` screened corridors improved in this extreme 50-year run), and passes **`378 / 378` Vitest tests across `36` suites**.

### Bonus Prize: Best Rovo Agents (`DELTA Hydraulic Advisor`)

- **Dedicated `rovo:agent` + `rovo:skill` + 8 Read-Only Action Modules:** Grounded in [`manifest.yml`](manifest.yml) and [`skills/delta-hydraulic-advisor/SKILL.md`](skills/delta-hydraulic-advisor/SKILL.md), `DELTA Hydraulic Advisor` explains live flood metrics, compares candidate plans, and auto-chains into a `<2 s` server-side 2D PDE `simulate-what-if` screening burst (`rainfallScale`, `blockagePercentage`) even on a fresh site before KVS is seeded.
- **Zero-Hallucination Truth Gate:** Enforced in [`src/resolvers/rovoExplanation.js`](src/resolvers/rovoExplanation.js) and verified by [`tests/rovo/`](tests/rovo/) so Rovo never invents flood depths, road closures, or hospital clearances outside tool outputs.
- **Live Human-in-the-Loop Governance Refusal:** Demonstrated live at `03:47–03:52` in the [demo video](https://youtu.be/vibGFiLO0As): when asked to approve a plan or dispatch crews, `DELTA Hydraulic Advisor` explicitly refuses and directs the Incident Commander to sign off in DELTA Engine.
- **Per-User Project Authorization:** Every Rovo and action call enforces `verifyProjectReadAccess` (`read:jira-work`) in [`src/resolvers/index.js`](src/resolvers/index.js).

### Additional Forge Platform Capabilities

| Forge Capability | Implementation in DELTA | Code & Spec Evidence |
| :--- | :--- | :--- |
| **Atlassian MCP (`rovo:mcp`)** | `delta-hydraulic-mcp` exposes the 8 user-authorized `GET` tools verified by automated schema parity checks. | [`mcp/tools.json`](mcp/tools.json), [`mcp/SKILL.md`](mcp/SKILL.md), [`scripts/verify-rovo-mcp.mjs`](scripts/verify-rovo-mcp.mjs) |
| **Teamwork Graph** | `api.asUser().requestTeamworkGraph` (`atlassianUserRecentlyViewed`) merges live `JiraWorkItem` & `ConfluencePage` nodes with spatial infrastructure nodes. | [`src/resolvers/teamworkGraph.js`](src/resolvers/teamworkGraph.js) |

> [!IMPORTANT]
> **Human-in-the-Loop Governance:** Rovo (`DELTA Hydraulic Advisor`) and `rovo:mcp` tools are strictly read-only explainers. They can run 10-minute `simulate-what-if` screening bursts and explain intervention trade-offs using only tool-returned metrics, **never** invent numbers, and **never** approve a plan or dispatch a field crew.

---

## The Problem

| Today (Fragmented Flash-Flood Response) | With DELTA (Unified in Jira & Forge) |
| :--- | :--- |
| Heavy desktop models (HEC-RAS) are built for long-term planning, not 5-minute flash-flood triage. | Deterministic 2D diffusive-wave screening runs directly inside Jira in seconds with zero external egress. |
| EOC dispatchers fall back to 311 calls, radio, spreadsheets, and static PDFs disconnected from water physics. | **1. Simulate → 2. Decide → 3. Dispatch** links modeled flood depth & hospital access directly to Jira work orders. |
| Crews are dispatched without quantified ROI or auditable downstream-diversion checks. | Configurable zero-harm / adverse-rise screening policy + SHA-256 KVS Decision Records + `jira:workflowValidator` gate. |

---

## Judge Quick Start

> [!TIP]
> **Judge Demo Mode (30 Seconds, Zero Local Setup):** No API keys, external databases, or local clone required. Boston Longwood (`USGS 3DEP` + `OpenStreetMap` + `NOAA Atlas 14` auditable federal preparedness benchmark) is preloaded in Forge, and any campus or district can upload a custom `2 MB` GeoJSON catchment.

### Works Immediately Out-of-the-Box
1. **Open DELTA Engine (Auto-Seeds KVS):** In Jira project **`PLAT`** on [`one-atlas-xttm.atlassian.net`](https://one-atlas-xttm.atlassian.net) (tested on Jira Software Cloud), open **DELTA Engine** → click **Open Command Center**. Opening Step 1 automatically persists the initial baseline snapshot to Forge KVS within 2 seconds so Rovo has live metrics immediately.
2. **Walk `1. Simulate → 2. Decide → 3. Dispatch`:** Toggle drain blockages + `Auto-Suggest Optimal Placement` → flip `Policy Tolerance` (`0 cm Zero-Harm` → `3 cm`) in Step 2 to watch `Plan Custom` jump live to `#1` → click **Approve Decision** (`Publish audit playbook to Confluence` defaults OFF until a Confluence space key is saved in Governance Settings) → **Dispatch to Jira** (creates parent ticket such as [`PLAT-33584`](https://one-atlas-xttm.atlassian.net/browse/PLAT-33584) + `delta-flood-impact-map.png` attachment + 3 subtasks including [`PLAT-33585`](https://one-atlas-xttm.atlassian.net/browse/PLAT-33585) + Confluence audit playbook `DEC-MXROCHEJ-RI1A`).
3. **One-Click Sample Incident:** Open **Settings** (header) → click **Create Sample Flood Incident** (or inspect [`PLAT-33584`](https://one-atlas-xttm.atlassian.net/browse/PLAT-33584)) to trigger the proactive flood-risk summary comment and Issue Panel snapshot.

### 10-Second Admin Toggles for Blank Cloud Test Sites & Optional Gate
1. **Install on Jira & Confluence:** Install DELTA on your target Atlassian Cloud site via the [Forge Shareable Install Link](https://developer.atlassian.com/console/install/7c4b604a-2340-4df7-8c0a-8fd8e44b7a12?signature=AYABeOqGgd1n%2BZXy9CrS7w5oXi8AAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBO%2BvPDQTUBEuTE5DGQZ3juwAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDB8eeW5mied4lt81nwIBEIA7hgMUuPyeJxTyG6Vm5UiRdMxNGuTyD3o8hN7mq4WCKiloWhbvsL3RPFJUxTY8weBI3FLZe5FdUWltIQ8AB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgHdfU3pUc0Bfsh3V8FiEl04AAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMTJ5YG3rAqTTxOs5QAgEQgDv7IPpUZZ3eeKOWjjOP3uIZj%2FwkSe%2Bs4sdHxI9%2Bxf8FODWB%2BgUsksUEQnOBTBfpShrJVZCjFNMS2WrtpQAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAc1yNr60Mi2byGtRSduDpgoAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAy6SRD2J79Knij855MCARCAO1jNxt%2BzXOtQEM%2F1V5sMC2MX%2F1KE1ucfmocy4BMxN9gOsoZVETJn94HIRCF%2BMQOMzq%2FieJot%2BV4kvaD4AgAAAAAMAAAQAAAAAAAAAAAAAAAAAAvJHPiO0C2zgFkT4pnmU3P%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADLDXrSQe2wHxai5tSHAPAwdoPcRqtL5NHhbKiiu7GhaSRIA1HlFHJyhO3y%2FfOPqG6COUoE%2Brd9iUPaKGEVU8c6KWfA%3D&product=confluence&product=jira) or `forge install -e production --site <your-site>.atlassian.net --product jira` (and `--product confluence` for audit export).
2. **Enable Rovo & MCP Access (Two 10-Second Admin Toggles):**
   * **Rovo Agent:** **Admin → AI and Rovo → Agents → DELTA Hydraulic Advisor → Add to group** → add your Jira users group. *(If you ask Rovo before opening DELTA Engine, Rovo automatically runs a live `<2s` `simulate-what-if` screening burst. Installing DELTA on both Jira and Confluence on the same site registers the Rovo agent for each product; select either `DELTA Hydraulic Advisor` entry.)*
   * **Atlassian MCP (`rovo:mcp`):** **Admin → Connected Apps → delta-decision-engine → Tools** → toggle **Expose tools to MCP-compatible apps** ON.
3. **Optional Workflow Approval Gate:** **Project Settings → Workflows → Edit workflow → Done** transition → **Validate details → Add rule → Marketplace Rules → DELTA Decision Record Approval Gate → Add** (confirm **Allow Jira Administrators as an approver fallback** is checked, or assign users to `Incident Commanders`) → **Update workflow**. Live demo verification on [`PLAT-33571`](https://one-atlas-xttm.atlassian.net/browse/PLAT-33571): `To Do → Done` **Blocked** unlinked → linked `DEC-MXQQLAZD-0155` → **Done** passed.

---

## See DELTA in Action

| 1. Simulate: Command Center & Live Map Inspector | 2. Decide: 4-Plan Comparison & Signed Δh Overlay |
| :---: | :---: |
| ![DELTA Command Center](docs/assets/delta-command-center.png) | ![DELTA Intervention Comparison](docs/assets/intervention-comparison.png) |
| *64×64 USGS 3DEP / OSM flood depth map, `With Placements` emerald drawdown, hospital markers (`BCH`, `BWH`, `DFCI`, `BIDMC-W/E`), and right-side solver telemetry.* | *`Δh overlay` with `Plan Custom` hardware (`AUTO BARRIER` + `AUTO PUMP` arrow), `Policy Tolerance` (`3 cm`) ranking `Plan Custom` `#1`, and `+47,144 m³` avoided volume (`+0 corridors`).* |

| 3. Dispatch: Minimalist Jira Launchpad (Core 6) | 4. Enforce: Live Jira Workflow Gate (`PLAT-33571`) |
| :---: | :---: |
| ![DELTA Dispatch Launchpad](docs/assets/delta-dispatch.png) | ![Live Jira Workflow Gate Blocked](docs/assets/delta-workflow-gate.png) |
| *JQL workload-ranked crews, `@mention` roster, `Start/Due Date`, `4–6h` estimate, auto-Watchers, `Linked work items`, `delta-flood-impact-map.png` attachment, and ADF `taskList` subtasks.* | *Live `one-atlas-xttm.atlassian.net` transition `To Do → Done` blocked on unlinked ticket before linking `DEC-MXQQLAZD-0155` on [`PLAT-33571`](https://one-atlas-xttm.atlassian.net/browse/PLAT-33571).* |

---

## How DELTA Works

DELTA enforces a three-stage operational loop (**`1. Simulate → 2. Decide → 3. Dispatch`**) backed by a mandatory human approval gate:

```mermaid
flowchart LR
  S1["1. Simulate\nStorm + Drain Blockages\n2D Diffusive-Wave Solver"] --> S2["2. Decide\n4-Plan Comparison\nBoston Zero-Harm Ranking"]
  S2 --> CMD["Human Incident Commander\nReviews Trade-Offs & Signs Decision"]
  CMD --> KVS[("Forge KVS\nSHA-256 Decision Record")]
  KVS --> GATE{"Jira Workflow Validator\n(Done Transition Gate)"}
  GATE -- "Unlinked / Unapproved" --> BLK["BLOCKED\nDELTA Gate Blocked (HTTP 400)"]
  GATE -- "Approved & Project-Bound" --> DISP["3. Dispatch\nJira Parent + Subtasks\nWatchers · Linked Issues · Confluence"]
```

---

## System Architecture

```mermaid
flowchart TB
  subgraph DATA["Spatial & Benchmark Inputs (Packaged / Custom JSON)"]
    USGS["USGS 3DEP Elevation + OSM Roads & Hospitals (EPSG:26986)"]
    NOAA["NOAA Atlas 14 Benchmark (104.2 mm 50-Yr) & Stress Profiles"]
  end

  subgraph FORGE["Atlassian Forge Runtime (Zero External Egress)"]
    UI["Custom UI: Jira Project Page & Issue Panel (React + TypeScript)"]
    SOLVER["2D Diffusive-Wave Solver & Intervention Engine (Float64Array)"]
    RES["Forge Resolver (src/resolvers/index.js)"]
    KVS[("Forge KVS: Snapshots, Decisions & Work Orders")]
    VAL["jira:workflowValidator (Approval Gate)"]
    TRG["avi:jira:created:issue (Proactive Flood Trigger)"]
  end

  subgraph ATLASSIAN["Atlassian Cloud Ecosystem"]
    JIRA["Jira REST v3: Components, @mentions, Watchers, Start/Due/Est, Subtasks & taskList"]
    CONF["Confluence v2: Opt-in Audit Page + Jira remotelink"]
    ROVO["Rovo Agent (DELTA Hydraulic Advisor) + rovo:mcp (8 GET Tools)"]
    TWG["Teamwork Graph & Related Context"]
  end

  DATA --> SOLVER
  UI <--> RES
  SOLVER --> UI
  RES --> KVS
  VAL --> KVS
  TRG --> JIRA
  RES --> JIRA
  RES --> CONF
  RES --> TWG
  ROVO --> RES
```

### Architecture & Trust Boundary Rationale

DELTA separates interactive 64×64 Custom UI rendering from authoritative Atlassian governance inside Forge's zero-egress Node 22 runtime. While the browser executes interactive `Float64Array` sweeps for sub-second visual inspection, the identical 2D diffusive-wave PDE solver runs server-side inside Forge resolvers for Rovo `simulate-what-if` screening bursts (`<2 s`). Every approved Decision Record binds its submitted baseline, intervention, and differential metrics to a server-verified Jira `accountId`, project role (`Incident Commanders` or admin fallback), and SHA-256 scenario hash in Forge KVS before `jira:workflowValidator` permits a `Done` transition.

---

## Atlassian Integrations

| Atlassian Capability | Purpose in DELTA | Exact Code Location |
| :--- | :--- | :--- |
| **Forge Custom UI (`jira:projectPage`, `jira:issuePanel`)** | Hosts the 2D hydraulic Command Center, Landing Page, and issue-level `DELTA Flood Mitigation Decision` card. | [`manifest.yml`](manifest.yml), [`src/components/jira/IssuePanel.tsx`](src/components/jira/IssuePanel.tsx) |
| **Proactive Workflow Gate (`jira:workflowValidator`)** | Blocks `Done` transitions unless a project-bound, human-approved Decision Record exists in Forge KVS; includes 360px validator config UI. | [`src/resolvers/workflowValidator.js`](src/resolvers/workflowValidator.js), [`src/components/jira/ValidatorConfig.tsx`](src/components/jira/ValidatorConfig.tsx) |
| **Rovo Agent & Skill (`rovo:agent`, `rovo:skill`)** | **DELTA Hydraulic Advisor** (`delta-incident-agent` / `delta-hydraulic-advisor`) explains simulation status, plan trade-offs, and refuses autonomous approval/dispatch. | [`manifest.yml`](manifest.yml), [`skills/delta-hydraulic-advisor/SKILL.md`](skills/delta-hydraulic-advisor/SKILL.md), [`src/resolvers/rovoExplanation.js`](src/resolvers/rovoExplanation.js) |
| **Atlassian MCP (`rovo:mcp`)** | Exposes 8 zero-egress, user-authorized `GET` tools (`delta-hydraulic-mcp`, verified via `authorizeRovoRead` & [`scripts/verify-rovo-mcp.mjs`](scripts/verify-rovo-mcp.mjs)) to Rovo Studio and external MCP clients. | [`manifest.yml`](manifest.yml), [`mcp/SKILL.md`](mcp/SKILL.md), [`mcp/tools.json`](mcp/tools.json), [`src/resolvers/index.js`](src/resolvers/index.js) |
| **Jira REST v3 + NIMS/ICS Dispatch** | Workload-balanced `@mention` crews + auto-Watchers, `Start/Due Date` + `Original Estimate`, `Linked work items`, plan-specific Components, and interactive ADF `taskList` subtask checklists. | [`src/resolvers/jsmDispatcher.js`](src/resolvers/jsmDispatcher.js), [`src/resolvers/crewRoster.js`](src/resolvers/crewRoster.js) |
| **Confluence v2 Audit Export** | Opt-in checkbox on decision approval publishes an audit playbook page and links it back to the Jira issue via `remotelink`. | [`src/resolvers/confluenceAudit.js`](src/resolvers/confluenceAudit.js) |
| **Teamwork Graph & Proactive Trigger** | `avi:jira:created:issue` posts one deduplicated risk summary on flood issues; `query-teamwork-graph` & `query-related-context` query Teamwork Graph + live Jira/Confluence nodes. | [`src/resolvers/proactiveTrigger.js`](src/resolvers/proactiveTrigger.js), [`src/resolvers/teamworkGraph.js`](src/resolvers/teamworkGraph.js) |

**Teamwork Graph Implementation Evidence ([`src/resolvers/teamworkGraph.js`](src/resolvers/teamworkGraph.js)):** `fetchTeamworkGraphContext` calls `api.asUser().requestTeamworkGraph(TWG_CURATED_QUERY, ...)` (`atlassianUserRecentlyViewed` for `JiraWorkItem` and `ConfluencePage` nodes) using the `read:graph:user:atlassian`, `read:graph:issue:jira`, and `read:graph:page:confluence` scopes declared in [`manifest.yml`](manifest.yml). It reports `LIVE_TEAMWORK_GRAPH` or `TWG_UNAVAILABLE` honestly (never fabricating graph nodes) and merges live Jira issues (`fetchLiveJiraNodes`) and Confluence CQL runbooks (`fetchRelatedContext`) via the `query-teamwork-graph` and `query-related-context` actions.

---

## For Judges: Codegeist 2026 Judging Criteria & Evidence

| Codegeist Criterion (20% Each) | How DELTA Delivers | Direct Evidence & Links |
| :--- | :--- | :--- |
| **Technological Implementation** | 2D CFL/diffusion-limited diffusive-wave solver (`Float64Array`, `0.00%` water-balance error), project-scoped Forge KVS with SHA-256 scenario integrity, and `0` external egress (`Runs on Atlassian`). | [2D Hydraulic Solver](src/simulation/hydraulicSolver.ts) · [Forge Resolvers](src/resolvers/index.js) · [Workflow Validator](src/resolvers/workflowValidator.js) · [Test Suite (378 Tests)](tests/) |
| **Design & UX** | **1. Simulate → 2. Decide → 3. Dispatch** Command Center with side-by-side / swipe / signed Δh comparison maps, fixed right-side `LIVE MAP INSPECTOR`, and minimalist Jira Launchpad. | [Command Center Screenshot](docs/assets/delta-command-center.png) · [Comparison Maps](docs/assets/intervention-comparison.png) · [`AppShell.tsx`](src/components/shell/AppShell.tsx) |
| **Potential Impact** | Screens hospital ambulance corridors (`≥ 30 cm` threshold) and municipal budgets using a configurable zero-harm / adverse-rise screening policy + FEMA NIMS/ICS 6–7 person Task Force subtasks. | [Hospital & Road Impact Engine](src/simulation/interventionEngine.ts) · [FEMA NIMS/ICS Crew Roster](src/resolvers/crewRoster.js) |
| **Innovation** | Physics-grounded AI governance: Rovo & 8 read-only action modules explain trade-offs and run 10-min `simulate-what-if` bursts with zero invented numbers, while human-only `jira:workflowValidator` enforces sign-off. | [Rovo Advisor Skill](skills/delta-hydraulic-advisor/SKILL.md) · [`rovo:mcp` Spec](mcp/SKILL.md) · [Custom Catchment Sandbox](src/simulation/customSandbox.ts) |
| **Presentation & Proof** | Live 04:07 YouTube demo, real application screenshots, 32-combo Step 1 ↔ Step 2 parity sweep, live `PLAT-33584` / `PLAT-33585` / `PLAT-33571` dispatches & gate verification, and automated Rovo/MCP schema parity check. | [Watch YouTube Demo (04:07)](https://youtu.be/vibGFiLO0As) · [`PLAT-33584`](https://one-atlas-xttm.atlassian.net/browse/PLAT-33584) · [`PLAT-33571`](https://one-atlas-xttm.atlassian.net/browse/PLAT-33571) · [Evidence Index](docs/competition/EVIDENCE_INDEX.md) |

---

## Verification & Testing

| Check | Result | Command / Location |
| :--- | :--- | :--- |
| **TypeScript & Resolver Lint** | `0` errors across Custom UI + Forge resolvers | `npm run lint` |
| **Automated Test Suite** | **`378 / 378` tests passing across `36` test files** | `npx vitest run --maxWorkers=1 --configLoader native` |
| **Step 1 ↔ Step 2 Physics Parity** | 32-combo storm × blockage sweep (`0` mismatches) + `0.00%` water-balance error | [`tests/simulation/step2Parity.test.ts`](tests/simulation/step2Parity.test.ts) |
| **Rovo & `rovo:mcp` Schema Parity** | All `8` `GET` tools verified against `manifest.yml`, `mcp/tools.json`, and `SKILL.md` | `npm run verify:mcp` |
| **Forge Platform Compliance** | `Runs on Atlassian` eligible, `0` external egress, `0` `forge lint` errors | `npm run build && forge lint` |
| **Live Jira Workflow Gate** | `PLAT-33571` (`To Do → Done` **BLOCKED** unlinked → linked `DEC-MXQQLAZD-0155` → **PASSED**) | `one-atlas-xttm.atlassian.net` (`PLAT`) |

---

## Data Provenance

| Dataset | Role in DELTA | Reference & Scope |
| :--- | :--- | :--- |
| **USGS 3DEP LiDAR** | Digital elevation matrix (`64 × 64` dataset at 25 m, `2.56 km²` in `EPSG:26986`; Compare Plans uses a coarsened 50 m solve for speed; Live Playback uses 25 m) for the Muddy River corridor beside the Longwood Medical Area. | [USGS 3D Elevation Program](https://www.usgs.gov/3d-elevation-program) · [`docs/architecture/USGS_SATELLITE_PROVENANCE.md`](docs/architecture/USGS_SATELLITE_PROVENANCE.md) |
| **OpenStreetMap (OSM)** | Arterial road segments, building footprints, and 5 hospital campuses (`BCH`, `BWH`, `DFCI`, `BIDMC-W`, `BIDMC-E`). | [OpenStreetMap](https://www.openstreetmap.org/) · [`src/data/bostonLongwoodCatchment.json`](src/data/bostonLongwoodCatchment.json) |
| **NOAA Atlas 14** | Standardized `104.2 mm` 50-year 6-hour rainfall benchmark (Boston Logan Station `19-0770`) plus synthetic stress profiles. | [NOAA Atlas 14 PFDS](https://hdsc.nws.noaa.gov/pfds/) *(auditable federal preparedness benchmark; not live weather)* |

---

## Scientific Limitations

- **Screening-only model:** DELTA is a rapid 2D diffusive-wave screening layer for comparative triage, not a field-calibrated engineering study.
- **No live weather or sensor feeds:** Standard runs use the NOAA Atlas 14 benchmark (`Station 19-0770`) and synthetic stress profiles (not live radar, rain gauges, or IoT telemetry).
- **Simplified culvert physics:** The Brookline culvert is modeled as an unrouted point sink with heuristic capacity rather than a field-verified conveyance curve.
- **Application-level audit records:** Decision records use project-scoped Forge KVS with SHA-256 scenario integrity hashes and backend physical-bounds/water-balance validation (not a cryptographic ledger or server-side PDE re-simulation).
- **Placement-cell exclusion in road/hospital screening:** Cells directly occupied by a candidate plan's barrier or pump footprint (e.g. `BARRIER [21, 16]` or `PUMP [38, 14]`) are excluded from road and hospital screening statistics so local barrier dry-cell artefacts do not overstate corridor or hospital clearance.
- **Grid-resolution sensitivity (50 m Compare Plans vs 25 m native, Check D1 reconciliation):** Step 2's interactive `Compare Plans` runs a coarsened 50 m (`32×32`) solve for browser responsiveness while `25 m` (`64×64`) preserves exact micro-topography. With all 3 blockages active (`disruption-brookline-culvert` 100%, `disruption-fenway-choke` 75%, `disruption-sump-loss` 100%, NOAA 50-year 104.2 mm 6 h), native 25 m reproduces the exact same ranking (`Plan Beta` Rank #1 zero-harm > `Plan Gamma` Rank #2 > `Plan Alpha` Rank #3; `Plan Custom` highest avoided volume with Commander Override), with lower magnitudes (`Baseline` `232,020 m³`, `Plan Beta` `+253 m³`, `Plan Gamma` `+141 m³`, `Plan Alpha` `+0 m³`, `Plan Custom` `+25,517 m³`). *(Note: an earlier 25 m spot-check that reported `212,698 m³` baseline and `+6,931 m³` Custom used a mistyped sump ID `disruption-longwood-sump`, leaving `DRAIN-03-LONGWOOD-WEST` open and draining ~`19,329 m³` natively.)*

---

## What DELTA Does Not Do

- **It is not a live flood forecasting system.**
- **It does not replace certified hydraulic engineering or HEC-RAS modeling.**
- **It does not autonomously approve plans or dispatch emergency crews** (Rovo/MCP is strictly read-only; human Incident Commander sign-off is mandatory).
- **Its simplified culvert model is not a field-validated hydraulic conveyance model.**
- **Modeled depth thresholds (≥ 30 cm) do not certify real-world road passability or emergency-vehicle clearance.**

---

## Local Development

```bash
npm install && npm run build
npm run lint && npx vitest run --maxWorkers=1 --configLoader native && npm run verify:mcp
forge lint && forge deploy -e development
```

---

## Repository Structure & Contributing

Every file is grouped by responsibility so contributors can navigate the physics engine, Forge backend, UI surfaces, Rovo/MCP specs, and tests without hunting through mixed directories:

```text
DELTA/
├── .github/                  # PR template & CONTRIBUTING.md guide
├── src/
│   ├── components/
│   │   ├── common/           # Shared branding, badges, and UI primitives
│   │   ├── jira/             # Jira Issue Panel & Workflow Validator config UI
│   │   ├── landing/          # Product landing page, hero, workbench & footer
│   │   ├── shell/            # 3-step Command Center shell & stage views
│   │   ├── simulation/       # Simulation controls & playback HUD
│   │   └── terrain/          # Interactive 2D flood map & split-comparison canvas
│   ├── context/              # React state & active catchment/scenario context
│   ├── data/                 # Packaged USGS 3DEP / OSM Longwood JSON & loaders
│   ├── resolvers/            # Forge resolvers, Jira dispatcher, Rovo & Confluence
│   ├── services/             # Forge bridge wrapper & environment helpers
│   ├── shared/               # Shared types and constants across UI & resolvers
│   ├── simulation/           # 2D diffusive-wave PDE solver, plans & disruptions
│   └── styles/               # Design tokens & custom CSS helpers
├── tests/                    # 36 Vitest suites (378 tests) grouped by domain
│   ├── helpers/              # Shared Forge/Jira mock harnesses
│   ├── integration/          # End-to-end governance & workspace integration tests
│   ├── resolvers/            # Dispatcher, validator, KVS & crew roster tests
│   ├── rovo/                 # Rovo read-only safety & project-scope tests
│   ├── simulation/           # Solver conservation, Step 2 parity & stress tests
│   └── ui/                   # Map, UX, catchment switching & briefing tests
├── mcp/                      # Atlassian MCP (`rovo:mcp`) tool schemas & guide
├── skills/                   # Rovo agent (`DELTA Hydraulic Advisor`) SKILL.md
├── public/                   # Static bundled assets (zero external egress)
├── scripts/                  # MCP parity verifier, solver profiler & demo driver
├── docs/
│   ├── architecture/         # Solver math spec, product plan & data provenance
│   ├── assets/               # README banner, demo GIF & verified screenshots
│   ├── audits/               # Hydraulic, platform & remediation audit records
│   ├── competition/          # Codegeist 2026 video script & evidence index
│   └── PRIVACY.md            # Zero-egress privacy & data handling statement
├── manifest.yml              # Atlassian Forge app manifest (Runs on Atlassian)
└── LICENSE                   # MIT License
```

Want to contribute? Read [`.github/CONTRIBUTING.md`](.github/CONTRIBUTING.md) and open a PR using [`.github/PULL_REQUEST_TEMPLATE.md`](.github/PULL_REQUEST_TEMPLATE.md).

---

## Deep-Dive Reference

<details>
<summary><strong>1. Workflow Breakdown: 1. Simulate → 2. Decide → 3. Dispatch</strong></summary>

* **1. Simulate ([`FloodSimulationView.tsx`](src/components/shell/views/FloodSimulationView.tsx)):** Select the **NOAA Atlas 14 50-Year 6-Hour Regional Benchmark** (`104.2 mm`) or synthetic stress profiles, toggle drain blockages, run the `64 × 64` dataset at 25 m (`2.56 km²`, `EPSG:26986`; Compare Plans uses a coarsened 50 m solve for speed; Live Playback uses 25 m), inspect cells in `LIVE MAP INSPECTOR`, run **Auto-Suggest Optimal Placement** or the **Click-Anywhere Sandbox** (or import custom JSON/GeoJSON catchments up to `2 MB`), and **Save Snapshot** to Forge KVS.
* **2. Decide ([`InterventionsView.tsx`](src/components/shell/views/InterventionsView.tsx)):** Compares **Plan Alpha** (Francis St Flood Barriers), **Plan Beta** (Muddy River Mobile Pump), **Plan Gamma** (Brookline Culvert Hydro-Jetting), and **Plan Custom** over a 6-hour (`21,600 s`) NOAA 50-year benchmark using Side-by-Side, Comparison Curtain, Swipe Slider, and Δh overlay maps. Enforces a configurable zero-harm / adverse-rise screening policy (`0 / 3 / 5 cm` Policy Tolerance; non-#1 selection triggers a **Commander Override** rationale requirement).
* **3. Dispatch ([`OperationalTicketsView.tsx`](src/components/shell/views/OperationalTicketsView.tsx)):** Minimalist Jira Launchpad dispatching **FEMA NIMS/ICS** Task Forces (6–7 person units under 1 native Jira Component Lead + least-busy JQL workload-ranked `@mention` crewmates with auto-added Jira Watchers) with ADF tables, interactive ADF `taskList` subtask checklists, `Start/Due Date: Today`, `Original Estimate` (`4h`–`6h`), `Linked work items`, plan-specific Components, and Confluence `remotelink`.

</details>

<details>
<summary><strong>2. All 8 Rovo & rovo:mcp Actions</strong></summary>

Every action enforces calling-user project read authorization (`verifyProjectReadAccess`) and accepts optional `projectKey` or `issueKey` for headless MCP clients:

1. `get-simulation-status`: stored run status, active disruptions, and `atRiskFacilities`.
2. `evaluate-interventions`: candidate plan differentials and rankings for the active scenario.
3. `get-decision-record`: retrieve a human-approved decision record by ID.
4. `simulate-what-if`: live 10-minute 2D diffusive-wave screening burst for user-supplied `rainfallScale` (`0.1–5.0`) and `blockagePercentage` (`0–100%`).
5. `list-decision-records`: list project-scoped decision records.
6. `query-teamwork-graph`: query live Jira issues alongside spatial infrastructure nodes.
7. `query-facility-dependencies`: drainage dependencies for a healthcare facility.
8. `query-related-context`: related Jira and Confluence runbook context when available.

See [`mcp/SKILL.md`](mcp/SKILL.md) and [`mcp/tools.json`](mcp/tools.json) for full input schemas.

</details>

---

## License & Original Work

DELTA is released under the **MIT License** ([`LICENSE`](LICENSE), Copyright © 2026 Noma). The 2D diffusive-wave hydraulic solver, intervention comparison engine, Forge resolvers, Rovo/MCP definitions, workflow validator, and React/TypeScript UI were created from scratch during the **Codegeist 2026** submission period (after October 27, 2026).

### AI & Media Disclosure

All live screen recordings in the demo video show the real deployed Forge application running on Jira Software Cloud, Confluence, and Atlassian Rovo. AI tools assisted with demo voiceover narration, clearly labeled illustrative concept visuals, and software development.

Third-party open-source packages (React, TypeScript, Vite, Tailwind CSS, Lucide, and `@forge/*` SDKs) are declared in [`package.json`](package.json), and public spatial/benchmark datasets are sourced from **USGS 3DEP**, **OpenStreetMap**, and **NOAA Atlas 14** as documented in [Data Provenance](#data-provenance).
