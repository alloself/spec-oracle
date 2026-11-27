<!-- Generated from core/speed.md by scripts/sync.mjs. Edit the source, then run: node scripts/sync.mjs -->

# Speed

Fast tests get run; slow tests get skipped, retried and distrusted. Speed is a design constraint, not an optimization pass.

## Suite design
- Push every behavior to the lowest level that observes it (`levels.md`). Most tests are unit or integration.
- e2e covers critical journeys only; each journey once, plus its key negative path.
- Separate suites per level (projects, directories, markers) so the inner loop runs only unit + related integration tests.

## Per test
- No sleeps or fixed waits anywhere. Use fake clocks and retrying assertions.
- No network in unit tests; outbound HTTP faked at the boundary in integration tests.
- Set up data through factories/builders with only the fields the criterion needs; through the API for e2e, never through the UI.
- Authenticate once per worker (stored session state), not per test; one dedicated UI login test.
- Reuse expensive immutable setup at file or worker scope; never share mutable state.

## Runner
- Parallel by default (workers/processes); tests must be order-independent. Shuffle order periodically to find hidden dependencies.
- Per-worker databases or tenants for integration and e2e.
- Reuse the test database between local runs; rebuild in CI when migrations change.
- Run only related tests while iterating (`related`/`--changed`/impact analysis), the full suite before declaring a slice done.
- Shard e2e and large integration suites in CI.

## Mutation testing cost control
- Changed lines only, per slice. Incremental mode where the tool supports it.
- Only tests related to the mutated file.
- Static/type-check filtering to drop non-compiling mutants.
- Full-module runs only in the audit (scheduled), never in the inner loop.

## Agent speed
- Load only the adapter for the suite in play.
- Run single test files with machine-readable output (JUnit) instead of reading long logs.
- Prefer failure-only reporters in the agent loop.
