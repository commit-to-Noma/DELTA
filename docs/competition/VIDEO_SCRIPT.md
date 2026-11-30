# DELTA — Demo Video Script (target 4:30, hard limit 5:00)

Record on `one-atlas-xttm.atlassian.net` (dev v5) for UI, mention production install. Replace `[LIVE: …]` with the numbers on screen at recording time — never narrate stale figures.

| Time | Scene | Say / do |
|---|---|---|
| 0:00–0:30 | Hook | "When a storm chokes city drainage, hospital access roads flood while dispatch works blind. DELTA is a deterministic 2D flood decision engine inside Jira: simulate, compare interventions, a human commander approves, and Jira dispatches the work — with an immutable audit trail." Show Longwood map, 5 hospitals. |
| 0:30–1:10 | Stage 1–2 Simulation | Pick storm stress, ▶ Run, zoom/pan map, smooth water + flow arrows toward corridors. "Real USGS terrain, 64×64 physics solver, mass-conserving — not a mock." |
| 1:10–1:50 | Disruption + Sandbox | Toggle Brookline culvert blockage; then Sandbox ON, drop a pump on the map, show recomputed avoided volume `[LIVE: m³]`. |
| 1:50–2:30 | Stage 3 Interventions | Compare Plans Alpha/Beta/Gamma, pick recommended plan, show trade-offs (avoided volume, peak depth, adverse cells). Ask Rovo starter: "Compare the flood interventions…" |
| 2:30–3:10 | Stage 4 Decision | Stage 4 Executive Card → Approve Decision, tick Publish to Confluence, Confirm & Record. Open the Confluence `EO` audit page: metrics table, scenarioHash, SHA-256 verify. |
| 3:10–3:50 | Stage 5 Dispatch | DISPATCH LIVE JIRA ISSUE → open the created ticket + Issue Panel snapshot. Show proactive trigger comment on a flood issue. |
| 3:50–4:10 | Workflow gate | Move unlinked `PLAT-33511` to Done → red DELTA Gate Blocked (HTTP 400). Link approved record → Done passes. |
| 4:10–4:30 | MCP + close | 20s external MCP clip: Copilot/Claude calls `get-simulation-status` live. Close: "Runs on Atlassian. Human-approved. Auditable. Install link in the description." |

## Capture checklist ( Devpost gallery )
Map zoom/flow arrows · Sandbox pump placement · Executive Summary + SHA-256 badge · Confluence page · Live dispatch ticket · Gate blocked banner · MCP client response.
