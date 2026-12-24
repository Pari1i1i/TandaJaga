import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, setCsrfToken } from "./api";
import {
  createControlledLink,
  exportProtectedDocument,
  inspectDocument,
} from "./studioApi";

describe("studioApi", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    setCsrfToken("csrf-studio-123");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
    setCsrfToken(null);
  });

  it("uploads FormData with X-CSRF-Token on inspectDocument without forcing JSON Content-Type", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          mime_type: "image/jpeg",
          size_bytes: 1024,
          width: 800,
          height: 500,
          has_exif: true,
          orientation: 1,
          findings: [{ category: "Kamera", label: "Perangkat Kamera", value: "DemoPhone" }],
          stripped_categories: ["Kamera"],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const file = new File(["fake-jpg"], "ektp.jpg", { type: "image/jpeg" });
    const res = await inspectDocument(file);

    expect(res.has_exif).toBe(true);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/v1/studio/inspect");
    expect(init?.credentials).toBe("include");
    const headers = new Headers(init?.headers);
    expect(headers.get("X-CSRF-Token")).toBe("csrf-studio-123");
    expect(headers.get("Content-Type")).toBeNull();
  });

  it("returns binary blob and forensic headers on exportProtectedDocument", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(new Blob(["%PDF-1.4 mock"], { type: "application/pdf" }), {
        status: 200,
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": 'attachment; filename="tandajaga-tj-1234-abcd.pdf"',
          "X-Tracking-Id": "TJ-1234-ABCD",
          "X-File-Sha256": "abc123def456",
        },
      }),
    );

    const fd = new FormData();
    fd.append("recipient_name", "Panitia Beasiswa");
    const res = await exportProtectedDocument(fd);

    expect(res.trackingId).toBe("TJ-1234-ABCD");
    expect(res.sha256Hash).toBe("abc123def456");
    expect(res.filename).toBe("tandajaga-tj-1234-abcd.pdf");
    expect(res.contentType).toBe("application/pdf");
  });

  it("throws typed ApiError when exportProtectedDocument returns 400", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: {
            code: "VALIDATION_ERROR",
            message: "Nama penerima wajib diisi.",
          },
        }),
        { status: 400, headers: { "Content-Type": "application/json" } },
      ),
    );

    await expect(exportProtectedDocument(new FormData())).rejects.toMatchObject({
      name: "ApiError",
      status: 400,
      code: "VALIDATION_ERROR",
      message: "Nama penerima wajib diisi.",
    } satisfies Partial<ApiError>);
  });

  it("posts multipart form to createControlledLink", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          distribution_id: "dist-1",
          tracking_id: "TJ-8K2M-9P1Q",
          share_url: "http://localhost:5173/s/tok",
          qr_code_data_url: "data:image/png;base64,AAA",
          expires_at: "2026-12-25T12:00:00Z",
          max_views: 3,
          requires_pin: true,
          stripped_exif_categories: ["Kamera"],
        }),
        { status: 201, headers: { "Content-Type": "application/json" } },
      ),
    );

    const res = await createControlledLink(new FormData());
    expect(res.tracking_id).toBe("TJ-8K2M-9P1Q");
    expect(res.requires_pin).toBe(true);
  });
});

