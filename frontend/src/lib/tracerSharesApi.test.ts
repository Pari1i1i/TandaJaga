import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setCsrfToken } from "./api";
import { getShareMeta, ShareUnlockError, unlockShare } from "./sharesApi";
import { searchLeakByFile, searchLeakByTrackingId } from "./tracerApi";

describe("tracerApi and sharesApi", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    setCsrfToken("csrf-tracer-99");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
    setCsrfToken(null);
  });

  it("sends JSON tracking_id search with CSRF header", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({ matched: true, match_method: "tracking_id" }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const res = await searchLeakByTrackingId("TJ-8K2M-9P1Q");
    expect(res.matched).toBe(true);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/v1/leak-tracer/search");
    expect(init?.method).toBe("POST");
    expect(new Headers(init?.headers).get("X-CSRF-Token")).toBe("csrf-tracer-99");
  });

  it("sends multipart FormData when searching by leaked file", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ matched: false, match_method: "none" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    const file = new File(["bytes"], "bocor.jpg", { type: "image/jpeg" });
    await searchLeakByFile(file);
    const [, init] = fetchMock.mock.calls[0];
    expect(init?.body).toBeInstanceOf(FormData);
  });

  it("fetches public share meta and parses remaining_attempts on 401 unlock", async () => {
    fetchMock
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            status: "active",
            can_unlock: true,
            recipient_name: "HRD PT Nusantara",
            purpose: "Lamaran Kerja",
            sender_name: "Fachri Hidayat",
            requires_pin: true,
            max_views: 3,
            views_used: 1,
            remaining_views: 2,
            failed_pin_attempts: 0,
            max_pin_attempts: 3,
            expires_at: "2026-12-25T12:00:00Z",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: {
              code: "PIN_INVALID",
              message: "PIN tidak sesuai. Sisa percobaan: 2 kali.",
              status: "active",
              remaining_attempts: 2,
            },
          }),
          { status: 401, headers: { "Content-Type": "application/json" } },
        ),
      );

    const meta = await getShareMeta("tok-abc");
    expect(meta.remaining_views).toBe(2);

    await expect(
      unlockShare("tok-abc", { pin: "0000", human_confirmed: true }),
    ).rejects.toMatchObject({
      name: "ShareUnlockError",
      code: "PIN_INVALID",
      remainingAttempts: 2,
    } satisfies Partial<ShareUnlockError>);
  });
});

