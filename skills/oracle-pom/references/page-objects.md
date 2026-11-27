<!-- Generated from core/page-objects.md by scripts/sync.mjs. Edit the source, then run: node scripts/sync.mjs -->

# Page Objects

A Page Object (PO) is the **driver layer** between e2e tests and the UI. Tests speak the domain ("pay with this card"); the PO knows the UI ("fill these fields, click this button"). The pattern is driver-agnostic: the same rules apply to Playwright, Cypress, Selenium, WebdriverIO, Appium or a desktop driver. Driver specifics live in the adapter.

## Responsibilities

| Page Object | Test (spec file) |
|---|---|
| Locators (user-facing first: role + name, label, text; test IDs last) | No selectors at all |
| Intent methods in domain language: `payWith(card)`, `applyCoupon(code)`, `addItem(name)` | Calls intent methods, reads exposed locators |
| Navigation: `goto()`, methods return the next page object | Scenario order and data |
| **Readiness guards only**: heading visible after `goto()`, spinner gone after `submit()` | **All business assertions** with literal expected values from the spec |
| Component objects for reusable fragments (header, cart drawer, table row), rooted at a container locator | — |

## Rules

1. **No business assertions inside page objects.** No expected totals, names, statuses or messages. A PO may assert only invariants proving the page is ready. Business verdicts hidden in a PO cannot be traced to a criterion and cannot be linted.
2. Expose elements the test needs to assert on as read-only locator properties (`checkout.total`, `checkout.error`), so the test uses the driver's retrying assertions on them.
3. Intent methods, not generic wrappers. `clickButton(name)` / `fillField(label, value)` are an anti-pattern: they leak UI structure into tests.
4. A PO's public interface must not change when the concrete widget changes (dropdown → radio group).
5. Scope locators from a container instead of indexing (`nth`, `first`). Ambiguity means the locator needs scoping.
6. POs are injected into tests through fixtures (one fresh instance per test). Never share a page/PO across tests.
7. POs never set up data. Data and auth come from API fixtures.
8. No sleeps or fixed waits in POs; rely on the driver's auto-waiting and readiness guards.
9. Method names and locator names use the spec's vocabulary.

## Two authoring modes

### Contract-first (new UI)
Designed together with the spec, before the UI exists:
1. From the criteria, list the user intents (methods) and the observable elements (locators) the tests need.
2. Write the PO with its full public interface. Bodies of intent methods and locator definitions use the best guess of user-facing locators (role + accessible name from the spec's wording) and are marked `// contract: verify locator`.
3. The test author writes e2e tests against this interface.
4. The implementer builds the UI so that the user-facing locators resolve, adjusting locator definitions inside the PO only (never the method signatures, never the tests).

### From the live UI (existing screens)
1. Run the app; capture the accessibility tree of each screen in scope (driver snapshot / ARIA snapshot).
2. Derive intents from the spec's criteria, locators from the accessibility tree (role + name first). Add test IDs to the UI only where no stable user-facing locator exists.
3. Publish only the public interface to the test author.

## Skeleton (shape, driver-neutral)

```
class CheckoutPage {
  readonly heading, cardNumber, expiry, cvc, payButton, total, error   // locators
  readonly cart: CartDrawer                                           // component object

  goto()             -> navigates, guards heading visible
  payWith(card)      -> fills card fields, submits, returns OrderConfirmationPage
}

class CartDrawer(root) {
  item(name)         -> locator scoped to the row containing name
  remove(name)       -> clicks Remove inside that row
}
```

Test:

```
[CHK-004] paying for a cart creates a paid order with the cart total
  given cart with 2 x TSHIRT-M (API fixture)
  checkout.goto()
  expect(checkout.total) has text "79.20"            // literal from spec
  confirmation = checkout.payWith(cards.visaOk)
  expect(confirmation.orderNumber) matches /^ORD-\d+$/
  orders.goto()                                       // fresh navigation = persistence
  expect(orders.row(orderNo)) contains "79.20" and "Paid"
```
