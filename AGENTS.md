# AGENTS.md

Two audiences: agents **using** spec-oracle in a project, and agents **working on** this repository.

## Using spec-oracle (any agent)

spec-oracle is a set of Agent Skills in `skills/`. Load the one that fits; each `SKILL.md` lists its references.

| Task | Skill |
|---|---|
| First use in a project, config missing or broken | `skills/oracle-init/SKILL.md` |
| Turn a request or ticket into testable criteria; recover a spec from legacy code | `skills/oracle-spec/SKILL.md` |
| Write, change or fix tests; TDD; bug reproduction; legacy coverage | `skills/oracle-tests/SKILL.md` |
| Page objects for e2e | `skills/oracle-pom/SKILL.md` |
| Review or audit an existing suite; mutation survivors | `skills/oracle-audit/SKILL.md` |

Non-negotiable, whatever the agent:
1. No test without an accepted criterion ID and a literal example table.
2. Expected values are copied from the spec, never computed or taken from the code.
3. Whoever has seen the implementation does not write its tests (except `[CHAR]` refactor tests).
4. New tests fail by assertion before the implementation exists; tests stay locked while it is written.
5. Gates: `red-check`, `verify-locked`, `lint-tests --changed`, `mutate`, `trace --strict`.

### Isolation without hooks

Agents without per-subagent hooks get isolation physically:

```
node .spec-oracle/bin/spec-oracle.mjs isolate --name <slice>
# → ../<project>-oracle-<slice>: spec, contract, tests, test support, page objects; no implementation files
```

1. Start a **new session** in that folder. Load `oracle-tests` and say: "You are the test author." Pass the delegation message from the skill.
2. The test author writes the tests and commits on branch `oracle/<slice>`.
3. Back in the main tree: `git merge --no-ff oracle/<slice>`, then `red-check`, then `snapshot-tests`.
4. Implement in the main tree; `verify-locked` proves the tests were not touched.
5. `node .spec-oracle/bin/spec-oracle.mjs isolate --name <slice> --clean`.

If neither subagents nor a second session are possible, tell the human that isolation cannot be enforced before writing tests.

## Working on this repository

- Sources of truth: `core/*.md`, `adapters/*.md`, `cli/`. Generated (do not edit): `skills/*/references/`, `skills/oracle-init/scripts/cli/`.
- After any change to `core/`, `adapters/` or `cli/`: `node scripts/sync.mjs`.
- Before committing: `node --test "cli/test/*.test.mjs"` and `node scripts/sync.mjs --check` must pass; `claude plugin validate .` if manifests, agents or hooks changed.
- CLI: Node ≥ 18 ESM, **zero dependencies**, cross-platform (Windows paths, Git Bash, PowerShell). Commands with placeholders run through the shell; keep templates free of `cd … &&` (use `dir`).
- Every gate output that may reach the test author must stay value-free: no actual values, stack traces or code.
- Language of all files: English.
