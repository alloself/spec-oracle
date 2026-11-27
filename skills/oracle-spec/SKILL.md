---
name: oracle-spec
description: Write or harden acceptance criteria so they can serve as test oracles - stable IDs, one behavior each, a level, and example tables with literal values for happy paths, boundaries and error paths - in spec-kit (when .specify/ exists) or Archcore spec + scenario documents. Also recovers a spec from existing code and has the human confirm every questionable behavior before any test is written. Use before writing tests for a new feature, when a ticket or user story must become testable criteria, when tests are requested but the spec has no IDs or examples, or to cover legacy code with tests.
---

# oracle-spec

The spec is the oracle. A criterion without literal examples cannot be tested honestly: the test author would have to invent the expected value, or take it from the code.

## Hard rules

1. **One spec store per project.** `.specify/` exists → spec-kit. Else `.archcore/` exists → Archcore. Else propose `archcore init` to the human and **wait for consent**. Never create a spec system silently; never duplicate criteria in two systems.
2. **Tickets are input, not storage.** Normalize a ticket (Jira, GitHub issue, chat message) into the spec store. Every gap in the ticket becomes a question to the human.
3. **Every criterion has**: stable ID, one behavior ("WHEN … the <system> MUST …"), level (unit / integration / e2e), an example table with **literal values**, the contract surface it touches, status.
4. **Never invent a value.** Thresholds, messages, rounding, ordering, limits come from the human or a source they point to. Unknown → ask, or mark `[NEEDS CLARIFICATION: …]`.
5. **Tests are written only for accepted criteria.** Draft until the human confirms.
6. **IDs are permanent.** Never renumber; retire an ID by marking it removed, and use a new ID for new behavior.

## Steps

1. **Detect the store.** `node .spec-oracle/bin/spec-oracle.mjs doctor` prints the spec source (or look for `.specify/`, `.archcore/`). No store → ask: "There is no spec store. May I run `archcore init`?" Stop until the answer.
2. **Collect behaviors** for the slice (3–7 criteria): from the human's request, the ticket, the user story. Split compound statements ("validates and saves and emails") into separate criteria.
3. **Ask for examples.** For each criterion, propose an example table and ask the human to confirm or correct the values. Cover:
   - the happy path;
   - every boundary at, just below and just above (`99.99`, `100.00`, `100.01`);
   - empty / one / many where collections are involved;
   - every error path with its exact code or message;
   - time-dependent behavior with explicit dates and time zones.
4. **Assign levels** (`references/levels.md`): the lowest level that can observe the behavior. Journeys through the UI → e2e; rules → unit; persistence, HTTP, permissions → integration.
5. **Fix the contract surface**: function signature and types, endpoint + request/response fields, or page-object intents and locators (see oracle-pom). The test author will read only this, so it must be enough to observe every example.
6. **Write it to the store** (format below). Status draft.
7. **Confirm with the human.** Show a compact table: ID, behavior, level, examples. After explicit approval: status accepted.
8. **Check parsing**: `node .spec-oracle/bin/spec-oracle.mjs trace --ids <IDs>` lists the criteria and flags any without examples or with `NEEDS CLARIFICATION`.

## Format: spec-kit

Keep everything spec-kit generated; only add:

```markdown
# Feature Specification: Cart shipping
**Spec Key**: CART
...
- **FR-003**: System MUST charge no shipping for subtotals of 100.00 or more.
...
## Examples (oracle)

### CART-FR-003 — Free shipping threshold (level: integration)
Contract: POST /api/orders → { shipping, total }
| subtotal | shipping | total  |
| 99.99    | 4.90     | 104.89 |
| 100.00   | 0.00     | 100.00 |
| 100.01   | 0.00     | 100.01 |
```

IDs become `CART-FR-003`. New features go through `/speckit.specify` and `/speckit.clarify` first; this skill adds the key and the examples.

## Format: Archcore

Two documents per feature or boundary, through the Archcore tools when available (`create_document`, type `spec` and type `scenario`, scenario `depends_on` spec), otherwise Markdown files in `.archcore/<area>/`.

`shipping.spec.md`:
```markdown
---
title: "Cart shipping"
status: draft
tags:
  - "cart"
---

## Normative Behavior
1. [CART-003] WHEN an order subtotal is 100.00 or more, the checkout MUST charge 0.00 shipping.
2. [CART-004] IF the subtotal is below 100.00, THEN the checkout MUST charge 4.90 shipping.

## Failure Behavior
3. [CART-005] IF the cart is empty, THEN the checkout MUST reject the order with "Cart is empty".
```

`shipping.scenario.md`:
```markdown
---
title: "Cart shipping examples"
status: draft
---

## Examples

### CART-003 (level: integration)
Contract: POST /api/orders → { shipping, total }
| subtotal | shipping | total  |
| 100.00   | 0.00     | 100.00 |
| 100.01   | 0.00     | 100.01 |
```

## Recover mode (legacy code)

Use when tests are requested for code that has no trustworthy spec. You may read the code here; you will **not** write the tests.

1. Read one module. Draft criteria from its observable behavior: inputs/outputs, boundaries, error paths. Examples = current actual behavior, marked as such.
2. Mark every behavior that might be accidental as **intended or bug?** with evidence: input → actual output. Typical: off-by-one boundaries, silently swallowed errors, inconsistent rounding, missing validation, surprising defaults.
3. Ask the human, in one compact list. Each answer becomes an example; a confirmed bug becomes a bugfix-mode criterion with the *correct* expected value.
4. Accept the spec only after every question is answered. Then hand over to **oracle-tests** in `cover` mode; the isolated test author gets the spec, never the code.

## Example table rules

See `references/oracles.md`. In short: literal values only (no formulas, no "same as input", no "current date"); one table per criterion; column names in domain words; money with currency precision; dates with time zone; messages verbatim.

## References

- `references/spec-sources.md`: full read/write rules per store
- `references/oracles.md`: what counts as an oracle
- `references/traceability.md`: ID scheme and how tests carry IDs
- `references/levels.md`: choosing the level
- `references/principles.md`: why the spec comes first
