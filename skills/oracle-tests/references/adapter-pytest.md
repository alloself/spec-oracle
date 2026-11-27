<!-- Generated from adapters/pytest.md by scripts/sync.mjs. Edit the source, then run: node scripts/sync.mjs -->

# Adapter: pytest (Django, DRF, FastAPI, plain Python)

## 1. Detect
- `pytest` in `pyproject.toml` / `requirements*.txt`; `pytest.ini`, `[tool.pytest.ini_options]`, `conftest.py`.
- Django: `django`, `manage.py`, `pytest-django` (`DJANGO_SETTINGS_MODULE` in the pytest config). DRF: `djangorestframework`.
- Often next to: `factory-boy` or `model-bakery`, `responses` / `respx` / `requests-mock`, `time-machine` / `freezegun`, `hypothesis`, `mutmut`, `ruff`.

## 2. Levels
| Level | Served? | Separation |
|---|---|---|
| unit | yes | `tests/unit/` or marker `unit`; no DB (`django_db` not requested), no network |
| integration | yes | `tests/integration/`, `*/tests/test_api.py`: real DB through `@pytest.mark.django_db`, HTTP through the Django test `client` / DRF `APIClient`; only third parties faked |
| e2e | no | Playwright against `manage.py runserver` / `live_server` |

```toml
[tool.pytest.ini_options]
DJANGO_SETTINGS_MODULE = "config.settings.test"
addopts = "-ra --strict-markers --strict-config"
markers = ["unit: no DB, no network", "integration: real DB"]
xfail_strict = true
filterwarnings = ["error"]
```

## 3. Run
| Purpose | Command |
|---|---|
| Given files → JUnit | `python -m pytest {files} --junitxml={junit} -q` |
| One level | add `-m unit` / `-m integration` |
| Related to changed code | `pytest-testmon` (`--testmon`) if installed |
| Whole suite → JUnit | `python -m pytest --junitxml={junit} -q` |

Use `python -m pytest` (not `pytest`) so the active interpreter and the project root on `sys.path` are the same everywhere. With uv/poetry: `uv run pytest …` / `poetry run pytest …`.

## 4. JUnit quirks
- `<testcase classname="orders.tests.test_api" name="test_cart_003_exactly_100_ships_free">`; parametrized: `name="test_shipping[cart-003-boundary]"`.
- Assertion failure: `<failure message="assert Decimal('4.90') == Decimal('0.00')">` → `assertion`.
- Exception in the test body: `<failure message="AttributeError: …">` → `error` by message.
- Fixture/setup error: `<error message="failed on setup with …">` → `error`.
- Collection error (import, syntax): `<testcase classname="" name="orders.tests.test_api"><error message="collection failure">` → `suite-error`.
- `redAccept`: `assertion`.

## 5. IDs
```python
def test_cart_003_exactly_100_ships_free(api_client): ...

@pytest.mark.parametrize(
    ("subtotal", "shipping"),
    [
        pytest.param("99.99", "4.90", id="cart-003-below-threshold"),
        pytest.param("100.00", "0.00", id="cart-003-at-threshold"),
    ],
)
def test_shipping_by_subtotal(api_client, subtotal, shipping): ...
```
IDs match case-insensitively with `_`/`-` interchangeable.

## 6. Paths
| Key | Globs |
|---|---|
| implementation | each Django app's code: `orders/**`, `config/**`, `templates/**` (list apps explicitly in `paths.implementation+`) |
| tests | `**/tests/**/*.py`, `**/test_*.py`, `**/*_test.py`, `**/tests.py` |
| testSupport | `**/conftest.py`, `**/factories.py`, `tests/factories/**`, `tests/fixtures/**` |
| contracts | `**/contracts.py`, `**/protocols.py`, `**/schemas.py` (pydantic/DTOs), `**/*.pyi`, `openapi.yaml`/`schema.yml` (drf-spectacular) |
| pageObjects | (e2e: see the Playwright adapter) |

Django keeps tests inside app folders (`orders/tests/`). The default `implementation` globs (`src/**`, `app/**`) do not cover `orders/**`: either add the apps to `paths.implementation+`, or rely on `isolation.default: "deny"` (anything not allowed is denied; the default).

## 7. Contract view
- `typing.Protocol` classes and dataclass/pydantic DTOs in `contracts.py`/`schemas.py`; or `.pyi` stub files (`stubgen -p orders -o .spec-oracle/contracts`, then delete private members).
- HTTP: the drf-spectacular schema (`python manage.py spectacular --file schema.yml`) or a markdown contract in the spec.
- Serializers and views are implementation; their field lists reach the test author via the schema.

## 8. Isolation of state
- `@pytest.mark.django_db` wraps each test in a transaction; `transaction=True` only for code that needs real commits (`on_commit`, `select_for_update`).
- `--reuse-db` locally for speed; `--create-db` after migrations change.
- Parallel: `pytest-xdist` (`-n auto`): pytest-django creates one test DB per worker (`test_db_gw0`, …).
- Cache: `settings.CACHES` with `LocMemCache` in test settings; `cache.clear()` in an autouse fixture.
- Celery: `CELERY_TASK_ALWAYS_EAGER = True` so tasks run and their effects can be asserted.
- Clock: `time-machine` (`@time_machine.travel("2026-01-31 23:59", tick=False)`) or `freezegun`.

