<!-- Generated from adapters/vitest.md by scripts/sync.mjs. Edit the source, then run: node scripts/sync.mjs -->

# Adapter: Vitest

Unit and integration tests for TypeScript/JavaScript: Node services, Vue/React/Svelte components, shared domain code.

## 1. Detect
- `vitest` in `devDependencies`; `vitest.config.*`, `vite.config.*` with a `test` block, or `vitest.workspace.*`.
- Often next to: `@vue/test-utils` or `@testing-library/*`, `msw`, `@stryker-mutator/vitest-runner`, `fast-check`.

## 2. Levels
| Level | Served? | Separation |
|---|---|---|
| unit | yes | `test.projects` entry `unit` (or directory `src/**/*.test.ts`), environment `node` |
| integration | yes | project `integration`: real HTTP handler / DB (test containers or a local DB), MSW for third parties; components rendered with real child components and a real store |
| e2e | no | use the Playwright adapter |

One config with `test.projects` keeps the levels apart and lets each suite run on its own:

```ts
// vitest.config.ts
export default defineConfig({
  test: {
    restoreMocks: true, unstubEnvs: true, unstubGlobals: true,
    projects: [
      { extends: true, test: { name: 'unit', include: ['src/**/*.test.ts'], exclude: ['src/components/**'], environment: 'node' } },
      { extends: true, test: { name: 'components', include: ['src/components/**/*.test.ts'], environment: 'happy-dom' } },
      { extends: true, test: { name: 'integration', include: ['tests/integration/**/*.test.ts'], setupFiles: ['tests/support/setup-integration.ts'] } },
    ],
  },
});
```

## 3. Run
| Purpose | Command |
|---|---|
| Given files → JUnit | `npx vitest run {files} --project unit --reporter=junit --outputFile={junit}` |
| Related to changed code | `npx vitest related {changedFiles} --run` |
| Whole suite → JUnit | `npx vitest run --project unit --reporter=junit --outputFile={junit}` |

Add `--reporter=default` before `--reporter=junit` to keep console output. Never use watch mode in gates (`vitest` without `run` watches).

## 4. JUnit quirks
- `<testcase name>` is `describe > it` titles joined with ` > `; `classname` is the file path.
- Assertion failure: `<failure type="AssertionError" message="expected 4.9 to be +0 …">`.
- Exceptions also appear as `<failure>` with `type="TypeError"`, `"ReferenceError"`, … → classified as `error` by type.
- A file that fails to import appears as one `<testcase>` named after the file with `Failed to load url` or `Cannot find module` → reported as `suite-error`.
- `redAccept`: `assertion`.

## 5. IDs
```ts
describe('shipping', () => {
  it('[CART-003] order of exactly 100.00 ships free', () => { /* … */ });
  it.each([
    { subtotal: 99.99, shipping: 4.9 },
    { subtotal: 100.0, shipping: 0 },
  ])('[CART-003] subtotal $subtotal → shipping $shipping', ({ subtotal, shipping }) => { /* … */ });
});
```

## 6. Paths
| Key | Globs |
|---|---|
| implementation | `src/**` |
| tests | `src/**/*.{test,spec}.{ts,tsx,js,vue}`, `tests/**` |
| testSupport | `tests/support/**`, `tests/fixtures/**`, `tests/factories/**`, `src/test-utils/**` |
| contracts | `**/*.d.ts`, `src/**/contracts/**`, `src/**/types.ts`, `src/**/*.schema.ts`, `openapi.yaml` |
| pageObjects | `tests/components/**/page-objects/**` (component objects for complex widgets) |

Add `paths.contracts+` for every module whose public types live elsewhere (e.g. `src/domain/**/index.ts` only if it holds declarations, not logic).

## 7. Contract view
- Put the contract in type-only files (`types.ts`, `contracts/*.ts`, `*.d.ts`): exported function signatures as `export type ShippingFor = (subtotal: Money) => Money`, DTOs, component props and emitted events.
- Or generate declarations without bodies: `npx tsc --declaration --emitDeclarationOnly --outDir .spec-oracle/contracts` and add `.spec-oracle/contracts/**` to `paths.contracts+`.
- Components: the contract is props, emitted events, slots, and the accessible roles/names the component renders (from the spec).

## 8. Isolation of state
- `restoreMocks: true`, `unstubEnvs: true`, `unstubGlobals: true` in config; no shared mutable module state between tests.
- Integration DB: one schema/database per worker (`process.env.VITEST_POOL_ID`), truncate or transaction-rollback per test.
- Clock: `vi.useFakeTimers(); vi.setSystemTime(new Date('2026-01-31T23:59:00Z'))`; restore in `afterEach`.
- Pinia: `setActivePinia(createPinia())` in `beforeEach`; for components, `createTestingPinia({ stubActions: false })` so real actions run.

