# Feature Specification: Cart shipping

**Feature Branch**: `003-cart-shipping`
**Spec Key**: CART

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Free shipping (Priority: P1)

**Acceptance Scenarios**:

1. **Given** a cart with subtotal 100.00, **When** the customer checks out, **Then** shipping is 0.00.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: System MUST charge 4.90 shipping for subtotals below 100.00.
- **FR-002**: System MUST charge no shipping for subtotals of 100.00 or more.
- **FR-003**: System MUST show the shipping cost before payment [NEEDS CLARIFICATION: rounding?]

## Examples (oracle)

### CART-FR-001 — Paid shipping (level: integration)
| subtotal | shipping | total  |
| 99.99    | 4.90     | 104.89 |

### FR-002 — Free shipping (level: integration)
| subtotal | shipping | total  |
| 100.00   | 0.00     | 100.00 |
