import { describe, expect, test } from "bun:test";
import { calculateOrderTotal } from "../src/services/pricing";

describe("calculateOrderTotal", () => {
  test("diskon normal mengurangi subtotal", () => {
    expect(calculateOrderTotal(100000, [10000, 5000])).toBe(85000);
  });

  test("diskon sama dengan subtotal menghasilkan nol", () => {
    expect(calculateOrderTotal(50000, [50000])).toBe(0);
  });

  test("diskon melebihi subtotal dibatasi ke nol", () => {
    expect(calculateOrderTotal(30000, [20000, 25000])).toBe(0);
  });
});
