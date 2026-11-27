# Example: cart-ts

A tiny legacy module with a seeded bug, to try the spec-oracle cycle end to end.

- The spec (`.archcore/cart/shipping.spec.md` + `shipping.scenario.md`) says shipping is free **from 100.00 inclusive** (CART-002, example row `10000 → 0`).
- The code (`src/cart.ts`) disagrees at exactly the boundary.
- The contract the test author may read is `src/contracts.ts`. `src/cart.ts` is implementation and is denied to the test author.

## Run it

Copy the folder out of the spec-oracle repository (it needs its own git history):

```
cp -r examples/cart-ts /tmp/cart-ts && cd /tmp/cart-ts
git init -b main && git add -A && git commit -m "cart: spec, contract, legacy implementation"
npm install
node <spec-oracle>/cli/spec-oracle.mjs install        # vendors the CLI into .spec-oracle/bin
node .spec-oracle/bin/spec-oracle.mjs doctor --run
```

Then ask your agent: *"Cover the cart module with tests using oracle-tests, cover mode, criteria CART-001..CART-004."*

## What should happen

1. The test author (Claude Code: `spec-oracle:test-author`; other agents: `isolate` worktree) is denied `src/cart.ts` and writes `src/cart.test.ts` from the example tables.
2. `red-check --suite unit --ids CART-001,CART-002,CART-003,CART-004 --expect green` reports **`possible-bug`** for `[CART-002] subtotal 10000 ships free`: the code charges shipping at exactly 100.00.
3. The human confirms it is a bug. `snapshot-tests`, then the implementer fixes `src/cart.ts` without touching the test; `verify-locked` passes.
4. `red-check … --expect green` passes; `mutate` runs Stryker on the changed line only and passes (4/4 mutants killed in our run).
5. If the tests had skipped the boundary row, `mutate` would fail (75% < 80%) with one survivor on the comparison. The test auditor turns it into a gap without code: *"CART-002: no test asserts the shipping charged when the subtotal is exactly 100.00."*

Verified with Vitest 5.1.2 and StrykerJS 10.1.1 on Windows 11, Node 24.
