<!-- Generated from adapters/playwright.md by scripts/sync.mjs. Edit the source, then run: node scripts/sync.mjs -->

# Adapter: Playwright Test

End-to-end tests through a real browser against the full stack, written with page objects (`page-objects.md`). Works for any backend (Laravel, Symfony, Django, Node, …): Playwright only sees HTTP and the DOM.

## 1. Detect
- `@playwright/test` in `devDependencies`; `playwright.config.{ts,js}`.
- Often next to: `eslint-plugin-playwright`, a `webServer` block in the config, `e2e/` or `tests/e2e/`.

## 2. Levels
| Level | Served? | Separation |
|---|---|---|
| unit | no | |
| integration | partly | API-only specs with the `request` fixture (no browser) can live in a project `api`; prefer the backend's own integration runner |
| e2e | yes | `e2e/**/*.spec.ts`, one Playwright project per browser; critical journeys only |

## 3. Run
| Purpose | Command |
|---|---|
| Given files → JUnit | `npx playwright test {files} --reporter=junit --retries=0` with env `PLAYWRIGHT_JUNIT_OUTPUT_FILE={junit}` |
| Related to changed code | `npx playwright test --only-changed={base}` (test files changed vs base) |
| Whole suite → JUnit | `npx playwright test --reporter=junit` with the same env |

In `.spec-oracle/config.json` the env goes into the suite: `"env": { "PLAYWRIGHT_JUNIT_OUTPUT_FILE": "{junit}", "PLAYWRIGHT_JUNIT_OUTPUT_NAME": "{junit}" }` (older versions read `_NAME`).

`--retries=0` in gates: a retry turns a real red into a flaky green.

## 4. JUnit quirks
- `<testcase name>` is `describe › title`; `classname` is the spec file. Every failure is `<failure type="FAILURE">`; the real cause is in the CDATA body (`expect(locator).toHaveText`, `TimeoutError`, `net::ERR_CONNECTION_REFUSED`).
- Against a UI that does not exist yet, most new tests fail by timeout waiting for a locator. That is a valid red for e2e.
- `redAccept`: `any-failure`. Compile errors (TypeScript, import) still count as `error`; a web server that does not start fails the whole run with no testcases → `suite-error`.

## 5. IDs
```ts
test.describe('checkout', () => {
  test('[CHK-004] paying with a valid card creates a paid order with the cart total', async ({ cartPage, checkoutPage, ordersApi }) => {
    // …
  });
});
```
Optional tags for selection (`{ tag: '@checkout' }`) do not replace the ID in the title.

## 6. Paths
| Key | Globs |
|---|---|
| implementation | the app's source (`src/**`, `app/**`, `resources/**`, `templates/**`, …) |
| tests | `e2e/**/*.spec.ts`, `tests/e2e/**/*.spec.ts` |
| testSupport | `e2e/fixtures/**`, `e2e/support/**`, `e2e/data/**` |
| contracts | `e2e/contracts/**` (page-object interfaces), `openapi.*` |
| pageObjects | `e2e/pages/**`, `e2e/components/**` |

## 7. Contract view
The page-object contract (`page-objects.md`): an interface or class skeleton per page with intent methods (`payWith(card)`, `addToCart(sku, qty)`) and named locators (`total`, `statusMessage`) defined by accessible role and name from the spec. The test author writes specs against this contract; the implementer and the pom-author fill the bodies.

```ts
// e2e/contracts/checkout-page.ts
export interface CheckoutPageContract {
  goto(): Promise<void>;
  payWith(card: TestCard): Promise<void>;
  readonly total: Locator;          // role=status name=/total/i
  readonly statusMessage: Locator;  // role=alert
}
```

## 8. Isolation of state
- Each test gets a fresh browser context (default); never share pages between tests.
- Seed data through the API or a test-only seeding endpoint in `beforeEach` (`request.post('/test/seed', …)`), not through the UI. Unique data per test (order numbers, emails with the worker index) so parallel workers do not collide.
- Auth once per worker via a setup project + `storageState`; never log in through the UI in every test.
- Backend DB: a per-worker database or tenant; reset between runs. Laravel: a seeding route behind `APP_ENV=testing`; Django: a management command or test-only view; Symfony: a fixtures command.
- Clock: `page.clock.install({ time: new Date('2026-01-31T23:59:00Z') })` for browser time; server time needs the backend's test clock.

