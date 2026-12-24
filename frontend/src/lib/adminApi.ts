import type {
  AdminAuditLogsResponse,
  AdminStatsResponse,
  AdminUsersResponse,
  UpdateUserStatusResponse,
} from "../types/admin";
import { apiFetch } from "./api";

export function getAdminStats(): Promise<AdminStatsResponse> {
  return apiFetch<AdminStatsResponse>("/admin/stats", { method: "GET" });
}

export interface ListAdminUsersParams {
  search?: string;
  status?: string;
  page?: number;
  limit?: number;
}

export function listAdminUsers(
  params: ListAdminUsersParams = {},
): Promise<AdminUsersResponse> {
  const qs = new URLSearchParams();
  if (params.search && params.search.trim() !== "") {
    qs.set("search", params.search.trim());
  }
  if (params.status && params.status !== "all") {
    qs.set("status", params.status);
  }
  if (params.page && params.page > 0) qs.set("page", String(params.page));
  if (params.limit && params.limit > 0) qs.set("limit", String(params.limit));

  const query = qs.toString();
  return apiFetch<AdminUsersResponse>(
    query ? `/admin/users?${query}` : "/admin/users",
    { method: "GET" },
  );
}

export function updateAdminUserStatus(
  id: string,
  isSuspended: boolean,
): Promise<UpdateUserStatusResponse> {
  return apiFetch<UpdateUserStatusResponse>(
    `/admin/users/${encodeURIComponent(id)}/status`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_suspended: isSuspended }),
    },
  );
}

export interface ListAdminAuditLogsParams {
  severity?: string;
  search?: string;
  page?: number;
  limit?: number;
}

export function listAdminAuditLogs(
  params: ListAdminAuditLogsParams = {},
): Promise<AdminAuditLogsResponse> {
  const qs = new URLSearchParams();
  if (params.severity && params.severity !== "all") {
    qs.set("severity", params.severity);
  }
  if (params.search && params.search.trim() !== "") {
    qs.set("search", params.search.trim());
  }
  if (params.page && params.page > 0) qs.set("page", String(params.page));
  if (params.limit && params.limit > 0) qs.set("limit", String(params.limit));

  const query = qs.toString();
  return apiFetch<AdminAuditLogsResponse>(
    query ? `/admin/audit-logs?${query}` : "/admin/audit-logs",
    { method: "GET" },
  );
}

