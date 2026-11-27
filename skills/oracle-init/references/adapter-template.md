<!-- Generated from adapters/_template.md by scripts/sync.mjs. Edit the source, then run: node scripts/sync.mjs -->

# Adapter: <runner name>

> Copy to `.spec-oracle/adapter.md` and fill every section. Every command must be verified by running it (`spec-oracle doctor --run`). Leave nothing as "TBD": an unverified command breaks the gates silently.

## 1. Detect
- Manifest / dependency that identifies the stack:
- Config files:

## 2. Levels
| Level | Served? | How the suite is separated (directory, project, marker, config file) |
|---|---|---|
| unit | | |
| integration | | |
| e2e | | |

## 3. Run
| Purpose | Command (placeholders: `{files}`, `{junit}`) |
|---|---|
| Given files → JUnit | |
| Related to changed code (optional) | |
| Whole suite → JUnit | |

Working directory (`dir`) if not the project root:

## 4. JUnit quirks
- How a test name appears in `<testcase name>` (free-text title? identifier? class + method?):
- Assertion failure looks like (element, `type` attribute, message start):
- Exception / import / setup error looks like:
- File that fails to load appears as:
- `redAccept`: `assertion` | `any-failure` (why):
- Extra `redCheck.assertionPatterns` / `errorPatterns` needed (regex):

## 5. IDs
How to put `CART-003` into a test name so it reaches the JUnit report:

```
<example>
```

## 6. Paths
| Key | Globs |
|---|---|
| implementation (denied to the test author) | |
| tests (locked for the implementer) | |
| testSupport (factories, fixtures, helpers) | |
| contracts (allowed: interfaces, DTOs, schemas, declarations) | |
| pageObjects | |

## 7. Contract view
How the test author learns the public interface without reading bodies (declaration files, interfaces, OpenAPI, generated stubs):

## 8. Isolation of state
- Database reset per test:
- Parallel workers (separate DBs / schemas / tenants):
- Caches, queues, files:
- Clock control:

## 9. Boundary fakes
| Boundary | Tool | Stray-call protection |
|---|---|---|
| Outbound HTTP | | |
| Email / SMS | | |
| Payments | | |
| Time / randomness | | |

Must NOT be faked (managed dependencies: your DB, your queues in sync mode, your own modules):

## 10. Lint
Rules that catch weak tests (no assertion, conditional assertion, weak matchers, sleeps, focused/skipped tests):

```
lint command with {files}
```

## 11. Mutation
- Tool:
- Command scoped to changed lines (`{changedLines}`) or files (`{changedFiles}`):
- Report path and format (`stryker` | `infection` | `mutmut` | `exit-code`):
- Marking an equivalent mutant (with a reason):
- Platform caveats:
- Typical cost for a slice:

## 12. Property-based testing (optional)
Library, and the criteria it fits (invariants: round-trips, ordering, idempotence, totals):

## 13. Strict settings
Options that make silent problems fail (tests without assertions, warnings, unhandled errors, unknown markers, random order):

## 14. Speed
Parallelism, environment choice, caching, sharding:

## 15. Weak vs strong example

Weak:
```
```

Strong (literal values from the spec example table, observable outcome, ID in the name):
```
```
