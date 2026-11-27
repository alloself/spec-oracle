<!-- Generated from core/principles.md by scripts/sync.mjs. Edit the source, then run: node scripts/sync.mjs -->

# Principles

A test is worth exactly as much as its **oracle**: the source of the expected value it compares against. A test whose oracle is the implementation can only confirm that the code does what it does. It cannot find a bug that already exists; it can only freeze it.

## The failure this repo exists to prevent

An agent implements a feature, reads its own code, and writes tests. The expected values are copied from the code (`> 100` in the code becomes "100 → shipping 4.90" in the test). Every test passes, the bug is now protected by the suite, and a later correct fix will be "caught" as a regression.

Research summary (sources in `docs/research-notes.md` of the spec-oracle repository; not needed at runtime):
- LLM-written assertions match *actual* behavior far more often than *intended* behavior.
- When the code under test is buggy, LLM-generated tests detect bugs ~47% worse.
- ~80% of test patches in agent-authored PRs carry weak or no oracle signal.
- Generate → run → keep-what-passes loops turn current behavior, bugs included, into the spec.

## Two independent axes of test quality

| Axis | Question | Enforced by |
|---|---|---|
| **Oracle correctness** | Where did the expected value come from? | Spec written before tests; test author isolated from implementation; literal expected values copied from spec examples |
| **Oracle strength** | Would the test fail if the behavior broke? | Red check (test fails before implementation); lint for weak assertions; mutation testing on changed lines |

Isolation alone is not enough: a blind author can still write `toBeDefined()`. Mutation alone is not enough: a strong assertion of the wrong value kills mutants and still encodes the bug. Both axes are required.

## Non-negotiable rules

1. **Spec first.** Every test traces to a criterion ID in an accepted spec. No criterion, no test. If a needed behavior is not in the spec, ask the human; do not invent it.
2. **Literal oracles.** Expected values are literals taken from the spec's example table. Never compute them with production code, helpers from the code under test, or a re-implementation of the formula.
3. **Author isolation.** The agent that writes tests sees the spec, the public contract (types, signatures, endpoints, PageObject API) and existing test support. It never sees function bodies of the code under test.
4. **Red before green.** A new test must fail for an assertion reason before the implementation exists (or against current code when behavior changes). A test that passes against a stub proves nothing.
5. **Tests are locked during implementation.** The implementer makes tests green without editing them. If a test looks wrong, the implementer reports it; a human or auditor decides.
6. **Mutation gate.** Changed lines of production code must reach the mutation-score threshold. Surviving mutants are translated into behavioral gaps by an auditor who may read the code; the test author receives only the behavioral description.
7. **Business language.** Test bodies read like the spec. UI and infrastructure details live in PageObjects, fixtures and builders.
8. **Fast by default.** Push each behavior to the lowest level that can observe it. Unit tests run in milliseconds, integration tests in tens of milliseconds, e2e covers only critical journeys.

## What isolation does not mean

The test author knows the domain, the spec, the public interface, existing fixtures, factories and PageObjects. It does not see branches, constants, internal formulas or private helpers of the code under test.

## When isolation is not used

- **Refactor** (behavior must not change): characterization tests may be written with the code visible. Tag them as characterization; they assert current behavior on purpose.
- **Bugfix**: the bug report is the oracle. Isolation stays on; the reproduction test must be red first.
