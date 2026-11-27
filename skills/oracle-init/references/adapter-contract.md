<!-- Generated from core/adapter-contract.md by scripts/sync.mjs. Edit the source, then run: node scripts/sync.mjs -->

# Adapter contract

The core never names a framework. An **adapter** answers the questions below for one test runner (plus optional framework notes). Shipped adapters: `vitest`, `playwright`, `phpunit-pest`, `pytest`. For any other stack, `oracle-init` writes `.spec-oracle/adapter.md` from `adapter-template.md`, filling every section and verifying each command by running it.

Commands use placeholders that `spec-oracle` substitutes:

| Placeholder | Value |
|---|---|
| `{files}` | Space-separated test files (quoted) |
| `{junit}` | Path of the JUnit XML report to write |
| `{changedFiles}` | Space-separated changed production files |
| `{changedFilesComma}` | Same, comma-separated |
| `{changedLines}` | Comma-separated `file:start-end` ranges of changed production lines |
| `{base}` | Base git ref |
| `{threshold}` | Mutation threshold in percent (e.g. `80`) |
| `{survivalMax}` | `100 - threshold`, for tools that fail on a survival rate |

Commands run in the suite's `dir` (default: project root); `{files}`, `{changedFiles}` and `{changedLines}` are relative to that `dir`, `{junit}` is absolute. Use `dir` for monorepos (`"dir": "frontend"`) instead of `cd frontend && …`, so commands stay portable between shells.

## Required sections

1. **Detect**: files and dependencies that identify the stack.
2. **Levels**: which levels this runner serves (unit / integration / e2e) and how suites are separated (projects, directories, markers, config files).
3. **Run**: command to run given test files and write JUnit to `{junit}`; command to run tests related to changed code (if the runner supports it); command for the whole suite.
4. **JUnit quirks**: how test names appear (free-text title or identifier), and how failures are classified. Some runners report every failing test as `<failure>` with the error type in an attribute; others emit `<error>` for exceptions. Give the `redAccept` mode: `assertion` (only assertion failures count as a valid red) or `any-failure` (any failure except compile/import errors; typical for e2e against an unbuilt UI).
5. **IDs**: how to put criterion IDs in test names for this runner.
6. **Paths**: typical implementation globs (denied to the test author), test globs (locked for the implementer), test-support globs, contract globs (allowed: type declarations, interfaces, DTOs, schemas), page-object globs.
7. **Contract view**: how the test author learns the public interface without reading bodies (generated declaration files, interface files, OpenAPI, stub generation).
8. **Isolation of state**: database reset per test, per-worker databases or tenants for parallel runs, cache clearing, clock control.
9. **Boundary fakes**: tool for intercepting outbound HTTP with stray-request failure, email/SMS capture, payment provider fakes, what must not be faked.
10. **Lint**: linters and rule sets that catch weak tests (no-assertion, conditional assertions, weak matchers, sleeps, focused/skipped tests). Command with `{files}`.
11. **Mutation**: tool, command scoped to changed lines or files, report path and format (`stryker` JSON schema, `infection` JSON, or `exit-code`), how to ignore equivalent mutants with a reason, platform caveats, typical cost.
12. **Property-based testing** (optional): library and when to use it.
13. **Strict settings**: runner options that make silent problems fail (risky tests, warnings, unhandled rejections, strict markers).
14. **Speed**: parallelism, environment choice, caching, sharding.
15. **Weak vs strong example**: one realistic weak test and its strong replacement for this stack.

## Config mapping

An adapter's commands land in `.spec-oracle/config.json`:

```json
{
  "suites": [
    {
      "name": "unit",
      "level": "unit",
      "adapter": "vitest",
      "run": "npx vitest run {files} --project unit --reporter=junit --outputFile={junit}",
      "runAll": "npx vitest run --project unit --reporter=junit --outputFile={junit}",
      "junit": ".spec-oracle/out/unit.xml",
      "redAccept": "assertion",
      "tests": ["src/**/*.test.ts"]
    }
  ],
  "mutation": {
    "command": "npx stryker run --incremental --mutate \"{changedLines}\"",
    "report": { "format": "stryker", "path": "reports/mutation/mutation.json" },
    "threshold": 80
  },
  "lint": { "command": "npx eslint {files}" }
}
```

Suite fields: `name`, `level` (`unit` | `integration` | `e2e`), `adapter`, `dir`, `run` (must contain `{files}`), `runAll`, `env` (values may use placeholders, e.g. `"PLAYWRIGHT_JUNIT_OUTPUT_FILE": "{junit}"`), `junit`, `redAccept`, `tests` (globs relative to the project root, not to `dir`; a leading `!` excludes).

Mutation fields: `command`, `dir`, `env`, `include` (production globs to mutate; default `paths.implementation`), `exclude`, `report.format` (`stryker` | `infection` | `mutmut` | `exit-code`), `report.path` (relative to the project root), `report.scopeToChangedLines` (default `true`: only mutants on changed lines count), `threshold`, `metric` (`score`, the default, counts mutants on changed lines that no test executes as survivors, because new code without a test is exactly the gap to catch; `coveredScore` ignores them and only suits audits of legacy modules).

`spec-oracle doctor --run` runs one test file per suite and checks that a JUnit report appears. Run it after every change to the config.
