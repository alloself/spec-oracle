<!-- Generated from adapters/phpunit-pest.md by scripts/sync.mjs. Edit the source, then run: node scripts/sync.mjs -->

# Adapter: PHPUnit / Pest (Laravel, Symfony, plain PHP)

Pest runs on PHPUnit, so one adapter covers both. Framework notes for Laravel and Symfony are at the end of each section.

## 1. Detect
- `composer.json` with `phpunit/phpunit` or `pestphp/pest` in `require-dev`; `phpunit.xml` / `phpunit.xml.dist`; `tests/Pest.php` for Pest.
- Laravel: `laravel/framework`, `artisan`. Symfony: `symfony/framework-bundle`, `bin/console`.
- Often next to: `infection/infection`, `phpstan/phpstan` + `phpstan/phpstan-phpunit`, `zenstruck/foundry`, `dama/doctrine-test-bundle`.

## 2. Levels
| Level | Served? | Separation |
|---|---|---|
| unit | yes | `tests/Unit` testsuite; plain `PHPUnit\Framework\TestCase` (Laravel: not `Tests\TestCase`), no container, no DB |
| integration | yes | `tests/Feature` (Laravel) / `tests/Integration`, `tests/Functional` (Symfony): real kernel, real DB, HTTP through the framework test client; only third parties faked |
| e2e | no | Playwright against `php artisan serve` / `symfony serve` (or Laravel Dusk; the Playwright adapter is preferred) |

```xml
<testsuites>
  <testsuite name="unit"><directory>tests/Unit</directory></testsuite>
  <testsuite name="integration"><directory>tests/Feature</directory></testsuite>
</testsuites>
```

## 3. Run
| Purpose | Command |
|---|---|
| Given files → JUnit (PHPUnit) | `php vendor/bin/phpunit {files} --log-junit {junit}` |
| Given files → JUnit (Pest) | `php vendor/bin/pest {files} --log-junit {junit}` |
| One suite | add `--testsuite unit` |
| Whole suite → JUnit | `php vendor/bin/phpunit --log-junit {junit}` |

PHPUnit ≥ 10 accepts several file paths. If an older version accepts only one, run with `--filter` on the IDs instead (`--filter 'cart_003|cart_004'`) and list the directory.

## 4. JUnit quirks
- PHPUnit: `<testcase name="test_cart_003_exactly_100_ships_free" class="Tests\Feature\OrderTest" file="tests/Feature/OrderTest.php">`. Data providers append ` with data set "boundary"`.
- Pest: `name` is the description (`it('[CART-003] ships free at exactly 100')` → `it [CART-003] ships free at exactly 100`).
- Assertion failure: `<failure type="PHPUnit\Framework\ExpectationFailedException">`. Exceptions: `<error type="TypeError">`, `<error type="Error">` (undefined method), `<error type="Illuminate\Database\QueryException">` → `error`.
- Risky test (no assertion) appears as `<error type="PHPUnit\Framework\RiskyTest…">` when `failOnRisky` is on → classified `error`, i.e. not a valid red.
- `redAccept`: `assertion`.

## 5. IDs
PHPUnit (identifier style; IDs are matched case-insensitively with `_` for `-`):
```php
public function test_cart_003_exactly_100_ships_free(): void
#[DataProvider('shippingExamples')]
public function test_cart_003_shipping_by_subtotal(string $subtotal, int $shippingCents): void
public static function shippingExamples(): iterable
{
    yield 'CART-003 below threshold' => ['99.99', 490];
    yield 'CART-003 at threshold' => ['100.00', 0];
}
```
Pest:
```php
it('[CART-003] charges no shipping at exactly 100.00', function () { /* … */ });
```

