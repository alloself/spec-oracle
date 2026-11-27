---
name: oracle-audit
description: Audit an existing test suite of any size for tests that pass without checking anything - missing or weak assertions, status-only and visible-only checks, mock-only verification, recomputed or snapshot oracles, orphan tests without a criterion, and tests that cover code but kill no mutants - through a funnel of static lint, traceability, per-module mutation testing and focused review of only the flagged tests. Also translates surviving mutants into behavioral gaps without leaking code to the test author. Use when asked to review, audit or assess test quality, to find useless or fake tests, before trusting a legacy suite, or when a mutation gate reports survivors.
---

# oracle-audit

Nobody can read thousands of tests. The funnel narrows the suite down to the few tests that need a human or an auditor's judgment, and gives each a verdict.

## Hard rules

1. **Never delete or rewrite tests automatically.** The audit produces verdicts; changes go through oracle-tests (strengthen, needs-spec) or the human (delete).
2. **Survivors never reach the test author.** Translate each into a behavioral gap first (below).
3. **Verdicts cite evidence**: lint rule IDs, mutation survivors, trace results, or a named semantic smell from `references/smells.md`.
4. **The auditor reads code but writes nothing except reports** (`.spec-oracle/out/`).

`so` = `node .spec-oracle/bin/spec-oracle.mjs` (run **oracle-init** first if it is missing).

## The funnel

### Stage 1: static, whole suite (seconds to minutes)

```
so lint-tests --all --audit --no-fail          # → .spec-oracle/out/audit-lint.json
so trace --all                                 # → .spec-oracle/out/trace.json
```
- `lint-tests` finds `no-assertion`, `tautology`, `weak-only`, `status-only`, `mock-call-only`, `conditional-assertion`, `sleep`, `focused`, `visible-only`, `recomputed-oracle`, `snapshot-oracle`, `index-locator`, `assert-in-page-object`, `missing-id` (`references/smells.md`). Add the adapter's own linter output.
- `trace` lists orphan tests (no criterion ID), tests citing unknown IDs, and criteria without tests.
- Rank files by error-severity findings per test.

### Stage 2: mutation per module (minutes per module; schedule it)

Pick modules in this order: domain/business rules first, then modules with many stage-1 errors, then modules with recent bug fixes. For each:

```
so mutate --whole --files <module source files>      # → .spec-oracle/out/survivors.json
```
Copy `survivors.json` to `.spec-oracle/out/audit-mutation-<module>.json` before the next module. Survivor density (survivors per 100 lines) ranks modules; tests that execute a module but kill none of its mutants are **dead oracles**.

### Stage 3: focused review (only flagged tests)

Review a test only if: it has an error-severity finding, or it is a dead oracle, or it is an orphan in a domain module. For each, read the test and, where needed, the code, and give one verdict:

| Verdict | When | Next step |
|---|---|---|
| `keep` | Assertions check spec-level outcomes with literal values; finding was a false positive | Note why |
| `strengthen` | Right behavior, weak oracle | Behavioral gap → oracle-tests (`cover` mode) with the criterion ID |
| `needs-spec` | No criterion, or the expected value cannot be traced to a spec | oracle-spec recover mode → human confirms → oracle-tests |
| `delete` | Tautology, duplicate, tests a removed behavior, or tests implementation details only | Human approves; then remove |

Write `.spec-oracle/out/audit-report.md` (summary table per module, verdict counts, top risks) and `.spec-oracle/out/audit.json` (`[{file, test, verdict, evidence, gap}]`).

## Translating survivors into behavioral gaps

Used in every slice (oracle-tests step 7) and in audits. Input: one entry of `survivors.json` (`file`, `line`, `mutator`, `replacement`) plus the code.

1. Read the code around the line. Ask: *which observable behavior differs between the original and the mutant?* Find the smallest input that tells them apart.
2. Map it to a criterion ID in the spec (`so trace --json` lists criteria).
3. Write the gap in spec language, with no code, identifiers, line numbers or values the spec does not already contain:
   - Good: "CART-003: no test asserts the shipping charged when the subtotal is exactly 100.00."
   - Good: "CHK-005: the declined-card error message is not asserted, only that an error appears."
   - Bad: "Line 42 `>=` mutated to `>` survives." (leaks code)
   - Bad: "Assert that `calcShipping(100)` returns 0." (leaks the internal function and the expected value)
4. Classify:
   - The spec already defines the behavior and has the example → gap goes to the test author.
   - The spec does not cover it (the code has a behavior the spec never mentions) → question to the human ("The code treats subtotals of exactly 100.00 specially. What should happen?"). The answer goes into the spec first.
   - **Equivalent mutant** (no input can tell them apart, e.g. a mutated log message, an unobservable cache size) → mark ignored with the tool's mechanism and a one-line reason.
5. Report: `{survivor, criterion, gap, route: author|human|equivalent, reason}` in `.spec-oracle/out/gaps.json`.

## Semantic review checklist (stage 3 and slice audits)

- [ ] **Mirror test**: assertions restate the code's branches instead of the spec's examples.
- [ ] **Wrong level**: browser test for pure logic; unit test for a persistence rule with the DB mocked.
- [ ] **Over-mocking**: own modules replaced by doubles; would the test pass with the real code deleted?
- [ ] **Happy path only**: boundary or error examples in the spec without tests.
- [ ] **Eager test**: one test covers several criteria; split by ID.
- [ ] **Mystery guest**: the verdict depends on fixture data defined far away.
- [ ] **Page-object assertions**: business checks hidden in page objects.
- [ ] Quick check: replace the function under test with a constant. Would the test still pass?

## References

- `references/smells.md`: rule catalog and semantic smells
- `references/assertions.md`: weak → strong replacements
- `references/oracles.md`: forbidden derivations of expected values
- `references/doubles.md`: what may be faked
- `references/traceability.md`: IDs, orphans, `[CHAR]`
- `references/workflow.md`: where the auditor sits in the slice cycle
- `references/adapter-*.md`: mutation tool per stack, ignore syntax for equivalent mutants
