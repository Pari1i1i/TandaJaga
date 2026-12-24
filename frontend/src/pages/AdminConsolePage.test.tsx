import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppRoutes } from "../App";
import { AuthProvider } from "../context/AuthContext";
import { setCsrfToken } from "../lib/api";

function adminMeResponse() {
  return new Response(
    JSON.stringify({
      user: {
        id: "u-admin",
        email: "admin@tandajaga.demo",
        full_name: "Super Admin",
        role: "security_admin",
      },
      csrf_token: "csrf-admin-test",
    }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );
}

function statsPayload() {
  return {
    summary: {
      total_users: 4,
      active_users: 3,
      suspended_users: 1,
      total_distributions: 12,
      zero_retention_count: 8,
      vault_count: 4,
      active_links: 2,
      locked_links: 1,
      revoked_links: 1,
      failed_pin_events: 3,
      blocked_admin_attempts: 2,
    },
    mode_ratio: { zero_retention_pct: 66.7, vault_pct: 33.3 },
    daily_series: [
      { date: "2026-12-23", controlled_links: 1, protected_exports: 2, total: 3, security_alerts: 1 },
      { date: "2026-12-24", controlled_links: 2, protected_exports: 3, total: 5, security_alerts: 0 },
    ],
  };
}

function usersPayload() {
  return {
    items: [
      {
        id: "u-dina",
        email: "dina@mail.id",
        full_name: "Dina Kartika",
        role: "owner",
        is_suspended: false,
        status: "active",
        distribution_count: 4,
        created_at: "2026-12-10T10:00:00Z",
      },
      {
        id: "u-raka",
        email: "raka@mail.id",
        full_name: "Raka Pratama",
        role: "owner",
        is_suspended: true,
        status: "suspended",
        distribution_count: 2,
        created_at: "2026-12-09T10:00:00Z",
      },
    ],
    pagination: { page: 1, limit: 10, total: 2, total_pages: 1 },
  };
}

function logsPayload() {
  return {
    items: [
      {
        id: "log-1",
        actor_role: "security_admin",
        action: "admin_doc_access_blocked",
        target_type: "document",
        target_id: "vault",
        severity: "blocked",
        summary_text: "Akses berkas oleh Super Admin ditolak",
        ip_masked: "182.1.xxx.44",
        created_at: "2026-12-24T10:22:00Z",
      },
      {
        id: "log-2",
        actor_role: "guest",
        action: "pin_auto_lock",
        target_type: "distribution",
        target_id: "TJ-4R7V-1N9K",
        severity: "critical",
        summary_text: "TJ-4R7V-1N9K dikunci (3x salah PIN)",
        ip_masked: "182.1.xxx.44",
        created_at: "2026-12-24T10:14:00Z",
      },
    ],
    pagination: { page: 1, limit: 10, total: 2, total_pages: 1 },
    severity_counts: { all: 4, blocked: 1, critical: 1, warning: 1, info: 1 },
  };
}

function renderAdmin(path = "/admin") {
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={[path]}>
        <AppRoutes />
      </MemoryRouter>
    </AuthProvider>,
  );
}

describe("AdminConsolePage", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    setCsrfToken(null);
    fetchMock.mockImplementation((input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/auth/me")) return Promise.resolve(adminMeResponse());
      if (url.includes("/admin/stats")) {
        return Promise.resolve(
          new Response(JSON.stringify(statsPayload()), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        );
      }
      if (url.includes("/admin/users/u-dina/status") && init?.method === "PATCH") {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              user: { ...usersPayload().items[0], is_suspended: true, status: "suspended" },
              sessions_revoked: 1,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        );
      }
      if (url.includes("/admin/users")) {
        return Promise.resolve(
          new Response(JSON.stringify(usersPayload()), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        );
      }
      if (url.includes("/admin/audit-logs")) {
        return Promise.resolve(
          new Response(JSON.stringify(logsPayload()), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        );
      }
      return Promise.resolve(new Response("{}", { status: 404 }));
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  it("renders KPI stats, 14-day trend chart, and suspends user with confirmation dialog", async () => {
    const user = userEvent.setup();
    renderAdmin("/admin");

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Ringkasan Keamanan" })).toBeInTheDocument();
      expect(screen.getByTestId("admin-trend-chart")).toBeInTheDocument();
      expect(screen.getByText("Dina Kartika")).toBeInTheDocument();
      expect(screen.getByText("Akses berkas oleh Super Admin ditolak")).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: "Tangguhkan" }));
    expect(screen.getByRole("dialog")).toHaveTextContent("Tangguhkan akun pengguna ini?");

    await user.click(screen.getByRole("button", { name: "Ya, Tangguhkan" }));

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    const patchCall = fetchMock.mock.calls.find(
      ([url, init]) =>
        typeof url === "string" &&
        url.includes("/admin/users/u-dina/status") &&
        init?.method === "PATCH",
    );
    expect(patchCall).toBeDefined();
    expect(new Headers(patchCall?.[1]?.headers).get("X-CSRF-Token")).toBe(
      "csrf-admin-test",
    );
  });

  it("renders security audit logs tab with severity count filter pills", async () => {
    renderAdmin("/admin?tab=logs");

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Log Keamanan Sistem" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Diblokir (1)" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Kritis (1)" })).toBeInTheDocument();
      expect(screen.getByText("TJ-4R7V-1N9K dikunci (3x salah PIN)")).toBeInTheDocument();
    });
  });
});

