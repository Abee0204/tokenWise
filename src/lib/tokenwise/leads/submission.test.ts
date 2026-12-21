import { describe, expect, it, vi } from "vitest";
import { createSubmissionGuard, LEAD_CLIENT_TIMEOUT_MS, readSubmissionResult, submitLeadRequest } from "./submission";

describe("lead submission outcomes", () => {
  it("keeps the original ID for a manual retry and blocks concurrent submissions", () => {
    const makeId = vi.fn().mockReturnValueOnce("first").mockReturnValueOnce("second");
    const guard = createSubmissionGuard(makeId);
    expect(guard.begin("same")).toBe("first");
    expect(guard.begin("same")).toBeNull();
    expect(guard.begin("changed")).toBeNull();
    guard.end();
    expect(guard.begin("same")).toBe("first");
    guard.end();
    expect(guard.begin("changed")).toBe("second");
    expect(makeId).toHaveBeenCalledTimes(2);
  });

  it("treats a lost response as uncertain without retrying", async () => {
    const transport = vi.fn<typeof fetch>().mockRejectedValue(new Error("connection lost"));
    expect(await submitLeadRequest({ email: "test@example.com" }, "original", transport)).toEqual({ kind: "uncertain" });
    expect(transport).toHaveBeenCalledOnce();
    const [, options] = transport.mock.calls[0];
    expect(JSON.parse(options!.body as string)).toMatchObject({ submissionId: "original" });
    expect(options!.signal).toBeDefined();
    expect(LEAD_CLIENT_TIMEOUT_MS).toBe(70_000);
  });

  it("treats interrupted response bodies and server errors as uncertain", async () => {
    for (const response of [new Response("{", { status: 200 }), Response.json({ ok: false, error: { code: "UNAVAILABLE" } }, { status: 503 })]) {
      expect(await readSubmissionResult(response)).toEqual({ kind: "uncertain" });
    }
  });

  it("distinguishes confirmed rejection from a successful save", async () => {
    expect(await readSubmissionResult(Response.json({ ok: false, error: { code: "INVALID_REQUEST" } }, { status: 400 })))
      .toMatchObject({ kind: "failure" });
    expect(await readSubmissionResult(Response.json({ ok: false, error: { code: "RATE_LIMITED" } }, { status: 429 })))
      .toMatchObject({ kind: "failure" });
    expect(await readSubmissionResult(Response.json({ ok: true, status: "saved", emailStatus: "accepted" })))
      .toEqual({ kind: "saved", emailStatus: "accepted" });
  });

  it("does not claim a lead was unsaved when publication fails after saving", async () => {
    expect(await readSubmissionResult(Response.json({ ok: false, error: { code: "PUBLICATION_UNAVAILABLE" } }, { status: 503 })))
      .toMatchObject({ kind: "failure", message: expect.stringContaining("may already be saved") });
  });
});
