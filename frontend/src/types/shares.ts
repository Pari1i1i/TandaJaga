export type ShareLinkStatus =
  | "active"
  | "locked"
  | "revoked"
  | "expired"
  | "exhausted";

export interface ShareMetaResponse {
  status: ShareLinkStatus;
  can_unlock: boolean;
  recipient_name: string;
  purpose: string;
  sender_name: string;
  requires_pin: boolean;
  max_views: number;
  views_used: number;
  remaining_views: number;
  failed_pin_attempts: number;
  max_pin_attempts: number;
  expires_at: string;
  revoked_at?: string | null;
}

export interface UnlockShareRequest {
  pin?: string;
  human_confirmed: boolean;
}

export interface UnlockShareResponse {
  view_ticket: string;
  view_url: string;
  expires_in_seconds: number;
  views_used: number;
  max_views: number;
  remaining_views: number;
  tracking_id: string;
  recipient_name: string;
  purpose: string;
  viewed_at: string;
}