## 6. Paths
| Key | Globs |
|---|---|
| implementation | `app/**`, `src/**`, `resources/views/**`, `templates/**`, `routes/**`, `config/**`, `database/migrations/**` |
| tests | `tests/**/*Test.php`, `tests/**` (Pest files) |
| testSupport | `tests/TestCase.php`, `tests/Pest.php`, `tests/Support/**`, `tests/Factories/**`, `database/factories/**`, `src/Factory/**` (Foundry) |
| contracts | `app/Contracts/**`, `src/**/Contract/**`, `src/**/*Interface.php`, `app/**/Data/**` (DTOs), `openapi.yaml` |
| pageObjects | (e2e: see the Playwright adapter) |

Note: `routes/**` and `config/**` are implementation; endpoints and payloads reach the test author through the contract (OpenAPI, request/response DTOs), not through route files.

## 7. Contract view
- Interfaces and DTOs (`final readonly class OrderData`) in a `Contracts`/`Data` namespace; signatures only.
- HTTP: OpenAPI file or a markdown contract in the spec (method, path, request fields, response fields, status codes).
- Generate stubs without bodies for an existing class: `php -r` script or `phpstan` stubs; keep them under `.spec-oracle/contracts/`.

## 8. Isolation of state
- Laravel: `use RefreshDatabase` (or `LazilyRefreshDatabase`) in integration tests; `DatabaseTransactions` only when migrations are already applied. Parallel: `php artisan test --parallel` creates one DB per process (`*_test_1`, …).
- Symfony: `dama/doctrine-test-bundle` wraps each test in a transaction; `zenstruck/foundry` with `ResetDatabase` and `Factories` traits.
- Cache/queue: array cache driver, `QUEUE_CONNECTION=sync` so jobs actually run.
- Clock: Laravel `$this->travelTo(Carbon::parse('2026-01-31 23:59'))` / `Carbon::setTestNow()`; Symfony `ClockSensitiveTrait` + `static::mockTime('2026-01-31 23:59')` with `symfony/clock`.

## 9. Boundary fakes
| Boundary | Tool | Stray-call protection |
|---|---|---|
| Outbound HTTP (Laravel) | `Http::fake([...])` | `Http::preventStrayRequests()` in `TestCase::setUp` |
| Outbound HTTP (Symfony) | `MockHttpClient` with `MockResponse` | the mock throws when its responses run out |
| Mail | `Mail::fake()` + `Mail::assertSent(…, fn ($m) => $m->hasTo('a@b.c') && …)`; Symfony `assertEmailCount`, `getMailerMessage()` | |
| Payments | provider sandbox fake bound in the container (`$this->app->instance(PaymentGateway::class, new FakeGateway)`) | fake throws on unexpected calls |
| Time | see 8 | |

Fakes that hide your own behavior (avoid as the main oracle):
- `Queue::fake()` + `assertPushed` proves dispatch, not the effect. Run the job (`sync`) and assert its outcome; keep `assertPushed` only when the spec is literally "a job is queued".
- `Event::fake()` disables your listeners. Fake only the events whose listeners call third parties (`Event::fake([PaymentCaptured::class])`).
- `Notification::fake()` is fine for the channel boundary; assert the content (`fn ($n) => $n->order->id === $order->id`).
- Never mock Eloquent models, repositories over your own DB, or your services in Feature tests.

## 10. Lint
- PHPStan with `phpstan/phpstan-phpunit` and `phpstan/phpstan-strict-rules`; Larastan for Laravel. Command: `php vendor/bin/phpstan analyse --no-progress {files}`.
- `spec-oracle lint-tests` covers status-only (`assertStatus(201)` / `assertOk()` alone), `assertTrue(true)`, `assertNotNull` alone, `Queue::assertPushed` alone, `sleep()`, `markTestSkipped`.
- Pest arch tests (`arch()->expect('App')->not->toUse('dd')`) are hygiene, not oracles; they do not count toward criteria.

