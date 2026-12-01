# DELTA — Deterministic Flood Decision & Dispatch for Jira

DELTA helps an Incident Commander answer, during a storm: *which intervention protects hospital access most, and can I prove and dispatch that decision?* It runs a deterministic 2D diffusive-wave hydraulic screening model (25 m cells; active catchment preloaded with Boston Longwood / Muddy River), ranks interventions from computed physics — never invented numbers — and records the human-approved decision in Forge KVS before any field ticket exists. Decision records receive server-side physical-bounds and water-balance validation; submitted baseline, intervention, and differential metrics must match a stored KVS evaluation for the scenario hash. The backend does not re-run the PDE solver.

**Codegeist 2026 category:** Apps for Specialized Industries (municipal flood response / healthcare access). **Runs on Atlassian** (100% Forge, Forge KVS only, no external egress).

**▶ Install on your site (production):** [Install DELTA for Jira](https://developer.atlassian.com/console/install/7c4b604a-2340-4df7-8c0a-8fd8e44b7a12?signature=AYABeCQe47u101qgVFzf5ic%2FOmIAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBa0zIKcpcwUGpWN4VN1fXsgAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDCmrmRBvDOBxqJAJTAIBEIA71qho98bt9oRrKDtG%2FAzDzK2pL0K%2F51tu3D3UCey6bPA9kp1WS%2BsX9SmuvkIGv9leccsv9MkI3Jyvac0AB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgFWV2eLh5SUQLUhcovxtlrcAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMKzt9P1%2BWcspuzUauAgEQgDvRKLaxf9a3z%2F%2BqJ%2BS2YTRCNTuOTdk6zMDu%2B3v%2BTZH6lwXFxpUu5xVcZ7mAYfRzC066eSbLMvWt4T4ELQAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAdYivem%2BczY7B%2BHQnhHFKdsAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAw60VKU%2FDsz7YQHlzcCARCAO4nv7l7Lk5jgyX4mNdxaNOk9qRon5MxVCAuwk%2F0pSD8zwWDeyZh%2BvRlWqB%2B9WF%2BqnEyrBYc7G1wFhy6BAgAAAAAMAAAQAAAAAAAAAAAAAAAAAID4%2BaUSsHVcwIaHoSDiDkL%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADL6vtAteWEoOUVQI%2FaJ%2FvKCQebHgnJwu9deehmdV%2BdKxfCx1McZECKYy%2BS%2BkC9Q25KifqDWR71%2FbLG8iIfO8EZzi84%3D&product=jira) · same link with `product=confluence` installs the Confluence side. Privacy: [PRIVACY.md](PRIVACY.md).

**Judge test in 3 steps (3 minutes):** 1) Open **DELTA Engine** in any Jira project → **02 Simulation** → **▶ Run Simulation** → **Save Snapshot**. 2) **04 Decision** → **Approve Decision** (tick *Publish audit page to Confluence*, leave Space Key blank) → **05 Work Orders** → **DISPATCH LIVE JIRA ISSUE** and open the real ticket. 3) In **Rovo Chat** ask *DELTA Hydraulic Advisor*: “What is the current flood simulation status?” — full admin setup (Rovo group, MCP toggle, workflow gate) is in *Judge & Admin Setup* below. Internal engineering docs live in [`docs/archive/`](docs/archive/).

## Architecture

```mermaid
flowchart LR
  UI[Jira Project Page / Issue Panel] --> R[Forge Resolver]
  R --> S[Hydraulic Solver + Intervention Engine]
  R --> K[(Forge KVS: decisions / work orders)]
  R --> J[Jira REST: project roles, live issues, dispatch]
  R --> T[Teamwork Graph: spatial nodes + live Jira nodes]
  R --> C[Confluence audit export - opt-in]
  RV[Rovo Agent + rovo:mcp tools] --> R
  W[jira:workflowValidator] --> K
```

