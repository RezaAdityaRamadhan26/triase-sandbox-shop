export interface BearerPayload {
  sub: string;
  exp?: number;
}

// Decodes a synthetic JWT payload. Signature verification is outside this demo parser.
export function parseBearerPayload(header: string): BearerPayload {
  if (!header.startsWith("Bearer ")) {
    throw new Error("Invalid Authorization header");
  }

  const parts = header.slice("Bearer ".length).split(".");
  if (parts.length < 2 || !parts[1]) {
    throw new Error("Invalid bearer token");
  }

  const payload: unknown = JSON.parse(
    Buffer.from(parts[1], "base64url").toString("utf8"),
  );

  if (
    typeof payload !== "object" ||
    payload === null ||
    Array.isArray(payload) ||
    typeof (payload as { sub?: unknown }).sub !== "string"
  ) {
    throw new Error("Invalid bearer payload");
  }

  const { sub, exp } = payload as { sub: string; exp?: unknown };
  if (exp !== undefined && typeof exp !== "number") {
    throw new Error("Invalid bearer payload");
  }

  return exp === undefined ? { sub } : { sub, exp };
}
