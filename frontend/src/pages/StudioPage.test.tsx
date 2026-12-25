import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppRoutes } from "../App";
import { AuthProvider } from "../context/AuthContext";
import { setCsrfToken } from "../lib/api";

function authenticatedOwnerMe() {
  return new Response(
    JSON.stringify({
      user: {
        id: "u-owner",
        email: "owner@tandajaga.demo",
        full_name: "Fachri Hidayat",
        role: "owner",
      },
      csrf_token: "csrf-owner-studio",
    }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );
}

function inspectSuccessResponse() {
  return new Response(
    JSON.stringify({
      mime_type: "image/jpeg",
      size_bytes: 204800,
      width: 1000,
      height: 630,
      has_exif: true,
      orientation: 1,
      findings: [
        { category: "Kamera", label: "Perangkat Kamera", value: "TandaJaga DemoCam" },
        { category: "Waktu", label: "Waktu Pemotretan", value: "2026-12-24 09:30:00" },
      ],
      stripped_categories: ["Kamera", "Waktu"],
    }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );
}

function renderStudio() {
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={["/studio"]}>
        <AppRoutes />
      </MemoryRouter>
    </AuthProvider>,
  );
}

describe("StudioPage", () => {
  const fetchMock = vi.fn<typeof fetch>();
  const createObjectUrlMock = vi.fn(() => "blob:preview-mock");
  const revokeObjectUrlMock = vi.fn();

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    setCsrfToken(null);
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true,
      writable: true,
      value: createObjectUrlMock,
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      configurable: true,
      writable: true,
      value: revokeObjectUrlMock,
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    fetchMock.mockReset();
    createObjectUrlMock.mockClear();
    revokeObjectUrlMock.mockClear();
  });

  it("renders empty dropzone and creates a Controlled Link after uploading a file", async () => {
    const user = userEvent.setup();

    fetchMock
      .mockResolvedValueOnce(authenticatedOwnerMe())
      .mockResolvedValueOnce(inspectSuccessResponse())
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            distribution_id: "dist-101",
            tracking_id: "TJ-8K2M-9P1Q",
            share_url: "http://localhost:5173/s/demo-token-abc",
            qr_code_data_url: "data:image/png;base64,iVBORw0KGgo=",
            expires_at: "2026-12-25T12:00:00Z",
            max_views: 1,
            requires_pin: true,
            stripped_exif_categories: ["Kamera", "Waktu"],
          }),
          { status: 201, headers: { "Content-Type": "application/json" } },
        ),
      );

    renderStudio();

    await waitFor(() => {
      expect(screen.getByText("Unggah Foto e-KTP atau Dokumen")).toBeInTheDocument();
    });
    expect(screen.queryByRole("button", { name: /Pakai Dummy e-KTP/i })).not.toBeInTheDocument();

    const fileInput = screen.getByLabelText("Pilih berkas gambar") as HTMLInputElement;
    const mockFile = new File(["jpg-bytes"], "ektp.jpg", { type: "image/jpeg" });
    fireEvent.change(fileInput, { target: { files: [mockFile] } });

    await waitFor(() => {
      expect(screen.getByText(/TandaJaga DemoCam/)).toBeInTheDocument();
    });

    expect(screen.queryByRole("button", { name: "e-KTP Datar" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Tanda Tangan/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Alamat/ })).not.toBeInTheDocument();

    const canvas = screen.getByTestId("redaction-canvas");
    vi.spyOn(canvas, "getBoundingClientRect").mockReturnValue({
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      right: 500,
      bottom: 300,
      width: 500,
      height: 300,
      toJSON: () => ({}),
    });
    fireEvent(
      canvas,
      new MouseEvent("pointerdown", { bubbles: true, clientX: 50, clientY: 60 }),
    );
    fireEvent(
      canvas,
      new MouseEvent("pointermove", { bubbles: true, clientX: 200, clientY: 150 }),
    );
    fireEvent(
      canvas,
      new MouseEvent("pointerup", { bubbles: true, clientX: 200, clientY: 150 }),
    );
    const box = screen.getByTestId("redaction-box-0");
    expect(box).toBeInTheDocument();
    expect(box.style.left).toBe("10%");

    // Drag existing redaction box to a new position
    fireEvent(
      box,
      new MouseEvent("pointerdown", { bubbles: true, clientX: 100, clientY: 100 }),
    );
    fireEvent(
      canvas,
      new MouseEvent("pointermove", { bubbles: true, clientX: 150, clientY: 130 }),
    );
    fireEvent(
      canvas,
      new MouseEvent("pointerup", { bubbles: true, clientX: 150, clientY: 130 }),
    );
    expect(screen.getByTestId("redaction-box-0").style.left).toBe("20%");

    // Pressing Backspace on a selected redaction box removes it immediately without confirmation
    fireEvent.keyDown(window, { key: "Backspace" });
    expect(screen.queryByTestId("redaction-box-0")).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    // Draw again and verify X button removes it immediately without confirmation
    fireEvent(
      canvas,
      new MouseEvent("pointerdown", { bubbles: true, clientX: 50, clientY: 60 }),
    );
    fireEvent(
      canvas,
      new MouseEvent("pointermove", { bubbles: true, clientX: 200, clientY: 150 }),
    );
    fireEvent(
      canvas,
      new MouseEvent("pointerup", { bubbles: true, clientX: 200, clientY: 150 }),
    );
    expect(screen.getByTestId("redaction-box-0")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Hapus Area Sensor #1/i }));
    expect(screen.queryByTestId("redaction-box-0")).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    // Validation warning renders inside the form card
    await user.click(screen.getByRole("button", { name: "Buat Tautan" }));
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Nama penerima minimal 2 karakter.");
    expect(alert.closest("form")).not.toBeNull();

    await user.type(screen.getByLabelText("Nama Penerima"), "HRD PT Nusantara");
    await user.type(screen.getByLabelText("Keperluan Pengiriman"), "Lamaran Kerja");
    await user.type(screen.getByLabelText("PIN Akses (Opsional)"), "4821");
    await user.click(screen.getByRole("button", { name: "Buat Tautan" }));

    await waitFor(() => {
      expect(screen.getByRole("dialog")).toBeInTheDocument();
      expect(screen.getByText(/TJ-8K2M-9P1Q/)).toBeInTheDocument();
    });

    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(screen.getByText("Unggah Foto e-KTP atau Dokumen")).toBeInTheDocument();
    });
  });

  it("exports a Zero-Retention JPEG in Protected Export mode and confirms logout", async () => {
    const user = userEvent.setup();

    fetchMock
      .mockResolvedValueOnce(authenticatedOwnerMe())
      .mockResolvedValueOnce(inspectSuccessResponse())
      .mockResolvedValueOnce(
        new Response(new Blob(["clean-jpg-bytes"], { type: "image/jpeg" }), {
          status: 200,
          headers: {
            "Content-Type": "image/jpeg",
            "Content-Disposition": 'attachment; filename="tandajaga-tj-5n9p-4q2k.jpg"',
            "X-Tracking-Id": "TJ-5N9P-4Q2K",
            "X-File-Sha256": "9f4c81b04c2b7e1d5f88a90211c3d4e5",
          },
        }),
      );

    renderStudio();

    await waitFor(() => {
      expect(screen.getByLabelText("Pilih berkas gambar")).toBeInTheDocument();
    });

    const fileInput = screen.getByLabelText("Pilih berkas gambar") as HTMLInputElement;
    fireEvent.change(fileInput, {
      target: { files: [new File(["jpg-bytes"], "ektp.jpg", { type: "image/jpeg" })] },
    });

    await waitFor(() => {
      expect(screen.getByRole("tab", { name: "Protected Export" })).toBeInTheDocument();
    });

    expect(screen.queryByText(/Bersih dari metadata EXIF/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/EXIF terdeteksi/i)).not.toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: "Protected Export" }));
    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
    expect(screen.queryByText("Tanpa Simpan di Server")).not.toBeInTheDocument();

    await user.type(screen.getByLabelText("Nama Penerima / Formulir"), "Panitia Beasiswa");
    await user.type(screen.getByLabelText("Keperluan Pengiriman"), "Pendaftaran");
    await user.click(screen.getByRole("button", { name: "Unduh JPG" }));

    await waitFor(() => {
      expect(screen.getByText("TJ-5N9P-4Q2K")).toBeInTheDocument();
      expect(screen.getByText(/9f4c81b04c2b7e1d5f88a90211c3d4e5/)).toBeInTheDocument();
      expect(screen.getByText("Unggah Foto e-KTP atau Dokumen")).toBeInTheDocument();
    });

    // Clicking Keluar opens confirmation dialog before logging out
    await user.click(screen.getByRole("button", { name: "Keluar" }));
    expect(screen.getByRole("dialog")).toHaveTextContent("Keluar dari akun?");
    await user.click(screen.getByRole("button", { name: "Batal" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("keeps redaction boxes independent per photo and tags file_index on multi-file export", async () => {
    const user = userEvent.setup();

    fetchMock
      .mockResolvedValueOnce(authenticatedOwnerMe())
      .mockResolvedValueOnce(inspectSuccessResponse())
      .mockResolvedValueOnce(inspectSuccessResponse())
      .mockResolvedValueOnce(
        new Response(new Blob(["%PDF-1.4"], { type: "application/pdf" }), {
          status: 200,
          headers: {
            "Content-Type": "application/pdf",
            "Content-Disposition": 'attachment; filename="tandajaga-tj-2222-3333.pdf"',
            "X-Tracking-Id": "TJ-2222-3333",
            "X-File-Sha256": "abcdef1234567890",
          },
        }),
      );

    renderStudio();

    await waitFor(() => {
      expect(screen.getByLabelText("Pilih berkas gambar")).toBeInTheDocument();
    });

    const fileInput = screen.getByLabelText("Pilih berkas gambar") as HTMLInputElement;
    fireEvent.change(fileInput, {
      target: {
        files: [new File(["jpg-1"], "ktp-depan.jpg", { type: "image/jpeg" })],
      },
    });

    await waitFor(() => {
      expect(screen.getByRole("tab", { name: "Protected Export" })).toBeInTheDocument();
    });

    await user.click(screen.getByRole("tab", { name: "Protected Export" }));

    const addMoreInput = screen.getByLabelText(
      "Tambah berkas gambar untuk PDF gabungan",
    ) as HTMLInputElement;
    fireEvent.change(addMoreInput, {
      target: {
        files: [new File(["jpg-2"], "ktp-belakang.jpg", { type: "image/jpeg" })],
      },
    });

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /2\. ktp-belakang\.jpg/i })).toBeInTheDocument();
    });

    const mockRect = {
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      right: 500,
      bottom: 300,
      width: 500,
      height: 300,
      toJSON: () => ({}),
    };

    // Draw box on photo #1
    const canvas1 = screen.getByTestId("redaction-canvas");
    vi.spyOn(canvas1, "getBoundingClientRect").mockReturnValue(mockRect);
    fireEvent(
      canvas1,
      new MouseEvent("pointerdown", { bubbles: true, clientX: 50, clientY: 60 }),
    );
    fireEvent(
      canvas1,
      new MouseEvent("pointermove", { bubbles: true, clientX: 150, clientY: 120 }),
    );
    fireEvent(
      canvas1,
      new MouseEvent("pointerup", { bubbles: true, clientX: 150, clientY: 120 }),
    );
    expect(screen.getByTestId("redaction-box-0")).toBeInTheDocument();
    expect(screen.getByTestId("redaction-box-0").style.left).toBe("10%");

    // Switch to photo #2: should have 0 boxes
    await user.click(screen.getByRole("button", { name: /2\. ktp-belakang\.jpg/i }));
    expect(screen.queryByTestId("redaction-box-0")).not.toBeInTheDocument();

    // Draw a different box on photo #2
    const canvas2 = screen.getByTestId("redaction-canvas");
    vi.spyOn(canvas2, "getBoundingClientRect").mockReturnValue(mockRect);
    fireEvent(
      canvas2,
      new MouseEvent("pointerdown", { bubbles: true, clientX: 250, clientY: 150 }),
    );
    fireEvent(
      canvas2,
      new MouseEvent("pointermove", { bubbles: true, clientX: 400, clientY: 240 }),
    );
    fireEvent(
      canvas2,
      new MouseEvent("pointerup", { bubbles: true, clientX: 400, clientY: 240 }),
    );
    expect(screen.getByTestId("redaction-box-0")).toBeInTheDocument();
    expect(screen.getByTestId("redaction-box-0").style.left).toBe("50%");

    // Switch back to photo #1: its original box at 10% should still be intact
    await user.click(screen.getByRole("button", { name: /1\. ktp-depan\.jpg/i }));
    expect(screen.getByTestId("redaction-box-0").style.left).toBe("10%");

    // Submit Protected Export and verify redactions JSON contains file_index 0 and 1
    await user.type(screen.getByLabelText("Nama Penerima / Formulir"), "Bank Demo");
    await user.type(screen.getByLabelText("Keperluan Pengiriman"), "Verifikasi");
    await user.click(screen.getByRole("button", { name: "Unduh PDF" }));

    await waitFor(() => {
      expect(screen.getByText("TJ-2222-3333")).toBeInTheDocument();
      expect(screen.getByText("Unggah Foto e-KTP atau Dokumen")).toBeInTheDocument();
    });

    const exportCall = fetchMock.mock.calls.find(
      ([url]) => typeof url === "string" && url.includes("/studio/export"),
    );
    expect(exportCall).toBeDefined();
    const sentBody = exportCall?.[1]?.body as FormData;
    const rawRedactions = sentBody.get("redactions");
    expect(typeof rawRedactions).toBe("string");
    const parsed = JSON.parse(rawRedactions as string) as Array<{
      file_index: number;
      x: number;
    }>;
    expect(parsed).toHaveLength(2);
    expect(parsed[0].file_index).toBe(0);
    expect(parsed[0].x).toBeCloseTo(0.1, 2);
    expect(parsed[1].file_index).toBe(1);
    expect(parsed[1].x).toBeCloseTo(0.5, 2);
  });
});
