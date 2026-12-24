import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppRoutes } from "../App";
import { AuthProvider } from "../context/AuthContext";
import { setCsrfToken } from "../lib/api";

class MockEventSource {
  static instances: MockEventSource[] = [];
  url: string;
  onopen: (() => void) | null = null;
  onerror: (() => void) | null = null;
  private listeners = new Map<string, Array<(ev: Event) => void>>();

  constructor(url: string) {
    this.url = url;
    MockEventSource.instances.push(this);
  }

  addEventListener(type: string, cb: (ev: Event) => void) {
    const arr = this.listeners.get(type) ?? [];
    arr.push(cb);
    this.listeners.set(type, arr);
  }

  removeEventListener(type: string, cb: (ev: Event) => void) {
    const arr = this.listeners.get(type) ?? [];
    this.listeners.set(
      type,
      arr.filter((fn) => fn !== cb),
    );
  }

  emit(type: string, data?: string) {
    const ev = new MessageEvent(type, { data });
    for (const fn of this.listeners.get(type) ?? []) {
      fn(ev);
    }
  }

  close() {
    // no-op
  }
}

function ownerMeResponse() {
  return new Response(
    JSON.stringify({
      user: {
        id: "u-owner",
        email: "owner@tandajaga.demo",
        full_name: "Fachri Hidayat",
        role: "owner",
      },
      csrf_token: "csrf-dash-token",
    }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );
}

function sampleListPayload() {
  return {
    items: [
      {
        id: "dist-hrd",
        tracking_id: "TJ-8K2M-9P1Q",
        mode: "controlled_link",
        recipient_name: "HRD PT Nusantara",
        purpose: "Lamaran Kerja",
        context_mode: "formal",
        output_format: "live_stream",
        status: "active",
        max_views: 3,
        views_used: 1,
        requires_pin: true,
        failed_pin_attempts: 0,
        max_pin_attempts: 3,
        expires_at: "2026-12-25T12:00:00Z",
        created_at: "2026-12-24T10:00:00Z",
      },
      {
        id: "dist-bea",
        tracking_id: "TJ-5N9P-4Q2K",
        mode: "protected_export",
        recipient_name: "Panitia Beasiswa",
        purpose: "Pendaftaran",
        context_mode: "formal",
        output_format: "pdf_merged",
        status: "exported",
        max_views: 0,
        views_used: 0,
        requires_pin: false,
        failed_pin_attempts: 0,
        max_pin_attempts: 0,
        created_at: "2026-12-24T09:00:00Z",
      },
    ],
    pagination: { page: 1, limit: 6, total: 2, total_pages: 1 },
    summary: {
      total_distributions: 2,
      active_links: 1,
      protected_exports: 1,
      alert_count: 0,
    },
    recent_events: [
      {
        id: "ev-1",
        event_type: "unlocked",
        distribution_id: "dist-hrd",
        tracking_id: "TJ-8K2M-9P1Q",
        recipient_name: "HRD PT Nusantara",
        device_label: "Dari perangkat HP",
        message: "HRD PT Nusantara membuka dokumen (Dari perangkat HP)",
        created_at: new Date().toISOString(),
      },
    ],
  };
}

function jsonResponse(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function renderDashboard() {
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={["/dashboard"]}>
        <AppRoutes />
      </MemoryRouter>
    </AuthProvider>,
  );
}

describe("DashboardPage", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    MockEventSource.instances = [];
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("EventSource", MockEventSource);
    setCsrfToken(null);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  it("renders stats, cards, QR detail modal, and live SSE toast", async () => {
    const user = userEvent.setup();

    fetchMock
      .mockResolvedValueOnce(ownerMeResponse())
      .mockResolvedValueOnce(jsonResponse(sampleListPayload()))
      .mockResolvedValueOnce(
        jsonResponse({
          id: "dist-hrd",
          tracking_id: "TJ-8K2M-9P1Q",
          mode: "controlled_link",
          recipient_name: "HRD PT Nusantara",
          purpose: "Lamaran Kerja",
          context_mode: "formal",
          output_format: "live_stream",
          status: "active",
          max_views: 3,
          views_used: 1,
          requires_pin: true,
          failed_pin_attempts: 0,
          max_pin_attempts: 3,
          expires_at: "2026-12-25T12:00:00Z",
          created_at: "2026-12-24T10:00:00Z",
          share_url: "http://localhost:5173/s/demo-token",
          qr_code_data_url: "data:image/png;base64,iVBORw0KGgo=",
          stripped_exif_categories: ["Kamera"],
          redactions: [],
          access_logs: [
            {
              id: "log-1",
              event_type: "unlocked",
              device_label: "Dari perangkat HP",
              ip_masked: "182.1.xxx.44",
              message: "HRD PT Nusantara membuka dokumen (Dari perangkat HP)",
              created_at: "2026-12-24T10:15:00Z",
            },
          ],
        }),
      )
      .mockResolvedValueOnce(jsonResponse(sampleListPayload()));

    renderDashboard();

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Kendali Dokumen" })).toBeInTheDocument();
      expect(screen.getAllByText("HRD PT Nusantara").length).toBeGreaterThan(0);
      expect(screen.getByText("Panitia Beasiswa")).toBeInTheDocument();
    });

    // Open QR & Log modal
    await user.click(screen.getByRole("button", { name: "QR & Log" }));
    await waitFor(() => {
      expect(screen.getByRole("dialog")).toHaveTextContent("Tautan Terkendali Siap");
      expect(screen.getByText("http://localhost:5173/s/demo-token")).toBeInTheDocument();
    });

    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    // Simulate incoming SSE connected + access_event
    const es = MockEventSource.instances[0];
    expect(es).toBeDefined();
    act(() => {
      es.emit("connected", '{"status":"connected"}');
      es.emit(
        "access_event",
        JSON.stringify({
          id: "ev-live-2",
          event_type: "pin_failed",
          distribution_id: "dist-hrd",
          tracking_id: "TJ-8K2M-9P1Q",
          recipient_name: "HRD PT Nusantara",
          device_label: "Dari perangkat HP",
          message: "Percobaan PIN salah pada tautan HRD PT Nusantara",
          created_at: new Date().toISOString(),
        }),
      );
    });

    await waitFor(() => {
      expect(screen.getByText("Live")).toBeInTheDocument();
      expect(screen.getByRole("status")).toHaveTextContent("Percobaan PIN Salah");
    });
  });

  it("triggers Kill Switch confirmation (not QR modal) when clicking Cabut", async () => {
    const user = userEvent.setup();

    fetchMock
      .mockResolvedValueOnce(ownerMeResponse())
      .mockResolvedValueOnce(jsonResponse(sampleListPayload()))
      .mockResolvedValueOnce(
        jsonResponse({
          distribution_id: "dist-hrd",
          tracking_id: "TJ-8K2M-9P1Q",
          status: "revoked",
          revoked_at: "2026-12-24T12:00:00Z",
          vault_purged: true,
          already_revoked: false,
        }),
      )
      .mockResolvedValueOnce(jsonResponse(sampleListPayload()));

    renderDashboard();

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Cabut" })).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: "Cabut" }));
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("Cabut akses tautan ini?");
    expect(dialog).not.toHaveTextContent("Tautan Terkendali Siap");

    await user.click(screen.getByRole("button", { name: "Ya, Cabut Akses" }));

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    const revokeCall = fetchMock.mock.calls.find(
      ([url, init]) =>
        url === "/api/v1/distributions/dist-hrd/revoke" && init?.method === "POST",
    );
    expect(revokeCall).toBeDefined();
    expect(new Headers(revokeCall?.[1]?.headers).get("X-CSRF-Token")).toBe(
      "csrf-dash-token",
    );
  });
});

