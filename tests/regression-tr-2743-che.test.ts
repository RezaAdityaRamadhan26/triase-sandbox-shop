import { describe, expect, test } from "bun:test";
import { calculateOrderTotal } from "../src/services/pricing";

describe("calculateOrderTotal", () => {
  test("membatasi total minimum nol saat diskon melebihi subtotal", () => {
    expect(calculateOrderTotal(100000, [60000, 50000])).toBe(0);
  });

  test("mengurangi subtotal dengan seluruh diskon normal", () => {
    expect(calculateOrderTotal(100000, [20000, 10000])).toBe(70000);
  });

  test("menghasilkan nol saat diskon sama dengan subtotal", () => {
    expect(calculateOrderTotal(100000, [60000, 40000])).toBe(0);
  });
});