## 9. Boundary fakes
| Boundary | Tool | Stray-call protection |
|---|---|---|
| Outbound HTTP | MSW (`setupServer` from `msw/node`) | `server.listen({ onUnhandledRequest: 'error' })` |
| Browser APIs | `happy-dom` / `jsdom`; `vi.stubGlobal` for one API | `unstubGlobals: true` |
| Time / randomness | `vi.useFakeTimers`, seeded RNG injected through the contract | |
| Payments / email SDK | inject an adapter interface; fake implementation in `tests/support/` | fake throws on unexpected calls |

Must NOT be faked: your own modules (`vi.mock('../pricing')` in a pricing-dependent test hides the behavior under test), your store, your router in component integration tests, your DB in integration tests.

## 10. Lint
`@vitest/eslint-plugin` (flat config):

```js
import vitest from '@vitest/eslint-plugin';
export default [{
  files: ['**/*.{test,spec}.{ts,tsx,js}'],
  plugins: { vitest },
  rules: {
    ...vitest.configs.recommended.rules,
    'vitest/expect-expect': 'error',
    'vitest/no-conditional-expect': 'error',
    'vitest/no-conditional-in-test': 'error',
    'vitest/no-focused-tests': 'error',
    'vitest/no-disabled-tests': 'error',
    'vitest/no-standalone-expect': 'error',
    'vitest/valid-expect': 'error',
    'vitest/prefer-strict-equal': 'warn',
    'vitest/prefer-to-be': 'warn',
    'vitest/no-identical-title': 'error',
  },
}];
```

Command: `npx eslint {files}`.

## 11. Mutation
- Tool: StrykerJS with `@stryker-mutator/vitest-runner`.
- `stryker.config.json`:
  ```json
  {
    "testRunner": "vitest",
    "vitest": { "configFile": "vitest.config.ts", "related": true },
    "reporters": ["json", "clear-text", "progress"],
    "jsonReporter": { "fileName": "reports/mutation/mutation.json" },
    "incremental": true,
    "incrementalFile": ".spec-oracle/out/stryker-incremental.json",
    "coverageAnalysis": "perTest",
    "thresholds": { "high": 90, "low": 80, "break": null }
  }
  ```
- Command: `npx stryker run --mutate "{changedLines}"` (Stryker accepts `file:start-end` ranges).
- Report: `reports/mutation/mutation.json`, format `stryker` (mutation-testing-report-schema).
- Equivalent mutant: `// Stryker disable next-line EqualityOperator: <reason>` on the line. A disable without a reason fails review.
- Exclude UI glue (pure markup components, router tables) via `mutation.exclude`.
- Cost: seconds to a few minutes per slice with `related` + `perTest` + incremental.

## 12. Property-based testing
`fast-check` with `@fast-check/vitest` (`test.prop([fc.integer()])(…)`). Use for invariants stated in the spec: totals never negative, round-trip encode/decode, sorting stability. Examples tables still pin the boundary values: properties do not replace literal oracles.

## 13. Strict settings
- `restoreMocks`, `unstubEnvs`, `unstubGlobals`: true.
- `test.expect.requireAssertions: true` in config where your Vitest version supports it; otherwise `expect.hasAssertions()` in every async test.
- `dangerouslyIgnoreUnhandledErrors: false` (the default): unhandled rejections fail the run.
- `sequence.shuffle: true` in CI to catch order dependence.
- `typecheck` in CI for type-level contracts (`expectTypeOf`).

## 14. Speed
- `pool: 'threads'` for pure unit projects; `forks` if native modules misbehave.
- `environment: 'node'` for logic; `happy-dom` over `jsdom` for components.
- `vitest related` and `--changed {base}` locally; `--shard=1/4` in CI.
- Unit tests ≤ 10 ms each; no network, no real timers.

## 15. Weak vs strong example

Weak:
```ts
it('calculates shipping', () => {
  const cart = createCart([{ sku: 'A', price: 50, qty: 2 }]);
  const result = calculateShipping(cart);
  expect(result).toBeDefined();
  expect(result).toBe(cart.subtotal >= 100 ? 0 : 4.9); // recomputes the rule
});
```

Strong:
```ts
describe('shipping', () => {
  it.each([
    { subtotal: 99.99, shipping: 4.9, total: 104.89 },
    { subtotal: 100.0, shipping: 0, total: 100.0 },
  ])('[CART-003] subtotal $subtotal → shipping $shipping, total $total', ({ subtotal, shipping, total }) => {
    const cart = cartWithSubtotal(subtotal); // tests/factories
    expect(shippingFor(cart)).toBe(shipping);
    expect(totalOf(cart)).toBe(total);
  });
});
```

Component (Vue Test Utils + Testing Library queries):
```ts
it('[CART-007] shows "Free shipping" once the subtotal reaches 100.00', async () => {
  render(CartSummary, { props: { subtotal: 100 } });
  expect(screen.getByRole('status')).toHaveTextContent('Free shipping');
  expect(screen.getByText('Shipping').nextElementSibling).toHaveTextContent('0.00');
});
```
Never assert on `wrapper.vm` internals or component data; assert what the user sees or what the component emits (`emitted('checkout')[0]`).