## 11. Mutation
- Tool: Infection (PHPUnit and Pest: `--test-framework=pest`). Needs a coverage driver: PCOV (fast) or Xdebug (`XDEBUG_MODE=coverage`).
- `infection.json5`:
  ```json5
  {
    "$schema": "vendor/infection/infection/resources/schema.json",
    "source": { "directories": ["app", "src"], "excludes": ["Console", "Providers", "Http/Middleware"] },
    "logs": { "json": ".spec-oracle/out/infection.json", "text": ".spec-oracle/out/infection.log" },
    "mutators": { "@default": true },
    "testFrameworkOptions": "--testsuite=unit,integration"
  }
  ```
- Command: `php vendor/bin/infection --git-diff-lines --git-diff-base={base} --only-covering-test-cases --threads=max --no-progress`.
- Report: `.spec-oracle/out/infection.json`, format `infection` (`stats.msi`, `escaped[]`, `uncovered[]`).
- Pest alternative: `php vendor/bin/pest --mutate --parallel --min={threshold}` (tests declare `covers(Pricing::class)` or `mutates(Pricing::class)`); no line scoping, report format `exit-code`.
- Equivalent mutant: `/** @infection-ignore-all */` on a method, or a `mutators.<Name>.ignore` entry with a comment giving the reason.
- Cost: changed lines only, usually well under a few minutes; Feature tests that boot the kernel dominate.

## 12. Property-based testing
`eris` (PHPUnit) or `giorgiosironi/eris`; rarely needed. Use for money arithmetic and parsing invariants.

## 13. Strict settings
```xml
<phpunit failOnRisky="true" failOnWarning="true" failOnDeprecation="true"
         beStrictAboutTestsThatDoNotTestAnything="true"
         beStrictAboutOutputDuringTests="true"
         beStrictAboutCoverageMetadata="false"
         executionOrder="random" resolveDependencies="true"
         cacheDirectory=".phpunit.cache">
```
Laravel: `Http::preventStrayRequests()`, `Model::preventLazyLoading()`, `Model::preventSilentlyDiscardingAttributes()` in the test bootstrap.

## 14. Speed
- Unit tests without the framework container.
- `php artisan test --parallel` (ParaTest) / `vendor/bin/paratest`; Pest `--parallel`.
- SQLite in-memory is fast but differs from MySQL/PostgreSQL (JSON columns, locks, collation). Use the production engine for integration tests that touch those features.
- `LazilyRefreshDatabase` skips migrations for tests that never touch the DB.

## 15. Weak vs strong example

Weak (Laravel):
```php
public function test_order_is_created(): void
{
    Queue::fake();
    $response = $this->postJson('/api/orders', ['items' => [['sku' => 'TSHIRT-M', 'qty' => 2]]]);
    $response->assertStatus(201);
    Queue::assertPushed(SendInvoice::class);
}
```
Status-only, dispatch-only, no ID, no business value.

Strong:
```php
public function test_cart_003_order_of_exactly_100_ships_free(): void
{
    Product::factory()->create(['sku' => 'MUG', 'price_cents' => 5000]);

    $response = $this->postJson('/api/orders', ['items' => [['sku' => 'MUG', 'qty' => 2]]]);

    $response->assertCreated()
        ->assertJsonPath('subtotal_cents', 10000)
        ->assertJsonPath('shipping_cents', 0)
        ->assertJsonPath('total_cents', 10000);
    $this->assertDatabaseHas('orders', ['id' => $response->json('id'), 'total_cents' => 10000, 'status' => 'pending']);
}
```

Symfony:
```php
public function test_cart_003_order_of_exactly_100_ships_free(): void
{
    $client = static::createClient();
    ProductFactory::createOne(['sku' => 'MUG', 'priceCents' => 5000]);

    $client->jsonRequest('POST', '/api/orders', ['items' => [['sku' => 'MUG', 'qty' => 2]]]);

    self::assertResponseStatusCodeSame(201);
    $body = json_decode($client->getResponse()->getContent(), true, flags: JSON_THROW_ON_ERROR);
    self::assertSame(['subtotal_cents' => 10000, 'shipping_cents' => 0, 'total_cents' => 10000],
        array_intersect_key($body, array_flip(['subtotal_cents', 'shipping_cents', 'total_cents'])));
}
```
