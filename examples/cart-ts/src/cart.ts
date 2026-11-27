import type { CartLine, Quote } from './contracts';

const FREE_SHIPPING_FROM_CENTS = 10000;
const SHIPPING_CENTS = 490;

export function quote(lines: CartLine[]): Quote {
  if (lines.length === 0) throw new Error('Cart is empty');
  const subtotalCents = lines.reduce((sum, line) => sum + line.unitPriceCents * line.qty, 0);
  const shippingCents = subtotalCents > FREE_SHIPPING_FROM_CENTS ? 0 : SHIPPING_CENTS;
  return { subtotalCents, shippingCents, totalCents: subtotalCents + shippingCents };
}
