<!-- Generated from core/traceability.md by scripts/sync.mjs. Edit the source, then run: node scripts/sync.mjs -->

# Traceability: criterion IDs in specs and tests

Every criterion has a stable, globally unique ID. Every test names the ID(s) it verifies. This makes coverage of *requirements* (not lines) checkable by a script for any suite size.

## ID format

`KEY-NNN` or `KEY-SUB-NNN`, uppercase key, three digits: `CART-003`, `AUTH-012`, `CART-FR-003`.
Default pattern (configurable in `.spec-oracle/config.json` → `ids.pattern`):

```
[A-Z][A-Z0-9]*(?:-[A-Z][A-Z0-9]*)*-\d{3}
```

IDs are never reused or renumbered. A removed criterion keeps its ID retired; a changed criterion keeps its ID and its tests are updated from the new examples.

## Where IDs are defined

| Spec source | Definition form | Global ID |
|---|---|---|
| spec-kit `specs/NNN-slug/spec.md` | `- **FR-003**: System MUST ...` | `<SpecKey>-FR-003`. `SpecKey` comes from a `**Spec Key**: CART` line near the top of spec.md (added by oracle-spec), else `S<NNN>` from the folder number (`S007-FR-003`) |
| Archcore `.archcore/**/*.spec.md` | Numbered clause starting with the tag: `1. [CART-003] WHEN ... the cart MUST ...` | `CART-003` |
| Archcore `*.scenario.md` | Example tables reference IDs; they do not define new ones | — |

## How tests carry IDs

The canonical place is the **test name**, because test names appear in JUnit XML for every runner. Matching is normalized: case-insensitive, any non-alphanumeric character equals `_`. So `[CART-003]` in a free-text title and `cart_003` in an identifier-style name both match `CART-003`.

| Runner style | Example |
|---|---|
| Free-text titles (Vitest, Jest, Playwright, Pest, Mocha) | `test('[CART-003] order of exactly 100.00 ships free', ...)` |
| Identifier names (PHPUnit methods, pytest functions, Go, JUnit) | `test_cart_003_order_of_exactly_100_ships_free` |
| Parametrized cases | Case id carries the ID when cases map to different criteria: `pytest.param(..., id="cart-003-boundary")` |

A test may carry several IDs only when one scenario genuinely verifies them together (`[CHK-004][CHK-005]`). Prefer one ID per test.

Characterization tests (refactor mode) carry `[CHAR]` instead of an ID. Legacy tests without IDs are reported as orphans by `spec-oracle trace`; the audit decides their fate.

## The matrix

`spec-oracle trace` produces:
- **Uncovered criteria**: IDs defined in specs with no test. Blocking for the current slice.
- **Unknown references**: tests naming an ID that no spec defines (typo or retired criterion).
- **Orphans**: tests with no ID at all.
- Per criterion: the tests and their last JUnit status if a report is given.
