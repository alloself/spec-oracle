// Public contract of the cart module. Implemented by `quote` exported from `src/cart.ts`.

export interface CartLine {
  sku: string;
  unitPriceCents: number;
  qty: number;
}

export interface Quote {
  subtotalCents: number;
  shippingCents: number;
  totalCents: number;
}

/** `quote(lines)` returns the quote for a cart. Throws an Error when the cart cannot be quoted. */
export type QuoteCart = (lines: CartLine[]) => Quote;
