import { describe, expect, test } from "bun:test";
import { InvalidBearerTokenError, parseBearerPayload } from "../src/services/auth-token";

function encode(payload: unknown): string {
  return Buffer.from(JSON.stringify(payload), "utf8").toString("base64");
}

describe("parseBearerPayload (regression TR-9262-CHE)", () => {
  test("token bearer valid ter-parse dengan benar", () => {
    const header = `Bearer h.${encode({ sub: "user-1", exp: 1893456000 })}.sig`;
    expect(parseBearerPayload(header)).toEqual({ sub: "user-1", exp: 1893456000 });
  });

  test("token dengan segmen tidak lengkap ditolak terkontrol", () => {
    expect(() => parseBearerPayload("Bearer h.sig")).toThrow(InvalidBearerTokenError);
  });

  test("payload bukan JSON melempar InvalidBearerTokenError, bukan SyntaxError mentah", () => {
    const header = `Bearer h.${Buffer.from("{not-json", "utf8").toString("base64")}.sig`;
    expect(() => parseBearerPayload(header)).toThrow(InvalidBearerTokenError);
  });
});
