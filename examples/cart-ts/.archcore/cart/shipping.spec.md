---
title: "Cart quote and shipping"
status: accepted
tags:
  - "cart"
---

## Normative Behavior

1. [CART-001] IF the cart subtotal is below 100.00, THEN the quote MUST charge 4.90 shipping.
2. [CART-002] WHEN the cart subtotal is 100.00 or more, the quote MUST charge 0.00 shipping.
3. [CART-003] The quote MUST state a total equal to the subtotal plus shipping.

## Failure Behavior

4. [CART-004] IF the cart has no lines, THEN quoting MUST fail with the message "Cart is empty".
