import type {
  DistributionDetailResponse,
  ListDistributionsResponse,
  RevokeResponse,
} from "../types/distributions";
import { apiFetch } from "./api";

export interface ListDistributionsParams {
  mode?: string;
  status?: string;
  q?: string;
  page?: number;
  limit?: number;
  includeSummary?: boolean;
}

export function listDistributions(
  params: ListDistributionsParams = {},
): Promise<ListDistributionsResponse> {
  const qs = new URLSearchParams();
  if (params.mode && params.mode !== "all") qs.set("mode", params.mode);
  if (params.status && params.status !== "all") qs.set("status", params.status);
  if (params.q && params.q.trim() !== "") qs.set("q", params.q.trim());
  if (params.page && params.page > 0) qs.set("page", String(params.page));
  if (params.limit && params.limit > 0) qs.set("limit", String(params.limit));
  if (params.includeSummary) qs.set("include_summary", "true");

  const query = qs.toString();
  return apiFetch<ListDistributionsResponse>(
    query ? `/distributions?${query}` : "/distributions",
    { method: "GET" },
  );
}

export function getDistributionDetail(
  id: string,
): Promise<DistributionDetailResponse> {
  return apiFetch<DistributionDetailResponse>(
    `/distributions/${encodeURIComponent(id)}`,
    { method: "GET" },
  );
}

export function revokeDistribution(id: string): Promise<RevokeResponse> {
  return apiFetch<RevokeResponse>(
    `/distributions/${encodeURIComponent(id)}/revoke`,
    { method: "POST" },
  );
}

