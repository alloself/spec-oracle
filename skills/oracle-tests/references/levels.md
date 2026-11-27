<!-- Generated from core/levels.md by scripts/sync.mjs. Edit the source, then run: node scripts/sync.mjs -->

# Test levels

Three levels. Each criterion in a spec declares the lowest level that can observe its behavior.

| | unit | integration | e2e |
|---|---|---|---|
| Subject | Pure domain logic: functions, value objects, services with ports | One feature through the real application kernel: HTTP/API endpoint, command, job, repository against a real DB | A user journey through the real UI against the full running stack |
| Real | Everything in-process | App kernel, container, router, ORM, real test database, synchronous queue, real serialization | Browser, frontend, backend, DB |
| Faked | Nothing, or unmanaged ports (clock, randomness, outbound adapters) | Only unmanaged out-of-process dependencies: third-party HTTP, payment, email/SMS transport, external queues you do not own | Only third parties you do not control |
| Driver | Direct calls | In-process HTTP client / test client / kernel | Browser driver + PageObjects |
| Budget | ≤ 10 ms per test | ≤ 200 ms per test | Seconds; few tests |
| Share of tests | Most logic-heavy code | Most behavior of a backend service | Only critical journeys (login, checkout, payment, permissions, core CRUD path) |

## Choosing the level for a criterion

1. Can the behavior be observed by calling a pure function or a domain object? → **unit**.
2. Does it depend on persistence, routing, validation, authorization, serialization, transactions, or wiring between components? → **integration**.
3. Does it depend on the browser: rendering, navigation, client-side state, real user interaction across pages? → **e2e**.
4. A behavior already covered at a lower level does not get an e2e test unless it is part of a critical journey.

If a bug is found at a higher level, add a test at the lowest level that reproduces it, too.

## Rules per level

### unit
- No network, filesystem, database, real clock or sleeps.
- Construct the subject with real collaborators from your own code. Replace only ports to the outside world.
- One behavior per test, arrange / act / assert with a single act.

### integration
- Real database with per-test isolation (transaction rollback, per-worker database, or truncate). Never share mutable state across tests.
- Write through the public interface (API, command) and **read the result back through the public interface**. Direct DB assertions only for side effects the spec defines that have no read path (audit rows, outbox records).
- Assert the response contract (status **and** body values), not just the status code.
- Third-party HTTP is blocked by default; every allowed call is explicitly faked. Unexpected outbound calls fail the test.
- Background jobs run synchronously, and their outcome is asserted, not merely that they were dispatched.

### e2e
- Drive the UI only through PageObjects. Test bodies contain no selectors.
- Set up data and authentication through the API or test-only commands, not through the UI (one dedicated UI login test is enough).
- Each test creates its own uniquely named data; no order dependence, no shared accounts that tests mutate.
- Assert user-visible business facts on the specific entity: exact texts, values, counts. Where persistence matters, re-navigate or reload and assert again.
- At least one negative path per critical journey (declined card, forbidden action, validation error) with its exact message.

## Naming

Test name = criterion ID + behavior in domain words, e.g. `[CART-003] order of exactly 100.00 ships free`. See `traceability.md`.
