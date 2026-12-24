export type ContextMode = "formal" | "full_protection";
export type RedactionStyle = "solid" | "pixelate";
export type OutputFormat = "image_jpeg" | "pdf_single" | "pdf_merged";
export type StudioMode = "controlled_link" | "protected_export";

export interface RedactionBox {
  id: string;
  field_label: string;
  x: number;
  y: number;
  w: number;
  h: number;
  style: RedactionStyle;
}

export interface ExifFinding {
  category: string;
  label: string;
  value: string;
}

export interface InspectResult {
  mime_type: string;
  size_bytes: number;
  width: number;
  height: number;
  has_exif: boolean;
  orientation: number;
  findings: ExifFinding[];
  stripped_categories: string[];
}

export interface ControlledLinkResponse {
  distribution_id: string;
  tracking_id: string;
  share_url: string;
  qr_code_data_url: string;
  expires_at: string;
  max_views: number;
  requires_pin: boolean;
  stripped_exif_categories: string[];
}

export interface ExportDownloadResult {
  blob: Blob;
  filename: string;
  trackingId: string;
  sha256Hash: string;
  contentType: string;
}

