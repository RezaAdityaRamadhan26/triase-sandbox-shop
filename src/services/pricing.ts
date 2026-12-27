export function calculateOrderTotal(subtotal: number, discounts: number[]): number {
  const totalDiscount = discounts.reduce((sum, discount) => sum + discount, 0);
  const total = subtotal - totalDiscount;

  return Math.max(0, total);
}
