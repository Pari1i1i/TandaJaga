import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppRoutes } from "../App";
import { AuthProvider } from "../context/AuthContext";

function unauthMe() {
  return new Response(
    JSON.stringify({ error: { code: "UNAUTHORIZED", message: "Belum masuk." } }),
    { status: 401, headers: { "Content-Type": "application/json" } },
  );
}

function renderGuest(token: string) {
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={[`/s/${token}`]}>
        <AppRoutes />
      </MemoryRouter>
    </AuthProvider>,
  );
}

describe("GuestViewerPage", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  it("loads anti-bot gate, handles wrong PIN, unlocks document, and refreshes on close", async () => {
    const user = userEvent.setup();

    fetchMock.mockImplementation((input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/auth/me")) {
        return Promise.resolve(unauthMe());
      }
      return Promise.resolve(new Response("{}", { status: 404 }));
    });

    let metaCalls = 0;
    let unlockCalls = 0;
    fetchMock.mockImplementation((input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/auth/me")) return Promise.resolve(unauthMe());
      if (url.includes("/public/shares/tok-live/meta")) {
        metaCalls++;
        if (metaCalls === 1) {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                status: "active",
                can_unlock: true,
                recipient_name: "HRD PT Nusantara",
                purpose: "Lamaran Kerja",
                sender_name: "Fachri Hidayat",
                requires_pin: true,
                max_views: 1,
                views_used: 0,
                remaining_views: 1,
                failed_pin_attempts: 0,
                max_pin_attempts: 3,
                expires_at: "2026-12-25T12:00:00Z",
              }),
              { status: 200, headers: { "Content-Type": "application/json" } },
            ),
          );
        }
        return Promise.resolve(
          new Response(
            JSON.stringify({
              status: "exhausted",
              can_unlock: false,
              recipient_name: "HRD PT Nusantara",
              purpose: "Lamaran Kerja",
              sender_name: "Fachri Hidayat",
              requires_pin: true,
              max_views: 1,
              views_used: 1,
              remaining_views: 0,
              failed_pin_attempts: 0,
              max_pin_attempts: 3,
              expires_at: "2026-12-25T12:00:00Z",
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        );
      }
      if (url.includes("/public/shares/tok-live/unlock")) {
        unlockCalls++;
        if (unlockCalls === 1) {
          return Promise.resolve(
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
        }
        return Promise.resolve(
          new Response(
            JSON.stringify({
              view_ticket: "one-time-ticket-1",
              view_url: "/api/v1/public/shares/tok-live/view?ticket=one-time-ticket-1",
              expires_in_seconds: 60,
              views_used: 1,
              max_views: 1,
              remaining_views: 0,
              tracking_id: "TJ-8K2M-9P1Q",
              recipient_name: "HRD PT Nusantara",
              purpose: "Lamaran Kerja",
              viewed_at: "2026-12-24T12:00:00Z",
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        );
      }
      return Promise.resolve(new Response("{}", { status: 404 }));
    });

    renderGuest("tok-live");

    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: "Dokumen Terlindungi Siap Dibuka" }),
      ).toBeInTheDocument();
    });

    // Wrong PIN
    await user.type(screen.getByLabelText("PIN Akses"), "0000");
    await user.click(screen.getByRole("button", { name: "Buka Dokumen" }));
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("Sisa percobaan: 2 kali");
    });

    // Correct PIN
    await user.clear(screen.getByLabelText("PIN Akses"));
    await user.type(screen.getByLabelText("PIN Akses"), "4821");
    await user.click(screen.getByRole("button", { name: "Buka Dokumen" }));

    await waitFor(() => {
      const img = screen.getByRole("img", {
        name: /Dokumen terlindungi untuk HRD PT Nusantara/i,
      }) as HTMLImageElement;
      expect(img.src).toContain(
        "/api/v1/public/shares/tok-live/view?ticket=one-time-ticket-1",
      );
    });

    // Close view -> reloads meta -> shows exhausted state
    await user.click(screen.getByRole("button", { name: "Tutup Tampilan" }));
    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: "Batas Pembukaan Tercapai" }),
      ).toBeInTheDocument();
    });
  });

  it("renders auto-locked state when meta status is locked", async () => {
    fetchMock.mockImplementation((input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/auth/me")) return Promise.resolve(unauthMe());
      return Promise.resolve(
        new Response(
          JSON.stringify({
            status: "locked",
            can_unlock: false,
            recipient_name: "Sewa Kamera Budi",
            purpose: "Jaminan Sewa",
            sender_name: "Fachri Hidayat",
            requires_pin: true,
            max_views: 1,
            views_used: 0,
            remaining_views: 1,
            failed_pin_attempts: 3,
            max_pin_attempts: 3,
            expires_at: "2026-12-25T12:00:00Z",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );
    });

    renderGuest("tok-locked");

    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: "Tautan Dikunci Otomatis" }),
      ).toBeInTheDocument();
    });
  });
});

