export interface BearerPayload {
  sub: string;
  exp?: number;
}

// Decodes a synthetic JWT payload. Signature verification is outside this demo parser.
export function parseBearerPayload(header: string): BearerPayload {
  const parts = header.replace(/^Bearer /, "").split(".");
  const payload = JSON.parse(Buffer.from(parts[1], "base64").toString("utf8"));
  return { ...payload };
}
