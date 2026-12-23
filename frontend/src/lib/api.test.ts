import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, apiFetch, getCsrfToken, setCsrfToken } from "./api";

describe("apiFetch", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    setCsrfToken(null);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  it("always sends credentials include and parses JSON response", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ status: "ok" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    const data = await apiFetch<{ status: string }>("/health");

    expect(data).toEqual({ status: "ok" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/v1/health");
    expect(init?.credentials).toBe("include");
  });

  it("attaches X-CSRF-Token and Content-Type on mutating methods", async () => {
    setCsrfToken("csrf-secret-123");
    expect(getCsrfToken()).toBe("csrf-secret-123");

    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ status: "logged_out" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    await apiFetch("/auth/logout", {
      method: "POST",
      body: JSON.stringify({ confirm: true }),
    });

    const [, init] = fetchMock.mock.calls[0];
    const headers = new Headers(init?.headers);
    expect(headers.get("X-CSRF-Token")).toBe("csrf-secret-123");
    expect(headers.get("Content-Type")).toBe("application/json");
  });

  it("does not attach X-CSRF-Token on GET requests", async () => {
    setCsrfToken("csrf-secret-123");
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    await apiFetch("/auth/me", { method: "GET" });

    const [, init] = fetchMock.mock.calls[0];
    const headers = new Headers(init?.headers);
    expect(headers.get("X-CSRF-Token")).toBeNull();
  });

  it("throws typed ApiError parsed from backend error envelope", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: {
            code: "INVALID_CREDENTIALS",
            message: "Email atau kata sandi tidak sesuai.",
          },
        }),
        {
          status: 401,
          headers: { "Content-Type": "application/json" },
        },
      ),
    );

    await expect(
      apiFetch("/auth/login", {
        method: "POST",
        body: JSON.stringify({ email: "a@b.c", password: "wrong" }),
      }),
    ).rejects.toMatchObject({
      name: "ApiError",
      status: 401,
      code: "INVALID_CREDENTIALS",
      message: "Email atau kata sandi tidak sesuai.",
    } satisfies Partial<ApiError>);
  });
});
