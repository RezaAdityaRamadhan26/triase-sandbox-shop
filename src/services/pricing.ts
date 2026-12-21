export function calculateOrderTotal(subtotal: number, discounts: number[]): number {
  const totalDiscount = discounts.reduce((sum, discount) => sum + discount, 0);
  const total = subtotal - totalDiscount;

  if (total < 0) {
    throw new RangeError("Calculated checkout total cannot be negative");
  }

  return total;
}
