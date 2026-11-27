<!-- Generated from core/spec-sources.md by scripts/sync.mjs. Edit the source, then run: node scripts/sync.mjs -->

# Spec sources

The spec is the oracle. Read criteria from where they already live; never duplicate them across systems.

## Detection order

1. `.specify/` exists → **spec-kit** is the spec source. New specs go through the spec-kit flow (`/speckit.specify`, `/speckit.clarify`, `/speckit.plan`). Criteria are read from `specs/NNN-slug/spec.md`.
2. Else `.archcore/` exists → **Archcore**: a `spec` document (normative clauses) plus a `scenario` document (examples) per feature or boundary.
3. Else → propose `archcore init` to the human and wait for consent. Do not create a spec system silently.
4. Tickets (Jira, YouTrack, GitHub issues, plain text from the human) are **input**, never the store. Normalize a ticket into the active spec source before writing tests. Gaps in a ticket become questions, not assumptions.

`.spec-oracle/config.json` → `specSource.kind` records the decision.

## What every criterion must have (any source)

- Stable ID (see `traceability.md`).
- One behavior, phrased as a requirement on an actor: "WHEN <trigger>, the <system> MUST <response>".
- Level: unit / integration / e2e.
- **Example table with literal values**: happy path, every boundary at/below/above, empty/one/many where relevant, every error path with its exact code or message.
- Contract surface it touches: function/type, endpoint + payload shape, or page object intents.
- Status: draft until the human accepts it. Tests are written only for accepted criteria.

## spec-kit

Read:
- Requirements: lines `- **FR-NNN**: ...` in `## Requirements`.
- Acceptance scenarios (Given/When/Then) under each user story: context and extra examples.
- `### Edge Cases`: candidate boundary examples.
- Contracts: `specs/NNN-slug/contracts/`, `data-model.md` (allowed for the test author).

Harden (oracle-spec adds, never removes spec-kit content):
- A `**Spec Key**: CART` line under the title, so IDs become `CART-FR-NNN`.
- A section at the end:

```
## Examples (oracle)

### CART-FR-003 — Free shipping threshold (level: integration)
Contract: POST /api/orders → { shipping, total }
| subtotal | shipping | total  |
| 99.99    | 4.90     | 104.89 |
| 100.00   | 0.00     | 100.00 |
```

Use `/speckit.clarify` (or ask the human directly) for every FR that cannot get literal examples.

## Archcore

Two documents per feature or boundary, created through the Archcore tools (`create_document`) when available, otherwise as Markdown files in `.archcore/<area>/` with the same frontmatter (`title`, `status`, `tags`).

`<slug>.spec.md` (type `spec`): in **Normative Behavior** and **Failure Behavior**, one numbered clause per criterion, tag first:

```
1. [CART-003] WHEN an order subtotal is 100.00 or more, the checkout MUST charge 0.00 shipping.
2. [CART-004] IF the subtotal is below 100.00, THEN the checkout MUST charge 4.90 shipping.
```

`<slug>.scenario.md` (type `scenario`, `depends_on` the spec): flows with `Anchors:` and an **Examples** section with one table per criterion ID, literal values only.

Status `draft` until the human confirms; then `accepted`. Relation: scenario `depends_on` spec.

## Recover mode (existing code without a trustworthy spec)

1. A recovering agent (implementer or auditor role, it may read code) drafts criteria for one module: observable behaviors, inputs/outputs, boundaries, error paths, with examples taken from the code's actual behavior.
2. Every behavior that looks accidental is marked **"intended or bug?"** with the evidence (input → actual output). Typical candidates: off-by-one boundaries, silent swallowing of errors, inconsistent rounding, missing validation.
3. The human answers each question. Answers become examples; confirmed bugs become bugfix-mode criteria.
4. Only after the human accepts the spec does the isolated test author receive it. The recovering agent never writes the tests.
