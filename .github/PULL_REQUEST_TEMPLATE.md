## Summary

<!-- Briefly describe what this PR changes and why. -->

## Type of Change

- [ ] Bug fix (non-breaking change fixing an issue)
- [ ] Feature (non-breaking change adding functionality)
- [ ] Hydraulic solver / dataset / physics update
- [ ] Atlassian Forge / Jira / Rovo / MCP integration
- [ ] Documentation or repository hygiene

## Architectural Invariants Check

- [ ] Preserves `Runs on Atlassian` (zero external egress, no new `permissions.external`)
- [ ] Keeps Rovo / `rovo:mcp` actions strictly read-only (human Incident Commander sign-off required)
- [ ] Preserves `25.0 m × 25.0 m` (`2.56 km²`) grid & mass-balance conservation (`0.00%` error)

## Verification

Run all five checks locally and confirm they pass:

- [ ] `npm run lint`
- [ ] `npx vitest run --maxWorkers=1 --configLoader native`
- [ ] `npm run build`
- [ ] `npm run verify:mcp`
- [ ] `forge lint --non-interactive`

## Screenshots (if UI changed)

<!-- Attach before/after screenshots if applicable. -->
