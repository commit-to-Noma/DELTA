# DELTA — Demo Video Script (Target 3:45–4:15, Hard Limit 5:00)

Format: **Live screen recording + AI voiceover (TTS) + short on-screen overlay text (3–6 words)**.
Record on `one-atlas-xttm.atlassian.net` (`PLAT` / `EO`, `development` **v8.93.0** at `a578c62`).

### Winning Golden Demo Scenario (Solver-Verified Baseline)
- **Storm:** `NOAA Atlas 14 50-Year 6-Hour Regional Benchmark` (`Station 19-0770`, **`104.2 mm`**)
- **Blockages:** All **3** enabled (`Brookline Avenue Culvert` 100%, `Fenway Emerald Necklace` 75%, `Longwood Low Basin Sump` 100%)
- **Auto-Suggest Placement (`Plan Custom`):** `Mobile Pump [38, 14]` + `Flood Barrier [21, 16]`
- **Baseline → After (`Plan Custom`, Commander Override on `25.0 m × 25.0 m` `2.56 km²` grid):** `231,161 m³ → 184,017 m³` (**`+47,144 m³` avoided**), `1` corridor protected & `1` hospital access screening improved, localized diversion **`+3.0 cm`** across **`~0.25 ha`** (`4` cells)
- **4-Plan Step 2 Breakdown:** `Plan Alpha` (`+0 m³`) · `Plan Beta` (**`+695 m³`**, Rank #1 Zero-Harm) · `Plan Gamma` (**`+457 m³`**) · `Plan Custom` (**`+47,144 m³`**, Commander Override)
- **Step 3 FEMA NIMS/ICS Mobilization:** **`Total Mobilized: 20 responders · 3 Task Forces`** (`Priority: Highest · Due: Today`):
  - `Mobile Pump Crew` (`Nomathemba Ncube`, **`6 personnel`** — BWSC EFS / Water Sector, FEMA NIMS Type 1–2 trailer-mounted diesel dewatering pumps `3,000–4,200 GPM`, `8"–10"` suction)
  - `Flood Barrier Crew` (`Mitch Davis`, **`7 personnel`** — Boston PWD + BPD Liaison, modular aluminum post-and-plate barriers, water-filled PVC bladders, sandbag seal kit, BPD road-closure & hospital-corridor clearance)
  - `Culvert Jetting Crew` (`Alana Grant`, **`7 personnel`** — BWSC Operations, Vactor vacuum truck, high-pressure hydro-jetting/flusher truck, backhoe & dump truck)

---

| Time | Live On-Screen Actions | AI Voiceover Script | On-Screen Overlay Text |
| --- | --- | --- | --- |
| **0:00–0:25** | Open **DELTA Engine** in Jira project `PLAT` to show the **DELTA Landing Page** (`01 // THE MUNICIPAL REALITY` → `03 // THE ENGINE + RECORD`), then click **Open Command Center →**. | "When flash floods hit a medical district, one wrong drain decision can cut off hospital access. DELTA is a deterministic 2D flood decision engine inside Atlassian Jira: DELTA owns the USGS 3DEP and NOAA Atlas 14 physics math, while Jira, Confluence, and Rovo own the people, FEMA ICS Task Force dispatch, playbooks, and governance." | `2D Flood Physics Inside Jira` |
| **0:25–1:10** | On **1. Simulate**, confirm `50-Year Storm · 104.2 mm`, toggle all **3** blockages (`Brookline` 100%, `Fenway` 75%, `Longwood Sump` 100%), hover `DFCI` / `BCH` to show `LIVE MAP INSPECTOR`, click **Auto-Suggest Optimal Placement** (`Mobile Pump [38, 14]` + `Flood Barrier [21, 16]`), toggle **Unmitigated** vs **With Placements**. | "In Step 1, we run the NOAA Atlas 14 50-year storm—104.2 millimeters—with all three field-reported drain blockages active. Hovering any hospital streams telemetry into the Live Map Inspector without covering the map. Auto-Suggest places a mobile pump and flood barrier, cutting surface floodwater by over 47,000 cubic meters." | `Step 1: 47,144 m³ Avoided` |
| **1:10–2:00** | Click **Compare Plans (Step 2) →**, show all 4 cards (`Plan Alpha` `+0 m³`, `Plan Beta` `+695 m³` Rank #1 Zero-Harm, `Plan Gamma` `+457 m³`, `Plan Custom` `+47,144 m³`, auto-saved snapshot pill for Rovo), toggle **Comparison Curtain** & **Signed Δh Overlay**, scroll to **Hospital & Road Access Impact**, click `Plan Custom` → **Approve Decision** (`Commander Override`, `+3.0 cm` across `~0.25 ha` / `4` cells), tick **Publish audit page to Confluence**, and confirm. | "Step 2 compares all four plans over the same screening window: Alpha at zero, Beta at plus 695 cubic meters as Rank 1 zero-harm, Gamma at plus 457, and Plan Custom at plus 47,144 cubic meters—68 times more water removed—protecting a corridor and improving hospital access screening. Following Boston's downstream-diversion rule, we execute a logged Commander Override for the 3.0-centimeter deflection across 0.25 hectares and publish the audit playbook to Confluence." | `Step 2: Plan Custom · Override` |
| **2:00–2:55** | Click **Dispatch in Jira (Step 3) →**, show the minimalist Launchpad card (`Total Mobilized: 20 responders · 3 Task Forces`, `Start/Due: Today · Est: 4–6h · Watchers & Linked Issues`), click **Dispatch to Jira**, then open the created **`PLAT-*`** ticket. Show `Priority: Highest`, `Start/Due Date`, `Original Estimate`, plan-specific Jira Components, `Linked work items`, auto-added Watchers, ADF Task Force & `@mention` Crew Roster table, **Subtasks** with interactive **ADF `taskList` checkboxes**, linked **Confluence** playbook, and the **DELTA Flood Mitigation Decision** Issue Panel. | "Step 3 is a minimalist Jira Launchpad. It ranks every assignable teammate by live JQL workload, pairs named @mention crews, adds them as Jira Watchers, sets Start Date, Due Date, and Original Estimate for Calendar and Timeline, links related open flood issues, and spawns role-specific Subtasks with interactive native Jira checklists—plus live hydraulic telemetry right inside the Issue Panel." | `Step 3: 20 Responders · 3 Task Forces` |
| **2:55–3:20** | Open an unlinked `PLAT` issue (`PLAT-33510`) and attempt to move it to **Done** → show red **`DELTA Gate Blocked`**. | "Governance is enforced by Jira itself. Attempting to close an unapproved flood ticket triggers DELTA's Forge workflow validator and blocks the transition until a human-approved, project-bound decision is linked." | `Enforced Jira Workflow Gate` |
| **3:20–3:55** | Open **Ask Rovo** → select **DELTA Hydraulic Advisor**, ask *"What is the current flood simulation status for project PLAT?"* and *"What if rainfall is 1.5x and Brookline culvert is 70% blocked in PLAT?"* → highlight live drainage math, `atRiskFacilities`, and the 10-minute screening disclosure. | "Finally, Rovo's DELTA Hydraulic Advisor exposes eight zero-egress tools. It reads our saved snapshot with at-risk hospitals and runs live 10-minute 2D what-if bursts—returning real drainage math while explicitly disclosing screening limits and never bypassing human approval." | `Live Rovo What-If Hydraulics` |
| **3:55–4:10** | Return to **DELTA Engine** overview (`Runs on Atlassian`). | "Deterministic physics, FEMA-aligned dispatch, human-approved governance, and native Jira execution—running 100% on Atlassian." | `Runs on Atlassian · Human-Approved` |

---

## Devpost Screenshot Gallery Checklist (8 Shots)

1. **Landing Page Hero & Architecture** (`DELTA Engine` project page overview)
2. **Step 1 `1. Simulate`** (`50-Year 104.2 mm` + all 3 blockages + `LIVE MAP INSPECTOR` + `AUTO PUMP [38, 14]` & `AUTO BARRIER [21, 16]`)
3. **Step 2 `2. Decide`** (`Signed Δh Overlay` / `Comparison Curtain` + 4-plan cards + `Boston Children's Hospital: ACCESSIBLE CLEARED`)
4. **Commander Override & Confluence Audit Page** (`Commander Override` modal `+2.4 cm / ~0.34 ha` + published `EO` Confluence audit/playbook page)
5. **Step 3 Minimalist Jira Launchpad** (`Total Mobilized: 20 responders · 3 Task Forces` + 4-column `Jira Dispatch Split` table)
6. **Live `PLAT-*` Parent Ticket & Multi-Role Subtasks** (`Priority: Highest`, `Start/Due Date: Today`, `Original Estimate`, `Linked work items`, auto-Watchers, plan-specific Components, `@mention` Crew Roster ADF table, Subtasks with interactive ADF `taskList` checklists, Confluence `remotelink`)
7. **Issue Panel & Workflow Gate** (Dark-themed `DELTA Flood Mitigation Decision` panel + `DELTA Gate Blocked` banner on unlinked `Done`)
8. **Rovo `DELTA Hydraulic Advisor`** (Live `get-simulation-status` + `simulate-what-if` with real drainage, `atRiskFacilities`, and 10-minute screening disclosure)
