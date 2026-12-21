// The route has a 60s execution limit. Allow 10s for response transit and
// browser scheduling after the server deadline.
export const LEAD_CLIENT_TIMEOUT_MS = 70_000;
export const UNCERTAIN_SUBMISSION = "Your request may have been processed. Please check your inbox and spam folder before trying again.";

export function createSubmissionGuard(makeId: () => string = () => crypto.randomUUID()) {
  let pending = false;
  let submission: { fingerprint: string; id: string } | undefined;
  return {
    begin(fingerprint: string): string | null {
      if (pending) return null;
      if (!submission || submission.fingerprint !== fingerprint) submission = { fingerprint, id: makeId() };
      pending = true;
      return submission.id;
    },
    end() { pending = false; },
  };
}

type SubmissionResult =
  | { kind: "saved"; emailStatus?: string }
  | { kind: "failure"; message: string }
  | { kind: "uncertain" };

export async function submitLeadRequest(payload: object, id: string, transport: typeof fetch = fetch): Promise<SubmissionResult> {
  try {
    const response = await transport("/api/leads", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...payload, submissionId: id }),
      signal: AbortSignal.timeout(LEAD_CLIENT_TIMEOUT_MS),
    });
    return await readSubmissionResult(response);
  } catch { return { kind: "uncertain" }; }
}

export async function readSubmissionResult(response: Response): Promise<SubmissionResult> {
  try {
    const body = await response.json() as { ok?: boolean; status?: string; emailStatus?: string; error?: { code?: string } } | null;
    if (response.ok && body?.ok === true && body.status === "saved") {
      return { kind: "saved", emailStatus: body.emailStatus };
    }
    if (body?.ok === false) {
      const code = body.error?.code;
      if (code === "PUBLICATION_UNAVAILABLE") return { kind: "failure", message: "The shareable report could not be published. Your contact may already be saved. Check your inbox before trying again." };
      if (code === "PUBLICATION_RATE_LIMITED") return { kind: "failure", message: "The report publication limit was reached. Your contact may already be saved. Check your inbox before trying again." };
      if (response.status === 429 && code === "RATE_LIMITED") return { kind: "failure", message: "Too many requests. Please try again after the rate limit resets." };
      if ([400, 403, 409, 413, 415].includes(response.status)) {
        return { kind: "failure", message: "The request was rejected. Check your details before trying again." };
      }
    }
  } catch { /* An interrupted response cannot confirm whether the save happened. */ }
  // A 5xx can occur after the lead has been saved.
  return { kind: "uncertain" };
}
