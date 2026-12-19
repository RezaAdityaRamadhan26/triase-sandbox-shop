export interface TriaseErrorReportInput {
  serviceSlug: string;
  title: string;
  description: string;
  stackTrace?: string;
  affectedRequests?: number;
}

export type TriaseWebhookResult =
  | { forwarded: true; incidentCode?: string }
  | { forwarded: false; reason: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function extractIncidentCode(body: unknown): string | undefined {
  if (!isRecord(body)) {
    return undefined;
  }

  if (isRecord(body.item) && typeof body.item.code === "string" && body.item.code.length > 0) {
    return body.item.code;
  }

  if (typeof body.incidentCode === "string" && body.incidentCode.length > 0) {
    return body.incidentCode;
  }

  if (isRecord(body.data) && typeof body.data.incidentCode === "string") {
    return body.data.incidentCode;
  }

  return undefined;
}

export async function reportErrorToTriase(
  input: TriaseErrorReportInput,
): Promise<TriaseWebhookResult> {
  const apiUrl = process.env.TRIASE_API_URL?.trim();
  const webhookKey = process.env.TRIASE_WEBHOOK_KEY?.trim();

  if (!apiUrl || !webhookKey) {
    return {
      forwarded: false,
      reason: "webhook_not_configured",
    };
  }

  const endpoint = `${apiUrl.replace(/\/+$/, "")}/api/incidents/report`;

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-webhook-key": webhookKey,
      },
      body: JSON.stringify({
        serviceSlug: input.serviceSlug,
        title: input.title,
        description: input.description,
        stackTrace: input.stackTrace,
        affectedRequests: input.affectedRequests ?? 1,
      }),
      signal: AbortSignal.timeout(3000),
    });

    if (!response.ok) {
      return {
        forwarded: false,
        reason: `http_${response.status}`,
      };
    }

    let parsed: unknown;
    try {
      parsed = await response.json();
    } catch {
      parsed = undefined;
    }

    const incidentCode = extractIncidentCode(parsed);
    return incidentCode
      ? { forwarded: true, incidentCode }
      : { forwarded: true };
  } catch (error) {
    const reason = error instanceof Error ? error.message : "network_error";
    return {
      forwarded: false,
      reason,
    };
  }
}
