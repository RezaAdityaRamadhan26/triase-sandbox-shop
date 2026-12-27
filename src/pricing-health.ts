import { calculateOrderTotal } from "./services/pricing";

const scenarios = [
  { discount: 20_000, expected: 80_000 },
  { discount: 100_000, expected: 0 },
  { discount: 150_000, expected: 0 },
];

export function checkPricing() {
  const subtotal = 100_000;
  const cases = scenarios.map(({ discount, expected }) => {
    try {
      const actual = calculateOrderTotal(subtotal, [discount]);
      return { discount, expected, actual, passed: actual === expected, error: null };
    } catch (error) {
      const name = error instanceof RangeError ? "RangeError" : "Calculation failed";
      return { discount, expected, actual: null, passed: false, error: name };
    }
  });
  const passed = cases.filter((result) => result.passed).length;
  return { status: passed === cases.length ? "PASSED" : "FAILED", subtotal, passed, cases };
}
