import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppRoutes } from "../App";
import { AuthProvider } from "../context/AuthContext";
import { setCsrfToken } from "../lib/api";

function renderAt(initialPath: string) {
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={[initialPath]}>
        <AppRoutes />
      </MemoryRouter>
    </AuthProvider>,
  );
}

function unauthenticatedMeResponse() {
  return new Response(
    JSON.stringify({
      error: { code: "UNAUTHORIZED", message: "Belum masuk." },
    }),
    { status: 401, headers: { "Content-Type": "application/json" } },
  );
}

describe("AuthPage", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    setCsrfToken(null);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  it("logs in owner and redirects to /dashboard on login", async () => {
    const user = userEvent.setup();

    fetchMock
      .mockResolvedValueOnce(unauthenticatedMeResponse())
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            user: {
              id: "u-owner",
              email: "owner@tandajaga.demo",
              full_name: "Fachri Hidayat",
              role: "owner",
            },
            csrf_token: "csrf-owner",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            items: [],
            pagination: { page: 1, limit: 6, total: 0, total_pages: 1 },
            summary: {
              total_distributions: 0,
              active_links: 0,
              protected_exports: 0,
              alert_count: 0,
            },
            recent_events: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );

    renderAt("/login");

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Masuk ke TandaJaga" })).toBeInTheDocument();
    });

    await user.type(screen.getByLabelText("Alamat Email"), "owner@tandajaga.demo");
    await user.type(screen.getByLabelText("Kata Sandi"), "DemoOwner#2026");

    await user.click(screen.getByRole("button", { name: "Masuk ke Dashboard" }));

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Kendali Dokumen" })).toBeInTheDocument();
    });
    expect(screen.getAllByText("Fachri").length).toBeGreaterThan(0);
  });

  it("logs in blind admin and redirects to /admin on login", async () => {
    const user = userEvent.setup();

    fetchMock
      .mockResolvedValueOnce(unauthenticatedMeResponse())
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            user: {
              id: "u-admin",
              email: "admin@tandajaga.demo",
              full_name: "Super Admin",
              role: "security_admin",
            },
            csrf_token: "csrf-admin",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      )
      .mockImplementation((input) => {
        const url = typeof input === "string" ? input : input.toString();
        if (url.includes("/admin/stats")) {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                summary: {
                  total_users: 4,
                  active_users: 3,
                  suspended_users: 1,
                  total_distributions: 4,
                  zero_retention_count: 1,
                  vault_count: 3,
                  active_links: 1,
                  locked_links: 1,
                  revoked_links: 1,
                  failed_pin_events: 2,
                  blocked_admin_attempts: 1,
                },
                mode_ratio: { zero_retention_pct: 25, vault_pct: 75 },
                daily_series: [],
              }),
              { status: 200, headers: { "Content-Type": "application/json" } },
            ),
          );
        }
        if (url.includes("/admin/users")) {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                items: [],
                pagination: { page: 1, limit: 5, total: 0, total_pages: 1 },
              }),
              { status: 200, headers: { "Content-Type": "application/json" } },
            ),
          );
        }
        return Promise.resolve(
          new Response(
            JSON.stringify({
              items: [],
              pagination: { page: 1, limit: 5, total: 0, total_pages: 1 },
              severity_counts: { all: 0, blocked: 0, critical: 0, warning: 0, info: 0 },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        );
      });

    renderAt("/login");

    await waitFor(() => {
      expect(screen.getByLabelText("Alamat Email")).toBeInTheDocument();
    });

    await user.type(screen.getByLabelText("Alamat Email"), "admin@tandajaga.demo");
    await user.type(screen.getByLabelText("Kata Sandi"), "DemoAdmin#2026");
    await user.click(screen.getByRole("button", { name: "Masuk ke Dashboard" }));

    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: "Ringkasan Keamanan" }),
      ).toBeInTheDocument();
    });
    expect(screen.getByRole("link", { name: "Manajemen Akun" })).toBeInTheDocument();
  });

  it("shows error alert when login returns 401 INVALID_CREDENTIALS", async () => {
    const user = userEvent.setup();

    fetchMock
      .mockResolvedValueOnce(unauthenticatedMeResponse())
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: {
              code: "INVALID_CREDENTIALS",
              message: "Email atau kata sandi tidak sesuai.",
            },
          }),
          { status: 401, headers: { "Content-Type": "application/json" } },
        ),
      );

    renderAt("/login");

    await waitFor(() => {
      expect(screen.getByLabelText("Alamat Email")).toBeInTheDocument();
    });

    await user.type(screen.getByLabelText("Alamat Email"), "salah@mail.id");
    await user.type(screen.getByLabelText("Kata Sandi"), "salah1234");
    await user.click(screen.getByRole("button", { name: "Masuk ke Dashboard" }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Email atau kata sandi tidak sesuai.",
      );
    });
  });

  it("validates weak password on register without calling API", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(unauthenticatedMeResponse());

    renderAt("/register");

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Buat Akun Baru" })).toBeInTheDocument();
    });

    await user.type(screen.getByLabelText("Nama Lengkap"), "Budi Santoso");
    await user.type(screen.getByLabelText("Email"), "budi@contoh.id");
    await user.type(screen.getByLabelText("Kata Sandi"), "1234");
    await user.click(screen.getByRole("button", { name: "Buat Akun TandaJaga" }));

    expect(
      screen.getByText("Kata sandi minimal 8 karakter dan mengandung angka."),
    ).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("registers valid owner and redirects to /studio", async () => {
    const user = userEvent.setup();

    fetchMock
      .mockResolvedValueOnce(unauthenticatedMeResponse())
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            user: {
              id: "u-new",
              email: "alya@contoh.id",
              full_name: "Alya Rahma",
              role: "owner",
            },
            csrf_token: "csrf-new",
          }),
          { status: 201, headers: { "Content-Type": "application/json" } },
        ),
      );

    renderAt("/register");

    await waitFor(() => {
      expect(screen.getByLabelText("Nama Lengkap")).toBeInTheDocument();
    });

    await user.type(screen.getByLabelText("Nama Lengkap"), "Alya Rahma");
    await user.type(screen.getByLabelText("Email"), "alya@contoh.id");
    await user.type(screen.getByLabelText("Kata Sandi"), "Rahasia123");
    await user.click(screen.getByRole("button", { name: "Buat Akun TandaJaga" }));

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Protection Studio" })).toBeInTheDocument();
    });
  });
});

