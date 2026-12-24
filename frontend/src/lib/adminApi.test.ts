import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  getAdminStats,
  listAdminAuditLogs,
  listAdminUsers,
  updateAdminUserStatus,
} from "./adminApi";
import { setCsrfToken } from "./api";

describe("adminApi", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    setCsrfToken("csrf-admin-77");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
    setCsrfToken(null);
  });

  it("fetches admin stats and user list with filters", async () => {
    fetchMock
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ summary: {}, daily_series: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ items: [], pagination: {} }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );

    await getAdminStats();
    expect(fetchMock.mock.calls[0][0]).toBe("/api/v1/admin/stats");

    await listAdminUsers({ search: "raka", status: "suspended", page: 1, limit: 10 });
    expect(fetchMock.mock.calls[1][0]).toBe(
      "/api/v1/admin/users?search=raka&status=suspended&page=1&limit=10",
    );
  });

  it("sends PATCH user status with CSRF header and fetches filtered audit logs", async () => {
    fetchMock
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ user: { id: "u-1" }, sessions_revoked: 1 }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ items: [], pagination: {}, severity_counts: {} }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );

    await updateAdminUserStatus("u-1", true);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/v1/admin/users/u-1/status");
    expect(init?.method).toBe("PATCH");
    expect(new Headers(init?.headers).get("X-CSRF-Token")).toBe("csrf-admin-77");

    await listAdminAuditLogs({ severity: "blocked", page: 1, limit: 10 });
    expect(fetchMock.mock.calls[1][0]).toBe(
      "/api/v1/admin/audit-logs?severity=blocked&page=1&limit=10",
    );
  });
});

