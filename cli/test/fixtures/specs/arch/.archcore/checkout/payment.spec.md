---
title: "Checkout payment"
status: accepted
tags:
  - "checkout"
---

## Normative Behavior

1. [CHK-004] WHEN a customer pays a cart with a valid card, the checkout MUST create a paid order with the cart total.
2. [CHK-005] IF the card is declined, THEN the checkout MUST show "Card declined" and MUST NOT create an order.