## 9. Boundary fakes
| Boundary | Tool | Stray-call protection |
|---|---|---|
| Third-party HTTP from the browser (analytics, maps, payment widgets) | `page.route('https://js.stripe.com/**', …)` or the provider's test mode | `context.route('**/*', …)` allow-list for unknown hosts |
| Third-party HTTP from the server | backend's own fake (sandbox keys, a local fake server) | backend config |
| Email | a local mail catcher (Mailpit) read through its API | |
| Time | `page.clock` | |

Must NOT be faked: your own backend API (`page.route('/api/orders', …)` turns an e2e test into a UI unit test that asserts your mock).

## 10. Lint
`eslint-plugin-playwright`:

```js
import playwright from 'eslint-plugin-playwright';
export default [{
  ...playwright.configs['flat/recommended'],
  files: ['e2e/**/*.ts'],
  rules: {
    ...playwright.configs['flat/recommended'].rules,
    'playwright/expect-expect': 'error',
    'playwright/no-conditional-in-test': 'error',
    'playwright/no-conditional-expect': 'error',
    'playwright/no-wait-for-timeout': 'error',
    'playwright/no-wait-for-selector': 'error',
    'playwright/no-networkidle': 'error',
    'playwright/no-force-option': 'error',
    'playwright/no-element-handle': 'error',
    'playwright/no-eval': 'error',
    'playwright/no-focused-test': 'error',
    'playwright/no-skipped-test': 'error',
    'playwright/no-nth-methods': 'warn',
    'playwright/no-raw-locators': 'warn',
    'playwright/prefer-web-first-assertions': 'error',
    'playwright/missing-playwright-await': 'error',
  },
}];
```

Allow `no-raw-locators` inside `e2e/pages/**` only when no role, label or test id exists (and leave a comment why).

## 11. Mutation
Not run on e2e: too slow, and the browser suite covers journeys, not rules. Mutation gates run on the backend and frontend unit/integration suites. The e2e contribution is measured by the trace gate: every journey criterion has a spec.

## 12. Property-based testing
Not used at this level.

## 13. Strict settings
```ts
export default defineConfig({
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  fullyParallel: true,
  use: { trace: 'retain-on-failure', testIdAttribute: 'data-testid' },
  expect: { timeout: 5_000 },
  webServer: { command: '…', url: 'http://127.0.0.1:8000/health', reuseExistingServer: !process.env.CI },
});
```
- Fail on console errors: a fixture that collects `page.on('pageerror')` and `console.error` and asserts the list is empty after each test.
- Fail on unknown outbound hosts (see 9).

## 14. Speed
- `fullyParallel: true`, workers = CPU count locally, sharding in CI (`--shard=1/4`).
- API seeding and `storageState` instead of UI setup.
- One browser project in the slice gate (chromium); the full matrix nightly.
- Budget: an e2e spec ≤ 10 s; journeys only. If a criterion can be checked at integration level, it does not belong here.

## 15. Weak vs strong example

Weak:
```ts
test('checkout works', async ({ page }) => {
  await page.goto('/checkout');
  await page.locator('.btn-primary').nth(1).click({ force: true });
  await page.waitForTimeout(2000);
  await expect(page.locator('text=Thank you')).toBeVisible();
});
```
Visible-only assertion, index locator, forced click, sleep, no ID, no business outcome.

Strong:
```ts
test('[CHK-004] paying with a valid card creates a paid order with the cart total', async ({ cartPage, checkoutPage, ordersApi }) => {
  await cartPage.add('TSHIRT-M', 2);            // seeded catalog: 39.60 each
  await checkoutPage.goto();
  await checkoutPage.payWith(cards.visaOk);

  await expect(checkoutPage.statusMessage).toHaveText('Payment received');
  await expect(checkoutPage.total).toHaveText('79.20');
  const order = await ordersApi.latestFor(customer.email);
  expect(order).toMatchObject({ status: 'paid', totalCents: 7920 });
});
```
Literal values from the scenario table, user-visible outcome plus the system-of-record outcome, all business assertions in the spec, none in the page objects.
