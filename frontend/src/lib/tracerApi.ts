import type { TracerSearchResponse } from "../types/tracer";
import { apiFetch } from "./api";

export function searchLeakByTrackingId(
  trackingId: string,
): Promise<TracerSearchResponse> {
  return apiFetch<TracerSearchResponse>("/leak-tracer/search", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tracking_id: trackingId.trim() }),
  });
}

export function searchLeakByFile(file: File): Promise<TracerSearchResponse> {
  const formData = new FormData();
  formData.append("file", file);
  return apiFetch<TracerSearchResponse>("/leak-tracer/search", {
    method: "POST",
    body: formData,
  });
}

