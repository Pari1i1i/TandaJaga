import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setCsrfToken } from "./api";
import {
  getDistributionDetail,
  listDistributions,
  revokeDistribution,
} from "./distributionsApi";

describe("distributionsApi", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    setCsrfToken("csrf-dashboard-123");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
    setCsrfToken(null);
  });

  it("builds query parameters for listDistributions", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          items: [],
          pagination: { page: 2, limit: 6, total: 0, total_pages: 1 },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    await listDistributions({
      mode: "controlled_link",
      q: "Nusantara",
      page: 2,
      limit: 6,
      includeSummary: true,
    });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(
      "/api/v1/distributions?mode=controlled_link&q=Nusantara&page=2&limit=6&include_summary=true",
    );
    expect(init?.method).toBe("GET");
    expect(init?.credentials).toBe("include");
  });

  it("fetches single distribution detail", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ id: "dist-1", tracking_id: "TJ-8K2M-9P1Q" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    const res = await getDistributionDetail("dist-1");
    expect(res.tracking_id).toBe("TJ-8K2M-9P1Q");
    expect(fetchMock.mock.calls[0][0]).toBe("/api/v1/distributions/dist-1");
  });

  it("sends POST revoke with CSRF token", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          distribution_id: "dist-1",
          tracking_id: "TJ-8K2M-9P1Q",
          status: "revoked",
          revoked_at: "2026-12-24T12:00:00Z",
          vault_purged: true,
          already_revoked: false,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const res = await revokeDistribution("dist-1");
    expect(res.status).toBe("revoked");
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/v1/distributions/dist-1/revoke");
    expect(init?.method).toBe("POST");
    expect(new Headers(init?.headers).get("X-CSRF-Token")).toBe(
      "csrf-dashboard-123",
    );
  });
});

