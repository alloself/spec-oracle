<!-- Generated from core/smells.md by scripts/sync.mjs. Edit the source, then run: node scripts/sync.mjs -->

# Test smells catalog

Rule IDs match `spec-oracle lint-tests` output. The scanner is heuristic and language-agnostic; the adapter's linter (ESLint plugins, PHPStan rules, ruff) catches more. The auditor uses this catalog for semantic review of what tools cannot decide.

| ID | Severity | Smell | Detection hint | Fix |
|---|---|---|---|---|
| `no-assertion` | error | Test body contains no assertion | Test block with zero assertion calls | Assert the criterion's outcome; if the assertion lives in a helper, name the helper `assert*`/`expect*` |
| `tautology` | error | Assertion can never fail | `expect(true).toBe(true)`, `assertTrue(true)`, `assert True`, comparing a value to itself | Delete or replace with a real outcome |
| `weak-only` | error | Every assertion in the test is a weak matcher | Only `toBeDefined/Truthy/Falsy`, `not.toBeNull`, `assertNotNull/NotEmpty`, `is not None` | Assert exact values (see `assertions.md`) |
| `status-only` | error | HTTP/API test checks only the status code | Status assertion with no body/JSON/read-back assertion in the same test | Assert body values and read state back |
| `visible-only` | warn | e2e test checks only visibility, URL or count > 0 | Only `toBeVisible`/`toHaveURL`/`toBeAttached`/count | Assert exact text/value on the specific entity |
| `mock-call-only` | error | Only assertions are on doubles' calls | `toHaveBeenCalled*`, `assert_called*`, `shouldHaveReceived`, `expects(...)` with no outcome assertion | Assert the outcome; keep call verification only for unmanaged boundaries |
| `recomputed-oracle` | warn | Expected value is computed, not literal | Arithmetic, `.reduce/.map`, or a call into application code inside the expected argument | Copy the literal from the spec example |
| `snapshot-oracle` | warn | Snapshot is the only assertion | `toMatchSnapshot`/`assertMatchesSnapshot` alone | Explicit assertions; at most a small reviewed inline snapshot |
| `conditional-assertion` | error | Assertions inside `if`/loop/`try` in a test | Control flow wrapping assertions in a test body | Parametrize; one path per test |
| `sleep` | error | Fixed waits | `sleep(`, `setTimeout` in tests, `waitForTimeout`, `time.sleep`, `usleep` | Fake clock, retrying assertions, explicit wait-for-condition |
| `skipped` | warn | Disabled test left in the suite | `.skip`, `xit`, `markTestSkipped`, `@pytest.mark.skip` without reason | Fix or delete; record the reason and a criterion ID if kept |
| `focused` | error | Focused test hides the rest of the suite | `.only`, `fit`, `@group focus` | Remove |
| `force-action` | warn | UI action bypasses actionability checks | `{ force: true }` | Fix the UI state or locator |
| `index-locator` | warn | Positional locator | `.nth(`, `.first()`, `.last()`, `:nth-child`, XPath `[1]` | Scope from a container by text/role |
| `assert-in-page-object` | warn | Business assertion inside a page object | Assertion in a page-object file other than readiness guards | Move the assertion into the test |
| `missing-id` | info | Test name carries no criterion ID | Name without a token matching the ID pattern | Add `[ID]` from the spec (legacy tests: audit first) |

## Semantic smells (auditor only)

These need judgment and code access:
- **Mirror test**: assertions restate the implementation's branches rather than the spec's examples.
- **Wrong level**: browser test for pure logic; unit test for a persistence rule with the DB mocked.
- **Mystery guest**: test depends on fixture data defined far away that determines the verdict.
- **Eager test**: one test checks several unrelated criteria; split by criterion ID.
- **Assertion roulette**: many assertions with no message, so a failure does not say which criterion broke.
- **Happy path only**: criterion has boundary or error examples that no test covers.
- **Over-mocking**: own classes replaced by doubles, so the test passes with the real code deleted.
- **Dead oracle**: test covers code (coverage) but kills no mutants.

Quick check for any test: replace the production function with one returning a constant, or delete its body. If the test still passes, it is a tautology.
