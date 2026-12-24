import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppRoutes } from "../App";
import { AuthProvider } from "../context/AuthContext";
import { setCsrfToken } from "../lib/api";

function ownerMeResponse() {
  return new Response(
    JSON.stringify({
      user: {
        id: "u-owner",
        email: "owner@tandajaga.demo",
        full_name: "Fachri Hidayat",
        role: "owner",
      },
      csrf_token: "csrf-tracer-1",
    }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );
}

function renderTracer() {
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={["/tracer"]}>
        <AppRoutes />
      </MemoryRouter>
    </AuthProvider>,
  );
}

describe("LeakTracerPage", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    setCsrfToken(null);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  it("traces by Tracking ID, displays matched record, and confirms Kill Switch", async () => {
    const user = userEvent.setup();

    fetchMock
      .mockResolvedValueOnce(ownerMeResponse())
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            matched: true,
            match_method: "tracking_id",
            query_tracking_id: "TJ-8K2M-9P1Q",
            result: {
              id: "dist-hrd",
              tracking_id: "TJ-8K2M-9P1Q",
              mode: "controlled_link",
              recipient_name: "HRD PT Nusantara",
              purpose: "Lamaran Kerja Staf IT",
              context_mode: "formal",
              output_format: "live_stream",
              status: "active",
              max_views: 3,
              views_used: 1,
              requires_pin: true,
              failed_pin_attempts: 0,
              max_pin_attempts: 3,
              created_at: "2026-12-24T08:15:00Z",
              stripped_exif_categories: [],
              redactions: [],
              access_logs: [
                {
                  id: "log-1",
                  event_type: "unlocked",
                  device_label: "Dari perangkat HP",
                  ip_masked: "182.1.xxx.44",
                  message: "HRD PT Nusantara membuka dokumen (Dari perangkat HP)",
                  created_at: "2026-12-24T09:12:00Z",
                },
              ],
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            distribution_id: "dist-hrd",
            tracking_id: "TJ-8K2M-9P1Q",
            status: "revoked",
            revoked_at: "2026-12-24T12:00:00Z",
            vault_purged: true,
            already_revoked: false,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );

    renderTracer();

    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: "Lacak Sumber Kebocoran" }),
      ).toBeInTheDocument();
    });

    await user.type(screen.getByLabelText("Kode Tracking ID"), "TJ-8K2M-9P1Q");
    await user.click(screen.getByRole("button", { name: "Lacak Sekarang" }));

    await waitFor(() => {
      expect(
        screen.getByText("Sumber Kebocoran Teridentifikasi"),
      ).toBeInTheDocument();
      expect(screen.getByText("HRD PT Nusantara")).toBeInTheDocument();
    });

    await user.click(
      screen.getByRole("button", { name: "Cabut Akses Sekarang" }),
    );
    expect(screen.getByRole("dialog")).toHaveTextContent(
      "Cabut akses tautan ini?",
    );
    await user.click(screen.getByRole("button", { name: "Ya, Cabut Akses" }));

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(screen.getByText("Dicabut")).toBeInTheDocument();
    });
  });

  it("shows Not Found state when uploaded file does not match any distribution", async () => {
    const user = userEvent.setup();

    fetchMock
      .mockResolvedValueOnce(ownerMeResponse())
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            matched: false,
            match_method: "none",
            computed_sha256: "deadbeef1234",
            result: null,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );

    renderTracer();

    await waitFor(() => {
      expect(
        screen.getByRole("tab", { name: "Unggah File Bocor" }),
      ).toBeInTheDocument();
    });

    await user.click(screen.getByRole("tab", { name: "Unggah File Bocor" }));
    const fileInput = screen.getByLabelText("Pilih file bocor") as HTMLInputElement;
    fireEvent.change(fileInput, {
      target: { files: [new File(["unknown"], "bocor.jpg", { type: "image/jpeg" })] },
    });

    await waitFor(() => {
      expect(screen.getByText("Tidak Ditemukan Kecocokan")).toBeInTheDocument();
    });
  });
});

