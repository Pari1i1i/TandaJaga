export type DistributionMode = "controlled_link" | "protected_export";

export type DistributionStatus =
  | "active"
  | "exhausted"
  | "expired"
  | "locked"
  | "revoked"
  | "exported";

export interface DistributionItem {
  id: string;
  tracking_id: string;
  mode: DistributionMode;
  recipient_name: string;
  purpose: string;
  context_mode: string;
  output_format: string;
  status: DistributionStatus;
  max_views: number;
  views_used: number;
  requires_pin: boolean;
  failed_pin_attempts: number;
  max_pin_attempts: number;
  expires_at?: string | null;
  revoked_at?: string | null;
  created_at: string;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  total_pages: number;
}

export interface DashboardSummary {
  total_distributions: number;
  active_links: number;
  protected_exports: number;
  alert_count: number;
}

export interface ActivityEvent {
  id: string;
  event_type:
    | "created"
    | "unlocked"
    | "pin_failed"
    | "auto_locked"
    | "revoked"
    | "blocked"
    | string;
  distribution_id: string;
  tracking_id: string;
  recipient_name: string;
  device_label: string;
  message: string;
  created_at: string;
}

export interface ListDistributionsResponse {
  items: DistributionItem[];
  pagination: PaginationMeta;
  summary?: DashboardSummary;
  recent_events?: ActivityEvent[];
}

export interface RedactionItem {
  field_label: string;
  norm_x: number;
  norm_y: number;
  norm_w: number;
  norm_h: number;
}

export interface AccessLogItem {
  id: string;
  event_type: string;
  device_label: string;
  ip_masked: string;
  message: string;
  created_at: string;
}

export interface DistributionDetailResponse {
  id: string;
  tracking_id: string;
  mode: DistributionMode;
  recipient_name: string;
  purpose: string;
  context_mode: string;
  output_format: string;
  status: DistributionStatus;
  sha256_hash?: string;
  document_title?: string;
  original_mime?: string;
  width_px?: number;
  height_px?: number;
  max_views: number;
  views_used: number;
  requires_pin: boolean;
  failed_pin_attempts: number;
  max_pin_attempts: number;
  expires_at?: string | null;
  revoked_at?: string | null;
  created_at: string;
  share_url?: string;
  qr_code_data_url?: string;
  stripped_exif_categories: string[];
  redactions: RedactionItem[];
  access_logs: AccessLogItem[];
}

export interface RevokeResponse {
  distribution_id: string;
  tracking_id: string;
  status: "revoked";
  revoked_at: string;
  vault_purged: boolean;
  already_revoked: boolean;
}

