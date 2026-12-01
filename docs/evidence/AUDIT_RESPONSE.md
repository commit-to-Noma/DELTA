# Audit response evidence index

## Scope and provenance

The freeze baseline is commit `051830000e63df69ad8d6efc925bd84e852afcf6`. The external audit report and its complete claim list were not present in the repository; this index maps the claims named in the task and the related local evidence. It does not treat an unrecorded live observation as verified.

## Claim-by-claim evidence

| Claim | Local evidence and test proof | Assessment |
|---|---|---|
| Boston Longwood solver uses anisotropic EPSG:26986 cell spacing; area, face fluxes and conservation use both dimensions. | `src/data/bostonLongwoodCatchment.json:19-26`; `src/data/catchmentLoader.ts:255-260`; `src/simulation/hydraulicSolver.ts:57-85,127-128,226-274,414-425`. Tests: `tests/hydraulicSolver.test.ts:27-104` cover anisotropic mass conservation, y-face velocity, and square-grid compatibility. | Verified in code/tests. `25.2 × 34.0 = 856.8 m²` per solver cell; compared with the former 25 × 25 assumption this is +37.1%. For equal head drop, y slope is 25.2/34 = 0.7412 of the former square-cell slope, and the Manning velocity factor is √(25.2/34) = 0.8609. These are geometry/formula deltas, not field-performance claims. The existing 1,600 × 1,600 m projected overlay bounds are deliberately retained and are not the solver extent; do not present them as matching the anisotropic cell dimensions. |
| Existing canonical scenario hashes remain verifiable after the grid change. | `src/resolvers/simulationValidation.js:12-67`; persisted simulation version at `src/resolvers/index.js:131-151`; decision compatibility at `src/resolvers/decisionStorage.js:155-170,279-320`. Tests: `tests/architecturalRemediation.test.ts:133-177` verify v2 geometry parameters, the frozen v1 digest, unknown-version rejection, and persisted version; `tests/workOrderWorkflow.test.ts:405-410` verifies legacy decision hash preservation. | Verified. New records use v2; unversioned records are checked against v1 and v2, and verified legacy decisions retain their v1 hash/version. |
| A custom non-Boston grid can be imported and solved without being displayed as Boston geography. | Parser/solver: `src/simulation/customSandbox.ts:49-153,187-218`; import and explicit error/reset/run controls: `src/components/shell/views/FloodSimulationView.tsx:94-160,567-586`; sample: `src/data/sampleCatchmentPreset.json`. Tests: `tests/championshipUpgrades.test.ts:38-68` include a solver run, a GeoJSON FeatureCollection, and three invalid inputs. | Verified by unit tests. Invalid imports block the custom run and require an explicit Boston reset; custom-grid output is not plotted over the Boston map. |
| The initial landing bundle was reduced from 390.18 kB to 341.23 kB at freeze. | Lazy-loaded landing route: `src/App.tsx:7-9,56-58`. The 390.18 → 341.23 kB figures are the freeze-build measurements supplied for this audit; no build log or size report was committed with the freeze tree. | Architecture is inspectable; the historical byte measurements are reported, not independently reproducible from a persisted freeze artifact. Re-run the freeze build if those exact numbers are contested. |
| `PLAT-33511` workflow gate has live cloud proof. | `docs/competition/EVIDENCE_INDEX.md:17`; `docs/competition/HANDOVER.md:97`; local validator tests in `tests/workflowValidator.test.ts:132-159` and `tests/dynamicProjectAndLivePlatform.test.ts:54-60`. | The local evidence records a live HTTP 400 block. It explicitly says the linked-record pass was not recorded; do not claim a completed Blocked→Linked→Unlocked live sequence. |
| Confluence page `4161537` is live-verified. | `docs/competition/EVIDENCE_INDEX.md:18` records that a Confluence audit page was generated but not visually inspected; no local occurrence or verification artifact for page ID `4161537` was found. | User-supplied claim only; page ID and content remain unverified here. |
| Teamwork Graph (TWG) is live-verified. | Implementation: `src/resolvers/teamworkGraph.js:24-71`; parser/mock coverage: `tests/rovoAndTeamworkGraph.test.ts:199-206`. `docs/competition/EVIDENCE_INDEX.md:15` and `docs/competition/HANDOVER.md:102` state that logs did not establish a live return. | Code path and mocked tests are verified; a live TWG response is not. |
| An Atlassian-side v1 MCP gateway callback confirms the integration. | No callback note, trace, or response artifact was found in the repository. | User-supplied/unverified. No callback details are asserted by this response. |

## Architecture decision: retain the shared UI/Rovo resolver

**Decision (recorded here):** keep the shared resolver entry point for Custom UI and Rovo actions; do not split the action path into a duplicate handler in this batch. The action-key dispatch is in `src/resolvers/index.js:503-529`; resolver and Rovo invocation coverage is in `tests/forgeResolver.test.ts:85-160`. The archived smoke-test report describes the dual-mode handler and its action tests at `docs/archive/FORGE_INTEGRATION_SMOKE_TEST.md:24-25,74-75`.

This minimizes duplicated authorization and response behavior. The historical smoke-test report is supporting repository evidence, not a fresh live-platform check performed for this audit. No separate pre-existing ADR was located; this entry records the decision rather than retroactively claiming one existed.

## Freeze build-size note

The freeze change lazy-loads the landing page (`src/App.tsx:7-9`) so it can ship as a separate chunk. The requested size comparison is **390.18 → 341.23 kB** for the main bundle, with the landing chunk reported separately as **50.10 kB**. These measurements came from the freeze build output; that output was not preserved as a tracked artifact.

## Batch 3 verification

On the completed Batch 3 tree: `npm test` passed **286/286 tests (26 files)**; `npm run lint` passed; `npm run build` passed; and `forge lint --approve MAJOR_VERSION_RULE` reported **No issues found**. This later build's main entry chunk is **351.48 kB** and its separately emitted landing chunk is **50.10 kB**; these are not the freeze measurements above. Vite emitted browser-externalization notices for Forge API modules (`async_hooks`, `fs`, `path`, and `crypto`) but the build completed successfully.
