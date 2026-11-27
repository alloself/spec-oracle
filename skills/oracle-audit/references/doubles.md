<!-- Generated from core/doubles.md by scripts/sync.mjs. Edit the source, then run: node scripts/sync.mjs -->

# Test doubles: what to fake and what never to fake

Preference order: **real implementation → fake → stub → mock (interaction verification)**. Replace a real dependency only for a concrete reason: it is out-of-process and not owned by you, slow, nondeterministic (clock, randomness), or impossible to trigger (provider outage, rate limit).

## Classify every dependency

| Kind | Examples | Rule |
|---|---|---|
| In-process, yours | Domain classes, services, value objects, helpers, ORM models | **Never fake.** Calls between your own classes are implementation details |
| Managed out-of-process (only your app talks to it) | Your database, your cache, your file storage | **Use the real thing** in integration tests (test DB, in-memory driver of the same engine where faithful) |
| Unmanaged out-of-process (others can observe it) | Third-party HTTP APIs, payment provider, email/SMS transport, message bus to other teams | **Fake at the boundary.** Verify outgoing calls only when the call itself is the specified behavior (amount charged, recipient of the email) |
| Nondeterminism | Clock, randomness, UUIDs | Control it: frozen/fake clock, seeded random, injected id generator |

## Rules

1. Never fake the unit under test, its own module, or a partial of it.
2. Never assert interactions with a **stub** (something that returns data to the subject). Assert the outcome the data leads to. "`getUser` was called" is never a behavior.
3. Verify interactions only for **state-changing outgoing calls across an unmanaged boundary**, and only on the arguments the spec cares about.
4. A test where the double returns X and the assertion checks X is a tautology: it tests the double.
5. Block unexpected outbound network calls globally in tests (stray-request prevention), so a missing fake fails loudly.
6. Background work (jobs, events, listeners) runs for real and synchronously in behavior tests. "A job was dispatched" is not an outcome; the job's effect is.
7. Fakes of your own infrastructure (in-memory repository) must pass the same contract tests as the real adapter.
8. Mock HTTP at the network layer (request interception) rather than replacing your HTTP client module, so serialization and headers stay real.

## Design for replaceable boundaries

Pass external dependencies in rather than constructing them internally:

```ts
// Easy to replace at the boundary
function processPayment(order, paymentClient) { return paymentClient.charge(order.total) }

// Hard to replace
function processPayment(order) { return new StripeClient(process.env.STRIPE_KEY).charge(order.total) }
```

Prefer one function per external operation over a generic fetcher, so each fake returns one specific shape and test setup needs no conditional logic:

```ts
const api = {
  getUser: (id) => fetch(`/users/${id}`),
  createOrder: (data) => fetch('/orders', { method: 'POST', body: data }),
}
```

## Interaction verification, done right

```ts
// BAD: asserts a query on a stub, says nothing about behavior
expect(userRepo.findById).toHaveBeenCalledWith(42)

// BAD: internal collaborator
expect(paymentService.process).toHaveBeenCalled()

// GOOD: unmanaged boundary, the call IS the specified behavior, only the arguments that matter
expect(paymentGateway.charge).toHaveBeenCalledWith(expect.objectContaining({ amountCents: 10490, currency: 'EUR' }))
```
