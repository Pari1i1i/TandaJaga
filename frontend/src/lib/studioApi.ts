import type {
  ControlledLinkResponse,
  ExportDownloadResult,
  InspectResult,
} from "../types/studio";
import { ApiError, apiFetch, getCsrfToken } from "./api";

export function inspectDocument(file: File): Promise<InspectResult> {
  const formData = new FormData();
  formData.append("file", file);
  return apiFetch<InspectResult>("/studio/inspect", {
    method: "POST",
    body: formData,
  });
}

export function createControlledLink(
  formData: FormData,
): Promise<ControlledLinkResponse> {
  return apiFetch<ControlledLinkResponse>("/studio/controlled-link", {
    method: "POST",
    body: formData,
  });
}

interface ErrorEnvelope {
  error?: {
    code?: string;
    message?: string;
  };
}

function parseFilename(disposition: string | null, fallback: string): string {
  if (!disposition) return fallback;
  const match = /filename="?([^";]+)"?/i.exec(disposition);
  return match?.[1]?.trim() || fallback;
}

export async function exportProtectedDocument(
  formData: FormData,
): Promise<ExportDownloadResult> {
  const headers = new Headers();
  const csrf = getCsrfToken();
  if (csrf) {
    headers.set("X-CSRF-Token", csrf);
  }

  const response = await fetch("/api/v1/studio/export", {
    method: "POST",
    credentials: "include",
    headers,
    body: formData,
  });

  if (!response.ok) {
    let code = `HTTP_${response.status}`;
    let message = "Gagal mengekspor dokumen terproteksi.";
    try {
      const payload = (await response.json()) as ErrorEnvelope;
      if (payload?.error?.code) code = payload.error.code;
      if (payload?.error?.message) message = payload.error.message;
    } catch {
      // Non-JSON error response; keep fallback
    }
    throw new ApiError(response.status, code, message);
  }

  const contentType = response.headers.get("Content-Type") || "application/octet-stream";
  const trackingId = response.headers.get("X-Tracking-Id") || "";
  const sha256Hash = response.headers.get("X-File-Sha256") || "";
  const defaultExt = contentType.includes("pdf") ? "pdf" : "jpg";
  const filename = parseFilename(
    response.headers.get("Content-Disposition"),
    `tandajaga-${(trackingId || "export").toLowerCase()}.${defaultExt}`,
  );
  const blob = await response.blob();

  return {
    blob,
    filename,
    trackingId,
    sha256Hash,
    contentType,
  };
}

