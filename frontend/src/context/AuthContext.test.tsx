import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider, useAuth } from "./AuthContext";
import { getCsrfToken, setCsrfToken } from "../lib/api";

function AuthHarness() {
  const { user, isLoading, login, register, logout } = useAuth();

  if (isLoading) {
    return <div>Memuat sesi...</div>;
  }

  return (
    <div>
      <div data-testid="user-email">{user ? user.email : "guest"}</div>
      <div data-testid="user-role">{user ? user.role : "none"}</div>
      <button
        type="button"
        onClick={() =>
          void login({
            email: "owner@tandajaga.demo",
            password: "DemoOwner#2026",
          })
        }
      >
        Do Login
      </button>
      <button
        type="button"
        onClick={() =>
          void register({
            full_name: "Alya Rahma",
            email: "alya@example.com",
            password: "Password#123",
          })
        }
      >
        Do Register
      </button>
      <button type="button" onClick={() => void logout()}>
        Do Logout
      </button>
    </div>
  );
}

describe("AuthContext", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    setCsrfToken(null);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  it("hydrates cleanly as guest when /auth/me returns 401", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: { code: "UNAUTHORIZED", message: "Sesi tidak ditemukan." },
        }),
        { status: 401, headers: { "Content-Type": "application/json" } },
      ),
    );

    render(
      <AuthProvider>
        <AuthHarness />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("user-email")).toHaveTextContent("guest");
    });
    expect(getCsrfToken()).toBeNull();
  });

  it("updates user and csrf token on login and sends X-CSRF-Token on logout", async () => {
    const user = userEvent.setup();

    fetchMock
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: { code: "UNAUTHORIZED", message: "Belum masuk." },
          }),
          { status: 401, headers: { "Content-Type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            user: {
              id: "u-1",
              email: "owner@tandajaga.demo",
              full_name: "Fachri Hidayat",
              role: "owner",
            },
            csrf_token: "token-abc-999",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ status: "logged_out" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );

    render(
      <AuthProvider>
        <AuthHarness />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("user-email")).toHaveTextContent("guest");
    });

    await user.click(screen.getByRole("button", { name: "Do Login" }));

    await waitFor(() => {
      expect(screen.getByTestId("user-email")).toHaveTextContent(
        "owner@tandajaga.demo",
      );
      expect(screen.getByTestId("user-role")).toHaveTextContent("owner");
    });
    expect(getCsrfToken()).toBe("token-abc-999");

    await user.click(screen.getByRole("button", { name: "Do Logout" }));

    await waitFor(() => {
      expect(screen.getByTestId("user-email")).toHaveTextContent("guest");
    });
    expect(getCsrfToken()).toBeNull();

    const logoutCall = fetchMock.mock.calls[2];
    expect(logoutCall[0]).toBe("/api/v1/auth/logout");
    const logoutHeaders = new Headers(logoutCall[1]?.headers);
    expect(logoutHeaders.get("X-CSRF-Token")).toBe("token-abc-999");
  });

  it("registers a new owner and stores session state", async () => {
    const user = userEvent.setup();

    fetchMock
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: { code: "UNAUTHORIZED", message: "Belum masuk." },
          }),
          { status: 401, headers: { "Content-Type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            user: {
              id: "u-2",
              email: "alya@example.com",
              full_name: "Alya Rahma",
              role: "owner",
            },
            csrf_token: "token-reg-555",
          }),
          { status: 201, headers: { "Content-Type": "application/json" } },
        ),
      );

    render(
      <AuthProvider>
        <AuthHarness />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("user-email")).toHaveTextContent("guest");
    });

    await user.click(screen.getByRole("button", { name: "Do Register" }));

    await waitFor(() => {
      expect(screen.getByTestId("user-email")).toHaveTextContent(
        "alya@example.com",
      );
    });
    expect(getCsrfToken()).toBe("token-reg-555");
  });
});
