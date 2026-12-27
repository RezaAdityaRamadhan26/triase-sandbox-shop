import { describe, expect, test } from "bun:test";
import { calculateOrderTotal } from "../src/services/pricing";

describe("calculateOrderTotal", () => {
  test("menghitung total setelah beberapa diskon", () => {
    expect(calculateOrderTotal(100, [10, 20])).toBe(70);
  });

  test("mengembalikan nol ketika diskon sama dengan subtotal", () => {
    expect(calculateOrderTotal(100, [40, 60])).toBe(0);
  });

  test("membatasi total ke nol ketika diskon melebihi subtotal", () => {
    expect(calculateOrderTotal(100, [60, 50])).toBe(0);
  });
});
