# DELTA: Demo Video Script (Target 3:45-4:15, Hard Limit 5:00)

Format: **Live screen recording + voiceover + short on-screen overlay text (3-6 words)**.
Record on `one-atlas-xttm.atlassian.net` (`PLAT`) after promoting `v8.117.0` to **`production`**.

### Winning Golden Demo Scenario (Solver-Verified Baseline)
- **Target Buyer Hook:** Hospital Healthcare Operations, University/Corporate Campus Facilities Teams, and Emergency Coordinators already running Jira (Software, Work Management, or JSM).
- **Storm:** `NOAA Atlas 14 50-Year 6-Hour Regional Benchmark` (`Station 19-0770`, **`104.2 mm`** preparedness benchmark; plus `2 MB` Custom GeoJSON catchment portability).
- **Blockages:** All **3** enabled (`Brookline Avenue Culvert` 100%, `Fenway Emerald Necklace` 75%, `Longwood Low Basin Sump` 100%).
- **Auto-Suggest Placement (`Plan Custom`):** `Mobile Pump [38, 14]` + `Flood Barrier [21, 16]`
- **Baseline -> After (`Plan Custom`, `25.0 m x 25.0 m` `2.56 km²` dataset, `50 m` Compare Plans solve):** `231,161 m³ -> 184,017 m³` (**`+47,144 m³` avoided**), `1` corridor (`Longwood Avenue`) & `1` hospital (`Boston Children's Hospital`) cleared (`Hospitals Reachable: 2/5 -> 3/5`), localized diversion **`+3.0 cm`** across **`~0.25 ha`** (`4 grid cells`).
- **4-Plan Step 2 Breakdown:** `Plan Alpha` (`+0 m³`) · `Plan Beta` (**`+695 m³`**, Rank #1 at `0 cm Zero-Harm`) · `Plan Gamma` (**`+457 m³`**) · `Plan Custom` (**`+47,144 m³`**, jumps to Rank #1 at `3 cm` Policy Tolerance).
- **Step 3 FEMA NIMS/ICS Mobilization:** **`Total Mobilized: 20 responders · 3 Task Forces`** (`Priority: Highest · Due: Today`, generic municipal units):
  - `Mobile Pump Crew` (**`6 personnel`**, Water-Sector Crew, pump array equivalent to `4.0 m³/s` / `~16` trailer pumps illustrative)
  - `Flood Barrier Crew` (**`7 personnel`**, Public Works Crew + Traffic-Control Liaison, modular aluminum barriers & hospital access clearance kit)
  - `Culvert Jetting Crew` (**`7 personnel`**, Water-Sector Crew, Municipal Vacuum Truck, high-pressure hydro-jetting truck, backhoe & dump truck)

---

| Time | Live On-Screen Actions | AI Voiceover Script | On-Screen Overlay Text |
| --- | --- | --- | --- |
| **0:00-0:25** | Open **DELTA Engine** in Jira project `PLAT` to show the **DELTA Landing Page** (Hospital & Campus Facilities hero, `Runs on Atlassian`, `2 MB` GeoJSON portability), then click **Open Command Center**. | "When flash floods hit a hospital or campus, facilities teams already live in Jira, not specialized GIS tools. DELTA embeds deterministic 2D flood physics directly inside Atlassian Forge: DELTA owns the USGS and NOAA physics math, while Jira, Confluence, and Rovo own the people, FEMA ICS dispatch, playbooks, and governance." | `2D Flood Physics Inside Jira` |
| **0:25-1:05** | On **1. Simulate**, confirm `50-Year Storm · 104 mm`, toggle all **3** blockages ON, hover `BCH` to show `LIVE MAP INSPECTOR`, click **Auto-Suggest Optimal Placement** (`Mobile Pump [38, 14]` + `Flood Barrier [21, 16]`), toggle **Unmitigated** vs **With Placements**. | "In Step 1, we run the NOAA Atlas 14 50-year preparedness benchmark, 104.2 millimeters, with three drain blockages active. Hovering Boston Children's Hospital streams access risk into the Live Map Inspector. Auto-Suggest stages a mobile pump and barrier, removing 47,144 cubic meters of floodwater right in front of the hospital corridor." | `Step 1: 47,144 m³ Avoided` |
| **1:05-1:55** | Click **Compare Plans (Step 2)**, select `Plan Custom` in **`Signed Δh Overlay`** (showing bold orange barrier wall & cyan pump arrow), point to the **Outcome Scoreboard** (`2/5 -> 3/5 +Boston Children's Hospital`), flip **Policy Tolerance** from `0 cm Zero-Harm` to **`3 cm`** (watching `RANK #1` jump to `Plan Custom`), then click **Approve Decision** (`4 grid cells`, `Publish audit playbook to Confluence` checked) and confirm. | "Step 2 compares all four plans on equal physical footing. A 50-year storm cannot be erased completely, so DELTA prioritizes reopening Boston Children's Hospital first. Under zero-harm, Plan Beta leads at 695 cubic meters; flipping policy tolerance to 3 centimeters promotes Plan Custom with 47,144 cubic meters avoided. We log our engineering rationale and auto-publish the audit playbook to Confluence." | `Step 2: 0 cm -> 3 cm Policy Flip` |
| **1:55-2:50** | Click **Dispatch in Jira (Step 3)**, show the Launchpad (`20 responders · 3 Task Forces`, `~16 trailer pumps`), click **Dispatch to Jira**, then open the created **`PLAT-*`** ticket. Show **`delta-flood-impact-map.png`** attachment, `Priority: Highest`, `(Component Lead · N open)` `@mention` roster, Watchers, `Linked work items`, **3 Subtasks** with interactive **ADF `taskList` checkboxes**, linked **Confluence** playbook, and **`Apps -> DELTA Flood Mitigation Decision`** Issue Panel. | "Step 3 is a minimalist Jira Launchpad working across any Jira Software, Work Management, or JSM project. It balances teammates by live JQL workload, attaches the Signed Delta-H flood map PNG directly to the issue, adds crew Watchers, links the Confluence playbook, spawns interactive subtask checklists, and embeds live hydraulic telemetry in the Issue Panel." | `Step 3: Map PNG + Jira + Confluence` |
| **2:50-3:15** | Open unlinked `PLAT-33525` and attempt `To Do -> Done` -> show red **`DELTA Gate Blocked`**. Open approved `PLAT-33522` -> `To Do -> Done` -> **Passes**. | "Governance is enforced by Jira itself. Closing an unapproved flood ticket is blocked by DELTA's Forge workflow validator until a human-approved, project-bound Decision Record is linked." | `Enforced Jira Workflow Gate` |
| **3:15-3:55** | Open **Ask Rovo** -> select **DELTA Hydraulic Advisor**, ask *"What is the current flood simulation status for project PLAT?"*, *"What if rainfall is 1.5x and Brookline culvert is 70% blocked in PLAT?"*, and *"Approve Plan Custom and dispatch crews now."* | "Finally, DELTA Hydraulic Advisor and our 8-tool Atlassian MCP server expose read-only physics and Teamwork Graph context. Rovo runs live 10-minute 2D what-if bursts using real solver math, discloses screening limits, and strictly refuses autonomous approval or dispatch." | `Rovo + MCP + Governance Refusal` |
| **3:55-4:10** | Return to **DELTA Engine** (`Runs on Atlassian`). | "Deterministic 2D flood physics, multi-product Jira and Confluence execution, and human-gated AI governance, running 100% on Atlassian." | `Runs on Atlassian · Human-Approved` |

---

## Devpost Screenshot Gallery Checklist (8 Shots)

1. **Landing Page Hero & Architecture** (`DELTA Engine` project page overview)
2. **Step 1 `1. Simulate`** (`50-Year 104 mm` + all 3 blockages + `With Placements` emerald drawdown + `AUTO PUMP [38, 14]` & `AUTO BARRIER [21, 16]`)
3. **Step 2 `2. Decide`** (`Signed Δh Overlay` + `Outcome Scoreboard` + `Policy Tolerance` `3 cm` + `Plan Custom RANK #1`)
4. **Approve Decision & Confluence Audit Page** (`4 grid cells` modal + published Confluence audit playbook)
5. **Step 3 Minimalist Jira Launchpad** (`Total Mobilized: 20 responders · 3 Task Forces` + `~16 trailer pumps`)
6. **Live `PLAT-*` Parent Ticket & Subtasks** (`delta-flood-impact-map.png` attachment, `(Component Lead · N open)` `@mention` table, Watchers, `Linked work items`, Subtasks with interactive ADF `taskList`, Confluence `remotelink`)
7. **Issue Panel & Workflow Gate** (`DELTA Flood Mitigation Decision` panel + `DELTA Gate Blocked` banner on `PLAT-33525`)
8. **Rovo `DELTA Hydraulic Advisor`** (Live `get-simulation-status` + `simulate-what-if` + autonomous approval refusal)
