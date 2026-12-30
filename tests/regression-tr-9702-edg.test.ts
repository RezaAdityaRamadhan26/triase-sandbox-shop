import { describe, expect, test } from "bun:test";
import {
  GatewayTimeoutError,
  UPSTREAM_TIMEOUT_MS,
  fetchUpstreamGateway,
} from "../src/services/gateway";

describe("TR-9702-EDG gateway timeout regression", () => {
  test("menyelesaikan panggilan upstream yang lebih lambat dari batas lama", async () => {
    const result = await fetchUpstreamGateway();

    expect(result).toEqual({ status: "ok" });
  });

  test("batas timeout lebih besar dari latensi upstream sintetis", () => {
    expect(UPSTREAM_TIMEOUT_MS).toBeGreaterThan(120);
  });

  test("GatewayTimeoutError mempertahankan nama dan pesan error", () => {
    const error = new GatewayTimeoutError("synthetic timeout");

    expect(error.name).toBe("GatewayTimeoutError");
    expect(error.message).toBe("synthetic timeout");
  });
});
