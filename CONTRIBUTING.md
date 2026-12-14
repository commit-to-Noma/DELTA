# Contributing to DELTA

Thank you for contributing to **DELTA (Decision Engine for Local Terrain & Action)**. We welcome pull requests that improve hydraulic accuracy, Atlassian Forge/Jira/Rovo/MCP integrations, accessibility, test coverage, and documentation.

---

## 1. Local Setup (3 Commands)

**Prerequisites:** Node.js 20+, npm, and Atlassian Forge CLI (`npm install -g @forge/cli`).

```bash
git clone https://github.com/commit-to-Noma/DELTA.git && cd DELTA
npm install
npm run build
```

To test inside an Atlassian Cloud developer site:

```bash
forge lint --non-interactive
forge deploy -e development
```

---

## 2. Repository Layout

See the annotated tree in [`README.md#repository-structure`](README.md#repository-structure) for where each subsystem lives:

- `src/simulation/` — 2D diffusive-wave solver, intervention evaluation, disruption modeling, and work-order planning
- `src/resolvers/` — Forge backend resolvers, Jira dispatcher, workflow validator, Rovo actions, and Confluence export
- `src/components/` — React UI grouped by surface (`landing/`, `shell/`, `jira/`, `terrain/`, `simulation/`, `common/`)
- `tests/` — Vitest suites grouped by domain (`simulation/`, `resolvers/`, `rovo/`, `ui/`, `integration/`, `helpers/`)
- `mcp/` & `skills/` — Rovo agent prompt skill and `rovo:mcp` tool schemas
- `docs/` — Architecture specs (`architecture/`), Codegeist materials (`competition/`), media (`assets/`), and audit records (`audits/`)

---

## 3. Core Architectural Invariants (Required for All PRs)

1. **Preserve `Runs on Atlassian` (Zero External Egress):** Never add `permissions.external` entries or external network fetches to `manifest.yml` or runtime code. All physics, spatial data, and storage run inside Atlassian Forge (`Forge KVS`).
2. **Human-in-the-Loop Governance:** Rovo (`DELTA Hydraulic Advisor`) and `rovo:mcp` actions must remain strictly read-only. Never allow an AI tool to approve a Decision Record or dispatch a Jira crew.
3. **Dataset & Grid Consistency:** The Boston Longwood catchment uses `64 × 64` square `25.0 m × 25.0 m` cells (`2.56 km²` in `EPSG:26986`). Any solver or dataset change must preserve `0.00%` water-balance conservation.
4. **Honest Screening Disclosures:** Keep all modeled outputs explicitly labeled as planning-level screening estimates, never field-verified engineering certifications.

---

## 4. Pre-PR Verification Checklist

Every pull request must pass all five checks with `0` errors before review:

```bash
npm run lint
npx vitest run --maxWorkers=1 --configLoader native
npm run build
npm run verify:mcp
forge lint --non-interactive
```

When you are ready, open a Pull Request using the template in [`.github/PULL_REQUEST_TEMPLATE.md`](.github/PULL_REQUEST_TEMPLATE.md).
