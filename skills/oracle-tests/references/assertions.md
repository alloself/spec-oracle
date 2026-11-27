<!-- Generated from core/assertions.md by scripts/sync.mjs. Edit the source, then run: node scripts/sync.mjs -->

# Assertion strength

Ask of every assertion: **"If the feature were broken, would this fail?"** And of every test: **"If this passes, what business fact do I now know?"**

## Strength ladder (strongest first)

1. Exact value equality on the full relevant result (`toEqual`, `assertSame`, `==` on a whole dict/DTO).
2. Exact value of each field the criterion names.
3. Exact error type **and** message/code for error paths.
4. Exact collection content and order (or content when order is unspecified).
5. State read back through the public interface after the action (persistence).
6. Partial matching (`objectContaining`, `toMatchObject`, `assertJsonPath`) only to ignore fields the criterion does not mention.

Weak checks may appear as guards but never as the only assertion of a test.

## Weak → strong replacements

| Weak (never the only assertion) | Strong |
|---|---|
| `toBeDefined()`, `not.toBeNull()`, `assertNotNull`, `assert x is not None` | Assert the value itself |
| `toBeTruthy()` / `toBeFalsy()` / `assertTrue($x)` on a non-boolean | `toBe(true)` on a real boolean, or the exact value |
| `toHaveBeenCalled()`, `assert_called_once()` | The observable outcome; or, for an unmanaged boundary, the call **with the arguments the spec defines** |
| Status code only (`assertOk()`, `status_code == 200`) | Status **and** body values **and** read-back |
| `toBeVisible()` on a toast/container/page | Exact text of the specific element (`toHaveText('Order ORD-1042 paid')`) |
| URL check only | URL plus the content that proves the right entity is shown |
| `count > 0`, `toHaveCount(n>0)`, `assertNotEmpty` | Exact count and the identities of the items |
| `toThrow()` with no matcher | `toThrow(InsufficientFunds)` + message or code |
| Snapshot of a whole DOM or response | Explicit assertions on the fields the criterion names |
| Asserting the value the test just typed into an input | Assert what the system did with it (saved, rendered elsewhere, sent) |
| Asserting data the test itself injected through a mock | Assert the system's transformation of it |
| `not.toBeVisible()` on something that never appeared | Make it appear first, then assert it disappears; or assert absence by count = 0 on a list that is otherwise populated |

## Structure

- One behavior per test. Several assertions are fine when they describe one outcome; use soft assertions if the runner has them so all mismatches are reported.
- No conditionals, loops or try/catch around assertions in a test body. A test that can take a path without asserting is a smell. Parametrize instead.
- Every async assertion is awaited.
- Error-path tests assert that the failure happened **and** that the success side effect did not (declined card → error message **and** no order created).
- Boundaries: test at, just below and just above every limit the spec names. This is what kills `>` vs `>=` mutants.
