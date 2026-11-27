# spec-oracle

**Tests that verify the spec, not the implementation.** Agent Skills, Claude Code subagents and hooks, and a zero-dependency gate CLI for unit, integration and e2e tests in any stack.

## The problem

An agent implements a feature, reads its own code, and writes tests. The expected values come from the code: `> 100` in the code becomes "100 → shipping 4.90" in the test. Every test passes, the bug is now protected by the suite, and nobody can review thousands of such tests by hand. Research agrees: LLM oracles match *actual* rather than *expected* behaviour, and most agent-written test patches carry weak or no oracle signal ([sources](docs/research-notes.md)).

## The idea

A test is worth as much as its **oracle**, the source of its expected value. spec-oracle checks two separate things:

| Axis | Question | Enforced by |
|---|---|---|
| Oracle correctness | Where did the expected value come from? | Acceptance criteria with literal example tables written **before** code; a test author **isolated** from the implementation |
| Oracle strength | Would the test fail if the behaviour broke? | **Red before green** (assertion failures against stubs); **locked tests** during implementation; **lint** for weak assertions; **mutation testing on changed lines** |

Mutation survivors go to an auditor who can read the code. The auditor translates them into behavioral gaps ("no test asserts the shipping when the subtotal is exactly 100.00"), so the loop never leaks code to the test author.

## The slice cycle

```
spec criteria + examples ──► contract stubs ──► test-author (isolated) ──► red-check
        ▲                                                                     │ snapshot-tests
        │ human answers                                                       ▼
   spec question ◄── test-auditor ◄── mutate ◄── lint-tests ◄── verify-locked ◄── implementer
                     (survivors → behavioral gaps → test-author)
```

A slice is 3–7 criteria. Each step has a gate command; see [core/workflow.md](core/workflow.md).

## Skills

| Skill | Use it to |
|---|---|
| `oracle-init` | set up a project: detect the stack and spec store, write `.spec-oracle/config.json`, vendor the CLI, verify every command |
| `oracle-spec` | write or harden criteria (IDs, levels, literal example tables) in spec-kit or Archcore; recover a spec from legacy code, confirmed by the human |
| `oracle-tests` | run the slice cycle for new features, changes, bug fixes, legacy coverage, refactors |
| `oracle-pom` | write page objects: contract-first for new UI or from the live accessibility tree; business assertions stay in tests |
| `oracle-audit` | audit an existing suite of any size: lint → trace → per-module mutation → focused review with verdicts |

Each skill is self-contained (`SKILL.md` + `references/`), so it works with any agent that reads Agent Skills.

## Stacks

The core is driver-agnostic; adapters fill an [adapter contract](core/adapter-contract.md):

| Adapter | Levels | Mutation |
|---|---|---|
| [Vitest](adapters/vitest.md) (TS/JS, Vue/React components) | unit, integration | StrykerJS, changed lines |
| [Playwright](adapters/playwright.md) (any backend) | e2e with page objects | n/a (journeys are traced) |
| [PHPUnit / Pest](adapters/phpunit-pest.md) (Laravel, Symfony) | unit, integration | Infection `--git-diff-lines` |
| [pytest](adapters/pytest.md) (Django, DRF, FastAPI) | unit, integration | mutmut (Linux/macOS/WSL), cosmic-ray (Windows) |

For any other runner, `oracle-init` fills [adapters/_template.md](adapters/_template.md) and verifies it. The gates only need JUnit XML, which nearly every runner emits.

## Install

### Claude Code (plugin: skills + subagents + enforcing hooks)

```
claude plugin marketplace add <path-or-git-url-of-this-repo>
claude plugin install spec-oracle@spec-oracle
```

You get the skills (`/spec-oracle:oracle-tests`, …), the subagents `spec-oracle:test-author`, `spec-oracle:implementer`, `spec-oracle:test-auditor`, `spec-oracle:pom-author`, and a `PreToolUse` hook:
- **test-author**: denied reads of implementation files, coverage and mutation reports, a project-wide grep, shell, web and nested agents; may write tests and test support only.
- **implementer / pom-author**: denied edits to test files, including shell edits.
- **test-auditor**: may write only into `.spec-oracle/out/`.

The main session and other agents are unaffected.

### Other agents (Codex, Cursor, Gemini CLI, …)

Copy `skills/*` into your agent's skills directory, or point it at [AGENTS.md](AGENTS.md). Without hooks, isolation is physical: `spec-oracle isolate --name <slice>` creates a sparse git worktree that contains the spec, the contract and tests but **no implementation files**. Run the test author in a new session there. `verify-locked` catches test edits afterwards.

### In a project

Ask your agent to run **oracle-init**, or do it by hand:

```
node <spec-oracle>/cli/spec-oracle.mjs detect           # what is here, suggested config
node <spec-oracle>/cli/spec-oracle.mjs detect --write   # .spec-oracle/config.json
node <spec-oracle>/cli/spec-oracle.mjs install          # vendor the CLI into .spec-oracle/bin
node .spec-oracle/bin/spec-oracle.mjs doctor --run      # verify every command
```

Requires Node ≥ 18 (also in PHP and Python projects) and git.

## CLI

`node .spec-oracle/bin/spec-oracle.mjs <command>`

| Command | Does |
|---|---|
| `detect [--write]`, `doctor [--run]`, `install [--git-hook] [--ci github\|gitlab]` | setup |
| `red-check --suite S --ids A,B [--expect red\|green]` | runs the tests, parses JUnit; each test must fail by **assertion** (not error, not pass); every ID covered; value-free advice for the author |
| `snapshot-tests` / `verify-locked` | hash locked test files after the red check; fail if any changed |
| `lint-tests [--changed\|--staged\|--files]` | weak-test smells: no assertion, tautology, weak-only, status-only, mock-only, visible-only, recomputed or snapshot oracle, conditional assertions, sleeps, focus/skip, index locators, assertions in page objects, missing IDs |
| `mutate [--whole]` | mutation tool scoped to changed production lines; threshold gate; `survivors.json` for the auditor |
| `trace [--ids] [--strict]` | criteria ↔ tests: uncovered criteria, criteria without examples, orphan tests, unknown IDs |
| `isolate --name S [--clean]` | sparse worktree for a blind test author |
| `hook [guard\|lock\|readonly]` | Claude Code `PreToolUse` hook |
| `changed [--sources] [--format]` | changed files and line ranges vs base |

## Repository layout

```
core/         stack-agnostic rules (principles, levels, oracles, assertions, doubles, page objects, smells, traceability, workflow, spec sources, adapter contract, speed)
adapters/     per-runner commands, quirks and examples
skills/       the five skills; references/ is generated from core/ and adapters/
agents/       Claude Code subagents
hooks/        Claude Code hook wiring
cli/          zero-dependency gate CLI, its tests and CI templates
scripts/      sync.mjs: generate references, vendor the CLI into oracle-init, validate skills
examples/     dogfood project
docs/         research notes
```

## Development

```
node --test "cli/test/*.test.mjs"   # CLI unit + end-to-end tests
node scripts/sync.mjs               # regenerate skills/*/references and the vendored CLI
node scripts/sync.mjs --check       # fail on drift or invalid SKILL.md (CI)
claude plugin validate .            # plugin and marketplace manifests
```

Edit `core/`, `adapters/` and `cli/`, never the generated copies under `skills/`.

## License

MIT