- **Dynamic project scoping:** approvals, links, dispatch, and the workflow gate bind to the project from Forge invocation context (or the linked issue), not a hard-coded key. All seven Rovo read actions verify project access as the calling Jira user before reading project data; headless clients must provide a project key or issue context.
- **Authorization:** approval writes use Jira project role `Incident Commanders` (direct or verified-group membership), with the existing Administrators fallback only when that role is not configured. Workflow validators separately default to requiring `Incident Commanders`, with validator-level Administrators fallback disabled and standard strictness; configure these per workflow rule.
- **Jira Work Order dispatch:** human-triggered only and uses Jira REST API v3 to create a Jira issue in Jira or Jira Service Management projects. A Work Order counts as dispatched only when Jira returns a real issue key; the UI shows its clickable browse link. Nothing is fabricated outside Forge.
- **Audit:** Confluence export is an opt-in checkbox (OFF by default) on decision approval; the space key is optional/editable and otherwise the first available Confluence space is auto-discovered.

## Setup (judge demo site)

```bash
npm install
npm run build
forge deploy
forge install --demo-site   # or: forge install --site <your-site> --product jira
```

In the target project, optionally create a project role named `Incident Commanders` and assign commanders (directly or via a group). Attach the **DELTA Decision Record Approval Gate** (`jira:workflowValidator`) to the intended transition (for example, *Done*), then configure the required approver role, optional Administrators fallback, and strictness policy in Jira's workflow rule settings. If the workflow is shared, set its target project key so other projects using that workflow bypass this DELTA gate. An unconfigured validator blocks transitions.

> Judges: toggle DELTA's MCP tools ON in app settings to use them from Rovo / an MCP client.

## Judge & Admin Setup (3 Minutes) — live-verified on one-atlas-xttm.atlassian.net
1. **Enable Rovo Agent Access**: Admin → **AI and Rovo → Agents → DELTA Hydraulic Advisor → Add to group** → add your Jira users group (e.g. `jira-users-<site>`). Required after install/major upgrade — with no group assigned the agent is invisible in Rovo Chat. Verified: agent reappears in the picker and runs live DELTA tool calls.
2. **Enable Atlassian MCP (`rovo:mcp`)**: Admin → **Connected Apps → delta-decision-engine → Tools** → toggle **Expose tools to MCP-compatible apps** ON. Then any MCP client (Copilot/Claude/Cursor) can call the tools in `mcp/SKILL.md`.
3. **Attach Proactive Workflow Gate**: Project Settings → **Workflows → Edit workflow → Done** transition (Any status) → **Validate details → Add rule → Marketplace Rules → DELTA Decision Record Approval Gate → Add → set target project key if the workflow is shared → Update workflow**.
4. **Verify Full Gate (Block → Pass)**: move an unlinked flood issue to *Done* — it is blocked (HTTP 400, *"DELTA Gate Blocked: …cannot transition without an approved mitigation plan"*, verified live on PLAT-33511). Then in DELTA approve a Decision Record **linked to that exact issue key** and retry — the transition passes. The gate checks Forge KVS for an approved, project-bound record for that issue key only.

## Verify

```bash
npm run lint && npm test && npm run build && forge lint
```

## Championship upgrades (Codegeist 2026)
Full plan: `docs/competition/championship-upgrades.md`. In one line each:
1. **Click-Anywhere Sandbox** (Simulation screen): enable, pick Pump/Barrier/Blockage + strength + rainfall scale, click any cell — the real 2D solver recomputes and reports avoided volume + adverse cells (screening representation). Golden Journey is untouched unless you place an action.
2. **Proactive trigger + panel snapshot**: creating a flood/drainage Jira issue posts one deduped DELTA risk comment (honest `NO_RUN` if no run is stored); the issue panel shows a compact flood-impact snapshot with a deep link back to the DELTA Engine.
3. **Teamwork Graph + related context**: live Jira nodes plus best-effort Teamwork Graph and Confluence runbook context (`query-related-context`); unavailable sources report `*_UNAVAILABLE`, never fabricated nodes.
4. **Governance Settings + judge seed**: header **Settings** drawer (Forge KVS) with commander role, dispatch issue type, Confluence space, trigger toggle — and **Create Sample Flood Incident** for a 30-second fresh-site test.
5. **External `rovo:mcp` proof**: exact tool keys are in `mcp/SKILL.md`; `node scripts/verify-rovo-mcp.mjs` prints the 20-second external-agent (Copilot/Claude/Cursor) verification sequence to record for the demo video.

> Demo truth note: on the stored NOAA run the solver ranks **Plan Beta** first — the demo script follows the solver, and every number shown comes from a solver run or Forge KVS.
