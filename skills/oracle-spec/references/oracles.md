<!-- Generated from core/oracles.md by scripts/sync.mjs. Edit the source, then run: node scripts/sync.mjs -->

# Oracles: where expected values come from

The expected value in every assertion must be traceable to the spec. The spec's example table is the oracle; the test copies from it.

## Allowed sources of an expected value

1. A literal from the criterion's example table (`| 100.00 | 0.00 | 100.00 |`).
2. A literal derived by hand arithmetic that is written down in the spec's example (the spec says "1000 with 15% off = 850", the test asserts `850`).
3. A value the test itself created as input and expects to be echoed or persisted unchanged (the name the test registered appears in the list).
4. A value returned by an earlier step of the same test that the spec says must reappear later (order number from confirmation appears on the orders page).
5. An invariant stated by the spec for property-based tests (`total >= 0`, `decode(encode(x)) == x`, "result is sorted and a permutation of the input").

## Forbidden derivations

| Forbidden | Why | Instead |
|---|---|---|
| `expect(total(cart)).toBe(cart.items.reduce(...) * 1.2)` | Re-implements the formula; shares its bugs | `expect(total(cart)).toBe(120.00)` from the example table |
| `assertSame(Order::calculateTotal($items), $response['total'])` | Uses the code under test as its own oracle | Literal total from the spec |
| `expected = build_expected(order)` using a helper that imports production code | Same, one hop removed | Literal |
| `expect(slug(title)).toBe(title.toLowerCase().replace(...))` | Mirrors the implementation | Example pairs: `'Hello World' → 'hello-world'` |
| Expected value read from a Faker / random factory field | Random oracle; the test asserts nothing specific | Set the fields the spec cares about explicitly |
| Snapshot recorded from current output and accepted blindly | Freezes current behavior, bugs included | Small inline snapshot of a domain value, reviewed against the spec, or explicit assertions |
| Copying the value from a failing run "to make it pass" | Turns the bug into the spec | Stop. Either the spec or the code is wrong; ask the human |

## When the spec has no example for what you need

Do not invent one. Stop and report: "Criterion CART-004 has no example for an empty cart; what should the total be?" A missing example is a spec defect, and the cheapest moment to fix it is now.

## When a test fails after implementation

- Assertion mismatch against a spec literal → the code is wrong, or the spec is wrong. The implementer never edits the test. Report the criterion ID, the input, expected (spec) vs actual.
- The human decides: fix code, or change the spec (and then the test author updates the test from the new spec).

## Example tables in specs

Each criterion carries a table with concrete inputs and outputs, covering:
- the happy path,
- each boundary exactly at, just below and just above the limit,
- empty / one / many,
- each error path with its exact error code or message,
- any rounding, time zone or locale rule the spec states.

```
[CART-003] Shipping is free for orders of 100.00 or more (inclusive).
| subtotal | shipping | total  |
| 99.99    | 4.90     | 104.89 |
| 100.00   | 0.00     | 100.00 |
| 150.00   | 0.00     | 150.00 |
```
