import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ read: vi.fn(), fonts: vi.fn(), render: vi.fn() }));
vi.mock("@/lib/tokenwise/reports/cached-report", () => ({ readPublicReport: mocks.read }));
vi.mock("@/lib/tokenwise/reports/preview-fonts", () => ({ previewFonts: mocks.fonts }));
vi.mock("next/og", () => ({ ImageResponse: class {
  constructor(...args: unknown[]) { mocks.render(...args); }
  async arrayBuffer() { return new ArrayBuffer(8); }
} }));
import { GET } from "../../../app/reports/[id]/preview/route";

const context = { params: Promise.resolve({ id: "123e4567-e89b-42d3-a456-426614174000" }) };
const request = new Request("https://untrusted.example/reports/id/preview");

describe("preview route", () => {
  it("returns a cacheable PNG only after successful rendering", async () => {
    mocks.read.mockResolvedValue({ id: "public" });
    mocks.fonts.mockResolvedValue([]);
    const response = await GET(request, context);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/png");
    expect(response.headers.get("cache-control")).toContain("s-maxage");
    expect(mocks.render).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ width: 1200, height: 630 }));
  });
  it("does not cache missing reports, database outages or rendering failures", async () => {
    mocks.read.mockResolvedValueOnce(null).mockRejectedValueOnce(new Error("private database detail"));
    for (const status of [404, 503]) {
      const response = await GET(request, context);
      expect(response.status).toBe(status);
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(await response.text()).not.toContain("private");
    }
    mocks.read.mockResolvedValueOnce({ id: "public" });
    mocks.fonts.mockRejectedValueOnce(new Error("private filesystem detail"));
    const response = await GET(request, context);
    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toBe("no-store");
  });
});
