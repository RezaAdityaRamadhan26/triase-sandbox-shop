export interface BearerPayload {
  sub: string;
  exp?: number;
}

export class InvalidBearerTokenError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidBearerTokenError";
  }
}

// Decodes a synthetic JWT payload. Signature verification is outside this demo parser.
export function parseBearerPayload(header: string): BearerPayload {
  const token = header.replace(/^Bearer /, "");
  const parts = token.split(".");
  if (parts.length !== 3) {
    throw new InvalidBearerTokenError("Bearer token must have three segments");
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(parts[1], "base64").toString("utf8"));
  } catch {
    throw new InvalidBearerTokenError("Bearer token payload is not valid JSON");
  }

  if (
    typeof parsed !== "object" ||
    parsed === null ||
    typeof (parsed as { sub?: unknown }).sub !== "string"
  ) {
    throw new InvalidBearerTokenError("Bearer token payload must contain a string 'sub'");
  }

  return { ...(parsed as BearerPayload) };
}
