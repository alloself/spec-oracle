---
name: oracle-pom
description: Design and write Page Objects and component objects for end-to-end tests - contract-first for UI that does not exist yet (intent methods and user-facing locators taken from the spec), or from the live UI's accessibility tree for existing screens. Enforces that page objects hold locators, intent methods and readiness guards only, while every business assertion stays in the test. Use when creating or refactoring page objects, adding e2e coverage for a screen, or when e2e tests use raw selectors. Works with Playwright, Cypress, WebdriverIO, Selenium or any other UI driver.
---

# oracle-pom

A page object is the driver layer: tests say *what* the user does ("pay with this card"), the page object knows *how* ("fill these fields, click that button"). It must never decide whether the business outcome is right.

## Hard rules

1. **No business assertions in page objects.** No expected totals, names, statuses or messages. Allowed: readiness guards (heading visible after `goto()`, spinner gone after `submit()`). `lint-tests` flags `assert-in-page-object`.
2. **Intent methods in the spec's vocabulary**: `payWith(card)`, `applyCoupon(code)`, `addToCart(sku, qty)`. Never generic wrappers (`clickButton(name)`, `fillField(label, value)`).
3. **Expose what tests assert on as read-only locators** (`checkout.total`, `checkout.statusMessage`) so tests use the driver's retrying assertions.
4. **User-facing locators first**: role + accessible name, label, placeholder, text; test IDs only when nothing stable exists. Scope from a container; no `nth()` / `first()` / CSS chains / XPath.
5. **Interfaces survive widget changes.** Dropdown → radio group must not change a method signature.
6. **Injected through fixtures**, one fresh instance per test; never shared across tests.
7. **No data setup and no sleeps** in page objects. Data and auth come from API fixtures; waiting comes from the driver's auto-waiting.
8. **Navigation returns the next page object** (`payWith()` → `OrderConfirmationPage`).
9. Reusable fragments (header, cart drawer, table row) are **component objects** rooted at a container locator.

## Who writes what

| Part | Author |
|---|---|
| Interface (method signatures, locator names) | designed with the spec (orchestrator + human), or by the pom-author from the live UI |
| Locator definitions and method bodies | implementer (new UI) or pom-author (existing UI) |
| Tests using the page object | isolated test author (oracle-tests), against the interface only |

The test author may read page objects but never edits them. The implementer may fix locator definitions, never signatures.

## Mode A: contract-first (new UI)

1. From the slice's criteria, list user intents (methods) and observable elements (locators) the tests need.
2. Write the interface/contract file (e.g. `e2e/contracts/checkout-page.ts`) and the page object with its full public interface. Locator bodies use the best guess from the spec's wording, marked `// contract: verify locator`.
3. The test author writes e2e tests against it; against the empty UI they fail by timeout, which is a valid red for e2e (`redAccept: any-failure`).
4. The implementer builds the UI so the user-facing locators resolve, adjusting only locator definitions.

## Mode B: from the live UI (existing screens)

1. Start the app (adapter: `webServer` or the project's dev command) and open each screen in scope.
2. Capture the accessibility tree: Playwright MCP `browser_snapshot`, `page.accessibility` / `locator.ariaSnapshot()`, or the driver's equivalent.
3. Map the spec's intents to the elements: role + name first. Where an element has no accessible name, propose a UI fix (label, `aria-label`) or a test ID, and tell the human.
4. Write the page object; publish only its interface to the test author.
5. `node .spec-oracle/bin/spec-oracle.mjs lint-tests --files <page-object files>` must report no `assert-in-page-object` or `index-locator`.

## Skeleton (Playwright; same shape for any driver)

```ts
// e2e/pages/checkout-page.ts
export class CheckoutPage {
  readonly heading = this.page.getByRole('heading', { name: 'Checkout' });
  readonly cardNumber = this.page.getByLabel('Card number');
  readonly expiry = this.page.getByLabel('Expiry date');
  readonly cvc = this.page.getByLabel('CVC');
  readonly total = this.page.getByRole('status', { name: /order total/i });
  readonly statusMessage = this.page.getByRole('alert');
  readonly cart = new CartDrawer(this.page.getByRole('complementary', { name: 'Cart' }));

  constructor(private readonly page: Page) {}

  async goto() {
    await this.page.goto('/checkout');
    await expect(this.heading).toBeVisible(); // readiness guard, not a business assertion
  }

  async payWith(card: TestCard) {
    await this.cardNumber.fill(card.number);
    await this.expiry.fill(card.expiry);
    await this.cvc.fill(card.cvc);
    await this.page.getByRole('button', { name: 'Pay now' }).click();
    return new OrderConfirmationPage(this.page);
  }
}

export class CartDrawer {
  constructor(private readonly root: Locator) {}
  item(name: string) { return this.root.getByRole('row').filter({ hasText: name }); }
  async remove(name: string) { await this.item(name).getByRole('button', { name: 'Remove' }).click(); }
}
```

```ts
// e2e/fixtures.ts
export const test = base.extend<{ checkoutPage: CheckoutPage }>({
  checkoutPage: async ({ page }, use) => { await use(new CheckoutPage(page)); },
});
```

Test (business assertions here, literal values from the spec):
```ts
test('[CHK-004] paying for a cart creates a paid order with the cart total', async ({ checkoutPage, seed }) => {
  await seed.cart([{ sku: 'TSHIRT-M', qty: 2 }]);
  await checkoutPage.goto();
  await expect(checkoutPage.total).toHaveText('79.20');
  const confirmation = await checkoutPage.payWith(cards.visaOk);
  await expect(confirmation.orderStatus).toHaveText('Paid');
});
```

## Review checklist

- [ ] No `expect`/`assert` in page objects except readiness guards after navigation or submit.
- [ ] Every locator is role/label/text based or has a comment explaining the test ID.
- [ ] No `nth`, `first`, `last`, CSS chains, XPath, `force: true`, `waitForTimeout`.
- [ ] Method names match the spec's wording; no generic `click*`/`fill*` wrappers.
- [ ] Page objects created by fixtures; none stored in module-level variables.

## References

- `references/page-objects.md`: rules and both authoring modes
- `references/adapter-playwright.md`: locators, fixtures, lint rules, isolation
- `references/assertions.md`: why "is visible" alone is weak
- `references/smells.md`: `assert-in-page-object`, `index-locator`, `force-action`, `sleep`
