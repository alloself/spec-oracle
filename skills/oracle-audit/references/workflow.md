<!-- Generated from core/workflow.md by scripts/sync.mjs. Edit the source, then run: node scripts/sync.mjs -->

# Workflow

## Roles

| Role | Sees | Writes | Never |
|---|---|---|---|
| **orchestrator** (main agent) | Everything | Spec drafts (with the human), delegation messages, gate runs | Writes tests itself; passes implementation details to the test author |
| **test-author** | Spec, contract (types, signatures, endpoints, PO interface), test support (fixtures, factories, builders, POs), test configs | Test files | Reads bodies of the code under test; runs code |
| **implementer** | Everything | Production code, PO locator definitions, contract stubs | Edits test files |
| **test-auditor** | Everything | Reports only | Edits anything |
| **pom-author** | UI code, running app | Page objects | Writes tests or business assertions |

How roles are realized:
- **Claude Code**: plugin subagents `spec-oracle:test-author`, `:implementer`, `:test-auditor`, `:pom-author`. Plugin hooks enforce isolation and test locking.
- **Any other agent**: the test author works in an isolated worktree created by `spec-oracle isolate --name <slice>` (it physically contains no implementation files), in a separate session started in that folder. Commit the tests there, merge the `oracle/<slice>` branch back, then continue in the main tree. The implementer works in the main tree; `spec-oracle verify-locked` proves it did not touch tests. Without hooks, nothing stops a careless implementer from editing tests; the lock check catches it afterwards.

## Modes

| Mode | Oracle | Isolation | Red check expects |
|---|---|---|---|
| **new** feature | Spec written before code | On | Red against contract stubs |
| **change** existing behavior | Updated spec criteria | On | New/changed tests red against current code |
| **cover** legacy code | Spec recovered from code and **confirmed by the human** | On (author sees the confirmed spec, not the code) | Green; a red test is a possible bug → human |
| **bugfix** | Bug report turned into a criterion with an example | On | Red against current code (reproduces the bug) |
| **refactor** | Current behavior | Off (characterization tests, tagged `[CHAR]`) | Green |

## The slice cycle

A slice is one user story or spec section: 3–7 criteria.

1. **Criteria and contract.** Load the slice's criteria from the spec source. Every criterion needs an ID, a level and an example table with literal values. Fix the contract: function signatures/types, endpoints and payload shapes, PO interface. Missing examples → stop, run the spec skill, ask the human.
2. **Scaffold** (implementer; new mode only). Create contract stubs that compile and return type-correct **wrong** values (empty list, 0, empty string, a fixed dummy object), never throw. For UI: routes render an empty page; POs exist with contract locators.
3. **Write tests** (test-author, isolated). Delegation message contains only what is in the template below.
4. **Red check.** `spec-oracle red-check --suite <s> --ids <IDs> --expect red`. Every criterion has ≥ 1 test; every new test fails with an assertion failure (not an import/syntax/setup error, not a pass). Violations go back to the test author with the printed advice (kind + test name; never values, stack traces or code). When the check passes: `spec-oracle snapshot-tests` locks the test files.
5. **Implement** (implementer). Make the slice green. Tests are locked. If a test seems wrong, report: criterion ID, input, expected per spec, actual, and why the spec might be wrong. The orchestrator asks the human.
6. **Gates.**
   - `spec-oracle verify-locked` — no test file changed since step 4.
   - Related suites green.
   - `spec-oracle lint-tests --changed` — no error-severity smells in new tests.
   - `spec-oracle mutate` — mutation score on changed production lines ≥ threshold.
7. **Survivors** (test-auditor). For each surviving mutant, the auditor writes a **behavioral gap** without code: "No example asserts the result when subtotal is exactly 100.00", "Error message for an expired card is not asserted". Then:
   - The spec already defines the behavior → gap goes to the test author as a new test request for that criterion ID.
   - The spec is silent → question to the human; after an answer the spec gets a new example or criterion.
   - The mutant is equivalent (cannot change behavior) → auditor marks it ignored with a reason.
8. **Slice audit** (test-auditor). `spec-oracle trace` for the slice IDs (no uncovered criteria), semantic smells review, PO rules. Then commit and start the next slice.

## Delegation message to the test author (template)

Pass exactly this, nothing else. Do not paraphrase the implementation, do not mention how something is computed.

```
Mode: <new|change|cover|bugfix>
Slice: <name>
Criteria: <ID list>
Spec files: <paths to spec / scenario documents>
Level per criterion: <ID: unit|integration|e2e>
Contract: <paths to contract files: types/interfaces/DTOs/OpenAPI/page objects>
Suite and adapter: <suite name> / <adapter name>
Test location: <directory or file naming convention>
Existing test support: <fixture/factory/PO paths>
```

## Delegation message to the implementer (template)

```
Make these tests green without modifying them: <test files>
Criteria: <IDs> in <spec files>
Contract: <paths>; do not change public signatures.
If a test contradicts the spec or looks wrong: stop and report, do not edit it.
```

## Commands used in the cycle

All commands read `.spec-oracle/config.json`. Run from the project root.

```
node .spec-oracle/bin/spec-oracle.mjs red-check --suite unit --ids CART-001,CART-002 --expect red
node .spec-oracle/bin/spec-oracle.mjs snapshot-tests            # record test-file hashes before implementation
node .spec-oracle/bin/spec-oracle.mjs verify-locked             # compare after implementation
node .spec-oracle/bin/spec-oracle.mjs lint-tests --changed
node .spec-oracle/bin/spec-oracle.mjs mutate
node .spec-oracle/bin/spec-oracle.mjs trace --ids CART-001,CART-002 --strict
```
