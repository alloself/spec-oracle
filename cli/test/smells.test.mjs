import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scanFile } from '../lib/smells.mjs';
import { DEFAULTS } from '../lib/config.mjs';

const P = DEFAULTS.ids.pattern;
const rules = (file, text, opts = {}) => scanFile(file, text, { idPattern: P, ...opts }).map((f) => f.rule).sort();
const errors = (file, text, opts = {}) => scanFile(file, text, { idPattern: P, ...opts }).filter((f) => f.severity === 'error').map((f) => f.rule).sort();

test('js: weak, status-only, mock-only, no-assertion, tautology, conditional, sleep, focused', () => {
  const src = `
import { test, expect, vi } from 'vitest'
test('[CART-001] weak', () => { const r = total(c); expect(r).toBeDefined() })
test('[CART-002] status only', async () => {
  const res = await api.post('/orders')
  expect(res.status).toBe(201)
})
test('[CART-003] mock only', () => {
  checkout(cart, gateway)
  expect(gateway.charge).toHaveBeenCalled()
})
test('[CART-004] nothing', () => { checkout(cart) })
test('[CART-005] tautology', () => { expect(true).toBe(true) })
test('[CART-006] conditional', () => {
  const r = total(c)
  if (r > 0) {
    expect(r).toBe(5)
  }
})
test.only('[CART-007] sleepy', async () => {
  await new Promise((r) => setTimeout(r, 100))
  expect(total(c)).toBe(104.89)
})
`;
  const e = errors('src/cart.test.ts', src);
  for (const r of ['weak-only', 'status-only', 'mock-call-only', 'no-assertion', 'tautology', 'conditional-assertion', 'sleep', 'focused']) assert.ok(e.includes(r), `missing ${r}: ${e}`);
});

test('js: strong literal assertions produce no errors', () => {
  const src = `
test('[CART-003] order of exactly 100.00 ships free', async () => {
  const order = await placeOrder({ subtotal: 100.0 })
  expect(order.shipping).toBe(0)
  expect(order.total).toBe(100.0)
})
test('[CART-004] gateway charged with the order total', () => {
  checkout(cart, gateway)
  expect(gateway.charge).toHaveBeenCalledWith(expect.objectContaining({ amountCents: 10489 }))
  expect(orders.find(cart.id).status).toBe('paid')
})`;
  assert.deepEqual(errors('src/cart.test.ts', src), []);
});

test('js: recomputed oracle and missing id are reported (non-blocking)', () => {
  const src = `test('total works', () => { expect(total(items)).toBe(items.reduce((a, b) => a + b.price, 0) * 1.2) })`;
  const r = rules('src/a.test.ts', src);
  assert.ok(r.includes('recomputed-oracle'));
  assert.ok(r.includes('missing-id'));
});

test('e2e: visible-only, index locators, force; page objects may hold readiness guards only', () => {
  const spec = `
import { test, expect } from './fixtures'
test('[CHK-004] pay', async ({ checkoutPage, page }) => {
  await checkoutPage.payWith(card)
  await page.getByRole('row').nth(2).click({ force: true })
  await expect(page.getByText('Thank you')).toBeVisible()
})`;
  const r = rules('e2e/checkout.spec.ts', spec);
  for (const x of ['visible-only', 'index-locator', 'force-action']) assert.ok(r.includes(x), `missing ${x}: ${r}`);
  const po = `
export class CheckoutPage {
  async goto() { await this.page.goto('/checkout'); await expect(this.heading).toBeVisible() }
  async expectTotal(v) { await expect(this.total).toHaveText(v) }
}`;
  const pr = rules('e2e/pages/checkout-page.ts', po, { pageObject: true });
  assert.deepEqual(pr, ['assert-in-page-object']);
});

test('php: status-only, mock-only (Queue fake), weak, tautology; strong JSON assertions pass', () => {
  const weak = `<?php
class OrderTest extends TestCase {
  public function test_cart_001_creates_order(): void {
    $this->postJson('/api/orders', $payload)->assertStatus(201);
  }
  public function test_cart_002_dispatches(): void {
    Queue::fake();
    $this->postJson('/api/orders', $payload);
    Queue::assertPushed(SendInvoice::class);
  }
  public function test_cart_003_not_null(): void {
    $this->assertNotNull($order);
  }
  public function test_cart_004_true(): void {
    $this->assertTrue(true);
  }
}`;
  const e = errors('tests/Feature/OrderTest.php', weak);
  for (const r of ['status-only', 'mock-call-only', 'weak-only', 'tautology']) assert.ok(e.includes(r), `missing ${r}: ${e}`);
  const strong = `<?php
it('[CART-003] charges no shipping at exactly 100 EUR', function () {
    $id = $this->postJson('/api/orders', $payload)->assertCreated()->assertJsonPath('shipping_cents', 0)->json('id');
    $this->getJson("/api/orders/$id")->assertJsonPath('total_cents', 10000);
});`;
  assert.deepEqual(errors('tests/Feature/OrderTest.php', strong), []);
});

test('python: status-only, mock-only, weak, sleep; strong asserts pass; param ids count as ids', () => {
  const weak = `
def test_cart_001_create(api_client):
    resp = api_client.post("/api/orders/", {}, format="json")
    assert resp.status_code == 201

def test_cart_002_calls(mocker):
    calc = mocker.patch("orders.services.shipping_for")
    create_order()
    calc.assert_called_once()

def test_cart_003_exists():
    order = create_order()
    assert order is not None

def test_cart_004_slow():
    time.sleep(1)
    assert get_total() == "104.89"
`;
  const e = errors('orders/tests/test_api.py', weak);
  for (const r of ['status-only', 'mock-call-only', 'weak-only', 'sleep']) assert.ok(e.includes(r), `missing ${r}: ${e}`);
  const strong = `
@pytest.mark.parametrize(("qty", "total"), [
    pytest.param(2, "104.90", id="cart-003-pays-shipping"),
])
def test_shipping(api_client, qty, total):
    body = api_client.post("/api/orders/", {"qty": qty}, format="json").json()
    assert body["total"] == total
    assert api_client.get(f"/api/orders/{body['id']}/").json()["total"] == total
`;
  assert.deepEqual(rules('orders/tests/test_api.py', strong), []);
});
