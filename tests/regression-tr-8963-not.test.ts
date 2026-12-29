import { describe, expect, test } from "bun:test";
import { parseBearerPayload } from "../src/services/auth-token";

describe("parseBearerPayload", () => {
  test("mendekode payload Bearer yang valid", () => {
    const payload = { sub: "user_123", exp: 1700000000 };
    const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
    const header = `Bearer synthetic.${encoded}.signature`;

    expect(parseBearerPayload(header)).toEqual(payload);
  });

  test("menolak header atau segmen payload yang tidak valid", () => {
    expect(() => parseBearerPayload("synthetic.e30.signature")).toThrow(
      "Invalid Authorization header",
    );
    expect(() => parseBearerPayload("Bearer synthetic..signature")).toThrow(
      "Invalid bearer token",
    );
  });

  test("menolak payload tanpa sub string atau exp numerik", () => {
    const encoded = Buffer.from(
      JSON.stringify({ sub: 42, exp: "soon" }),
    ).toString("base64url");

    expect(() => parseBearerPayload(`Bearer synthetic.${encoded}.signature`)).toThrow(
      "Invalid bearer payload",
    );
  });
});
