// Estimate pricing (Colin, final): GCore carries NO markups and NO
// reseller cost prices. The price a customer sees is the distributor
// (Standard Golf / Par Aide) LIST price, stored in sell_price, and it
// is an ESTIMATE only. Southern Links sets the actual price
// internally when Colin sends them the order, then orders from the
// distributor. Every customer-facing price, line total, and order
// total must be labeled as an estimate with the final-price note —
// use these constants/helpers everywhere instead of hard-coding the
// wording, so the copy can never drift between screens and emails.

export const ESTIMATED_PRICE_LABEL = 'Estimated price';

/** Short form for tight spots; pair it with FINAL_PRICE_NOTE nearby. */
export const ESTIMATED_PRICE_SHORT_LABEL = 'Est.';

export const ESTIMATED_TOTAL_LABEL = 'Estimated total';

export const ESTIMATED_SUBTOTAL_LABEL = 'Estimated subtotal';

export const FINAL_PRICE_NOTE =
  'Final price confirmed by Southern Links before fulfillment.';

/** Full note for catalog / cart / checkout / confirmation / terms. */
export const ESTIMATE_PRICING_NOTE = `Prices shown are distributor list prices and are estimates. ${FINAL_PRICE_NOTE}`;

/** Admin-facing label for the customer-visible estimate column. */
export const ADMIN_ESTIMATE_PRICE_LABEL = 'Estimate (list)';

export function formatMoney(amount: number): string {
  return `$${amount.toFixed(2)}`;
}

/** "Est. $12.34" — for tight spots with FINAL_PRICE_NOTE nearby. */
export function formatEstimatedPrice(amount: number): string {
  return `${ESTIMATED_PRICE_SHORT_LABEL} ${formatMoney(amount)}`;
}

/** "Estimated total: $12.34" — for emails and summary rows. */
export function formatEstimatedTotal(amount: number): string {
  return `${ESTIMATED_TOTAL_LABEL}: ${formatMoney(amount)}`;
}
