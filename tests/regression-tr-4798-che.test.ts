import { describe, expect, it } from "bun:test";
import { calculateOrderTotal } from "../src/services/pricing";

describe("calculateOrderTotal", () => {
  it("mengurangi subtotal dengan seluruh diskon untuk transaksi normal", () => {
    expect(calculateOrderTotal(100, [10, 15])).toBe(75);
  });

  it("menghasilkan nol saat total diskon sama dengan subtotal", () => {
    expect(calculateOrderTotal(50, [20, 30])).toBe(0);
  });

  it("membatasi total ke nol saat diskon melebihi subtotal", () => {
    expect(calculateOrderTotal(50, [30, 40])).toBe(0);
  });
});