## 9. Boundary fakes
| Boundary | Tool | Stray-call protection |
|---|---|---|
| Outbound HTTP (`requests`) | `responses` (`@responses.activate`) | unmatched requests raise `ConnectionError` by default |
| Outbound HTTP (`httpx`) | `respx` (`respx.mock(assert_all_called=True)`) | unmatched routes raise |
| Any socket | `pytest-socket` (`--disable-socket --allow-hosts=127.0.0.1,localhost`) | blocks real network |
| Email | `mailoutbox` fixture (pytest-django) / `django.core.mail.outbox` | locmem backend |
| Payments | provider fake injected via settings or a protocol | fake raises on unexpected calls |
| Time | `time-machine` | |

Must NOT be faked: your ORM (`mocker.patch("orders.models.Order.objects")`), your services (`mocker.patch("orders.services.shipping_for")` in a shipping test), your serializers. `mocker` is for unmanaged boundaries only.

## 10. Lint
`ruff` with flake8-pytest-style and bugbear checks:
```toml
[tool.ruff.lint]
extend-select = ["PT", "B011", "B015", "B017"]
[tool.ruff.lint.flake8-pytest-style]
raises-require-match-for = ["*"]
```
- PT011/PT012: `pytest.raises` too broad / too much code inside. PT015 / B011: `assert False`. PT017: assertion on an exception inside `except`. PT018: composite assertion. B015: pointless comparison (`x == 1` without `assert`). B017: `pytest.raises(Exception)`.

Command: `ruff check --select PT,B011,B015,B017 {files}`.

## 11. Mutation
- Linux / macOS / WSL: **mutmut 3**.
  ```toml
  [tool.mutmut]
  paths_to_mutate = ["orders/"]
  tests_dir = ["orders/tests/"]
  ```
  Command: `mutmut run && mutmut export-cicd-stats` → `mutants/mutmut-cicd-stats.json`, format `mutmut` (counts only; survivors via `mutmut results` / `mutmut show <name>` for the auditor). Scope to changed modules with mutant-name globs: `mutmut run "orders.pricing*"`.
- Native Windows: mutmut needs `fork` and does not run. Use **cosmic-ray**:
  ```toml
  # cosmic-ray.toml
  [cosmic-ray]
  module-path = "orders/pricing.py"
  timeout = 30.0
  excluded-modules = []
  test-command = "python -m pytest -x -q orders/tests"
  [cosmic-ray.distributor]
  name = "local"
  ```
  Command: `cosmic-ray init cosmic-ray.toml .spec-oracle/out/cr.sqlite && cr-filter-git .spec-oracle/out/cr.sqlite && cosmic-ray exec cosmic-ray.toml .spec-oracle/out/cr.sqlite && cr-rate --fail-over {survivalMax} .spec-oracle/out/cr.sqlite`, format `exit-code`. Survivors: `cr-report .spec-oracle/out/cr.sqlite --show-pending`.
- Equivalent mutant: `# pragma: no mutate` (mutmut) with a reason in the same comment.
- Cost: Django tests boot slowly; run mutation on the unit suite of the changed module, not the whole project.

## 12. Property-based testing
`hypothesis` (`@given(st.decimals(min_value=0, max_value=10_000, places=2))`). Use for invariants: totals never negative, rounding is stable, serializer round-trips. Keep the literal example rows as `@example(...)` or separate parametrized tests.

## 13. Strict settings
- `--strict-markers --strict-config`, `xfail_strict = true`, `filterwarnings = ["error"]`.
- `pytest-randomly` for random order (seed printed in the header; reproduce with `--randomly-seed=<seed>`, disable once with `-p no:randomly`).
- `pytest-socket` to block real network.
- Django: `DEBUG = False`, real password hasher replaced by MD5 for speed (`PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]`).

## 14. Speed
- `--reuse-db`, `-n auto` (xdist), MD5 password hasher, `LocMemCache`, migrations kept small (or `--nomigrations` only if the schema has no data migrations the tests depend on).
- Unit tests without `django_db`; Django app tests only where the ORM, middleware or serializers are the behavior.

## 15. Weak vs strong example

Weak (DRF):
```python
@pytest.mark.django_db
def test_create_order(api_client, mocker):
    mocker.patch("orders.services.shipping_for", return_value=Decimal("0"))
    resp = api_client.post("/api/orders/", {"items": [{"sku": "MUG", "qty": 2}]}, format="json")
    assert resp.status_code == 201
    assert resp.json()["id"] is not None
```
Mocks the rule under test, status-only, weak `is not None`, no ID.

Strong:
```python
@pytest.mark.django_db
@pytest.mark.parametrize(
    ("qty", "shipping", "total"),
    [
        pytest.param(1, "4.90", "54.90", id="cart-003-below-threshold"),
        pytest.param(2, "0.00", "100.00", id="cart-003-at-threshold"),
    ],
)
def test_order_shipping_by_subtotal(api_client, qty, shipping, total):
    ProductFactory(sku="MUG", price=Decimal("50.00"))

    resp = api_client.post("/api/orders/", {"items": [{"sku": "MUG", "qty": qty}]}, format="json")

    assert resp.status_code == 201
    body = resp.json()
    assert (body["shipping"], body["total"]) == (shipping, total)
    assert Order.objects.get(pk=body["id"]).total == Decimal(total)
```
