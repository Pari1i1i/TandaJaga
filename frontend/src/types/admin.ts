export interface AdminStatsSummary {
  total_users: number;
  active_users: number;
  suspended_users: number;
  total_distributions: number;
  zero_retention_count: number;
  vault_count: number;
  active_links: number;
  locked_links: number;
  revoked_links: number;
  failed_pin_events: number;
  blocked_admin_attempts: number;
}

export interface DailyStatPoint {
  date: string;
  controlled_links: number;
  protected_exports: number;
  total: number;
  security_alerts: number;
}

export interface ModeRatio {
  zero_retention_pct: number;
  vault_pct: number;
}

export interface AdminStatsResponse {
  summary: AdminStatsSummary;
  mode_ratio: ModeRatio;
  daily_series: DailyStatPoint[];
}

export interface AdminUserItem {
  id: string;
  email: string;
  full_name: string;
  role: "owner" | "security_admin";
  is_suspended: boolean;
  status: "active" | "suspended";
  distribution_count: number;
  created_at: string;
}

export interface AdminPaginationMeta {
  page: number;
  limit: number;
  total: number;
  total_pages: number;
}

export interface AdminUsersResponse {
  items: AdminUserItem[];
  pagination: AdminPaginationMeta;
}

export interface UpdateUserStatusResponse {
  user: AdminUserItem;
  sessions_revoked: number;
}

export type AuditSeverity = "blocked" | "critical" | "warning" | "info";

export interface AuditLogItem {
  id: string;
  actor_role: string;
  action: string;
  target_type: string;
  target_id: string;
  severity: AuditSeverity;
  summary_text: string;
  ip_masked: string;
  created_at: string;
}

export interface SeverityCounts {
  all: number;
  blocked: number;
  critical: number;
  warning: number;
  info: number;
}

export interface AdminAuditLogsResponse {
  items: AuditLogItem[];
  pagination: AdminPaginationMeta;
  severity_counts: SeverityCounts;
}

