---
title: "Cart quote examples"
status: accepted
---

Amounts are in cents in the contract (`subtotalCents`, `shippingCents`, `totalCents`).

## Examples

### CART-001 (level: unit)
| lines                          | subtotalCents | shippingCents | totalCents |
| 1 x MUG at 4999                | 4999          | 490           | 5489       |
| 1 x MUG at 9999                | 9999          | 490           | 10489      |

### CART-002 (level: unit)
| lines                          | subtotalCents | shippingCents | totalCents |
| 2 x MUG at 5000                | 10000         | 0             | 10000      |
| 1 x LAMP at 10001              | 10001         | 0             | 10001      |

### CART-003 (level: unit)
| lines                          | subtotalCents | shippingCents | totalCents |
| 3 x PEN at 150, 1 x MUG at 4999 | 5449         | 490           | 5939       |

### CART-004 (level: unit)
| lines | error           |
| none  | "Cart is empty" |
