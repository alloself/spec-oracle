---
name: oracle-init
description: Set up spec-oracle in a project of any stack - detect languages, test runners (Vitest, Playwright, PHPUnit, Pest, pytest, others), the spec store (spec-kit or Archcore) and mutation tools; write .spec-oracle/config.json with one suite per test level, isolation paths and gate commands; vendor the zero-dependency gate CLI into .spec-oracle/bin; verify every command by running it; optionally add a git pre-commit hook and CI job. Use when spec-oracle skills are used in a project for the first time, when .spec-oracle/config.json is missing or broken, when a new test runner or service is added, or when asked to set up test gates, mutation testing or test isolation.
---

# oracle-init

Makes the other spec-oracle skills work in this project. Nothing here writes tests.

## Hard rules

1. **Ask before installing anything** (npm/composer/pip packages, `archcore init`, git hooks, CI files). Propose, then wait for a yes.
2. **Every command in the config must be verified** by `doctor --run`. An unverified command makes every gate silently useless.
3. **Never guess paths for a Django/Laravel/Symfony app.** Confirm with the human which folders are implementation; isolation depends on it.
4. The CLI is vendored, not installed globally: `.spec-oracle/bin/spec-oracle.mjs` (commit it, so every agent and CI uses the same version).

## Steps

1. **Locate the bundled CLI**: `<this skill's directory>/scripts/cli/spec-oracle.mjs` (needs Node ≥ 18). If Node is missing, tell the human: the gates need Node even in PHP or Python projects.
2. **Detect**:
   ```
   node <skill-dir>/scripts/cli/spec-oracle.mjs detect
   ```
   It prints stacks per manifest (`package.json`, `composer.json`, `pyproject.toml`, …), the adapters it knows for them, the spec source, and a suggested config.
3. **Spec store.** `spec source: none` → ask the human: "May I run `archcore init` to keep acceptance criteria?" (or set up spec-kit if they prefer). Do not continue to tests without a store; oracle-spec needs one.
4. **Write the config**: `node <skill-dir>/scripts/cli/spec-oracle.mjs detect --write`. Then review `.spec-oracle/config.json` with the human:
   - `suites`: one per level and runner (`unit`, `integration`/`php`/`py`, `e2e`). `dir` for monorepo packages. `tests` globs are relative to the project root.
   - `paths.implementation+`: every source folder of the app (Django apps such as `orders/**`, Laravel `app/**`, `resources/**`, Symfony `src/**`, `templates/**`). Anything not allowed is denied to the test author anyway (`isolation.default: "deny"`), but the list makes messages and mutation scoping precise.
   - `paths.contracts+`: where interfaces, DTOs, OpenAPI files and type declarations live. The test author can read only these, so the contract must be there.
   - `paths.testSupport+`, `paths.pageObjects+` if the project uses other folders.
   - `mutation`: command, report format, threshold (default 80). See the adapter's section 11.
   - `base`: the branch slices are compared against (`origin/main`, `main`, `develop`).
   Field reference: `references/adapter-contract.md`.
5. **Vendor the CLI**: `node <skill-dir>/scripts/cli/spec-oracle.mjs install` → `.spec-oracle/bin/`, plus `.spec-oracle/.gitignore` (ignores `out/`). From now on: `node .spec-oracle/bin/spec-oracle.mjs …`.
6. **Verify**: `node .spec-oracle/bin/spec-oracle.mjs doctor --run`. It runs one test file per suite and checks the JUnit report. Fix until all checks pass. Typical fixes: wrong `dir`, runner not installed, JUnit option name differs by version, DB not available for integration tests.
7. **Mutation tool** (if missing): propose the install from the adapter (`@stryker-mutator/core` + `@stryker-mutator/vitest-runner`; `infection/infection` + PCOV; `mutmut` on Linux/macOS/WSL or `cosmic-ray` on native Windows). After a yes, install and run `mutate` once on a small changed file to confirm the report path.
8. **Unknown stack** (no shipped adapter): copy `references/adapter-template.md` to `.spec-oracle/adapter.md`, fill every section for this runner, put its commands into the config, and verify with `doctor --run`.
9. **Optional, ask first**:
   - `install --git-hook`: pre-commit runs `lint-tests --staged --severity error`.
   - `install --ci github` or `--ci gitlab`: a CI job with lint, trace and the mutation gate; adjust its setup steps to the stack.
10. **Agent harness**:
    - Claude Code with the spec-oracle plugin: subagents and hooks come with the plugin. Check the hook works: a test-author read of an implementation file must be denied (`echo '{"agent_type":"spec-oracle:test-author","tool_name":"Read","tool_input":{"file_path":"<abs path to a source file>"},"cwd":"<project root>"}' | node .spec-oracle/bin/spec-oracle.mjs hook` prints a deny).
    - Other agents (Codex, Cursor, Gemini CLI, …): add the snippet below to the project's `AGENTS.md`. Isolation uses `spec-oracle isolate` worktrees.

## AGENTS.md snippet for the project

```markdown
## Tests (spec-oracle)
- Tests are written with the spec-oracle skills: oracle-spec (criteria), oracle-tests (slice cycle), oracle-pom (page objects), oracle-audit.
- Never write tests for code you can see. The test author works in an isolated worktree:
  `node .spec-oracle/bin/spec-oracle.mjs isolate --name <slice>` and a new session in that folder.
- Gates before a slice is done: red-check, verify-locked, lint-tests --changed, mutate, trace --strict.
```

## What the config controls

| Key | Used by |
|---|---|
| `suites[].run`, `junit`, `redAccept`, `tests` | `red-check`, `doctor` |
| `paths.*`, `isolation` | hook guard/lock, `isolate`, `verify-locked`, lint file selection |
| `mutation` | `mutate` |
| `lint.command` | `lint-tests` (adapter linter) |
| `ids.pattern` | trace, red-check, lint `missing-id` |
| `specSource` | trace, doctor |
| `smells.disable`, `smells.severity` | `lint-tests` |

## References

- `references/adapter-contract.md`: every config field and placeholder
- `references/adapter-vitest.md`, `references/adapter-playwright.md`, `references/adapter-phpunit-pest.md`, `references/adapter-pytest.md`
- `references/adapter-template.md`: for any other runner
- `references/spec-sources.md`: spec-kit vs Archcore
- `references/levels.md`: which suites a project needs
- `references/speed.md`: keeping gates fast
