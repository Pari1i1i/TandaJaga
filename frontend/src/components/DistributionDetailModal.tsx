import { useEffect, useState } from "react";
import { Check, Copy, Download, X } from "lucide-react";
import type {
  DistributionDetailResponse,
  DistributionStatus,
} from "../types/distributions";

interface DistributionDetailModalProps {
  open: boolean;
  loading: boolean;
  error: string | null;
  detail: DistributionDetailResponse | null;
  onClose: () => void;
  onRequestRevoke: (detail: DistributionDetailResponse) => void;
}

function formatWIB(iso?: string | null): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Jakarta",
  }).format(d)} WIB`;
}

function statusBadgeStyle(status: DistributionStatus): {
  bg: string;
  dot: string;
  text: string;
  label: string;
} {
  switch (status) {
    case "active":
      return {
        bg: "bg-[var(--sem-blue-tint)]",
        dot: "bg-[var(--sem-blue)]",
        text: "text-[var(--sem-blue)]",
        label: "Aktif",
      };
    case "exported":
      return {
        bg: "bg-[var(--sem-green-tint)]",
        dot: "bg-[var(--sem-green)]",
        text: "text-[var(--sem-green)]",
        label: "Tanpa Simpan",
      };
    case "locked":
      return {
        bg: "bg-[var(--sem-red-tint)]",
        dot: "bg-[var(--sem-red)]",
        text: "text-[var(--sem-red)]",
        label: "Terkunci (3x PIN)",
      };
    case "revoked":
      return {
        bg: "bg-[var(--sem-red-tint)]",
        dot: "bg-[var(--sem-red)]",
        text: "text-[var(--sem-red)]",
        label: "Dicabut",
      };
    case "expired":
      return {
        bg: "bg-[var(--sem-amber-tint)]",
        dot: "bg-[var(--sem-amber)]",
        text: "text-[var(--sem-amber)]",
        label: "Kedaluwarsa",
      };
    default:
      return {
        bg: "bg-[var(--bg-muted)]",
        dot: "bg-[var(--ink-muted)]",
        text: "text-[var(--ink-secondary)]",
        label: "Kuota Habis",
      };
  }
}

function eventDotColor(eventType: string): string {
  switch (eventType) {
    case "unlocked":
      return "bg-[var(--sem-blue)]";
    case "pin_failed":
    case "auto_locked":
    case "revoked":
    case "blocked":
      return "bg-[var(--sem-red)]";
    default:
      return "bg-[var(--sem-green)]";
  }
}

export function DistributionDetailModal({
  open,
  loading,
  error,
  detail,
  onClose,
  onRequestRevoke,
}: DistributionDetailModalProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleCopy = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // Clipboard unavailable
    }
  };

  const badge = detail ? statusBadgeStyle(detail.status) : null;
  const heading =
    detail?.mode === "protected_export"
      ? "Detail Ekspor Terproteksi"
      : detail?.status === "active"
        ? "Tautan Terkendali Siap"
        : "Riwayat Akses";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="dist-detail-title"
      className="fixed inset-0 z-50 bg-[#13233a]/50 flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        data-lenis-prevent
        className="w-full max-w-[500px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[20px] shadow-[var(--shadow-popover)] p-6 flex flex-col gap-5 max-h-[90dvh] overflow-y-auto"
      >
        <div className="flex items-center justify-between gap-3">
          <h2
            id="dist-detail-title"
            className="font-sans font-semibold text-[18px] leading-[24px] tracking-[-0.01em] text-[var(--ink-primary)]"
          >
            {heading}
          </h2>
          <button
            type="button"
            aria-label="Tutup dialog"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] rounded-[10px] inline-flex items-center justify-center text-[var(--ink-secondary)] hover:bg-[var(--bg-muted)]"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {loading ? (
          <div className="py-10 text-center font-sans text-[14px] text-[var(--ink-secondary)]">
            Memuat rincian distribusi...
          </div>
        ) : error ? (
          <div
            role="alert"
            className="bg-[var(--sem-red-tint)] border border-[var(--sem-red)]/30 rounded-[12px] p-4 font-sans text-[14px] text-[var(--sem-red)]"
          >
            {error}
          </div>
        ) : detail ? (
          <>
            {/* Recipient Summary Card */}
            <div className="bg-[var(--bg-paper)] border border-[var(--border-hairline)] rounded-[12px] px-4 py-3.5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="font-sans font-semibold text-[14px] text-[var(--ink-primary)] truncate">
                  {detail.recipient_name}
                </p>
                <p className="font-sans text-[12px] text-[var(--ink-secondary)] truncate">
                  {detail.purpose}
                </p>
                <p className="font-mono text-[12px] text-[var(--ink-muted)] mt-0.5">
                  {detail.tracking_id}
                </p>
              </div>
              {badge && (
                <span
                  className={`shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] font-sans text-[12px] font-medium ${badge.bg} ${badge.text}`}
                >
                  <span
                    className={`w-[7px] h-[7px] rounded-full ${badge.dot}`}
                    aria-hidden="true"
                  />
                  <span>
                    {detail.status === "active" && detail.max_views > 0
                      ? `Aktif (${detail.views_used}/${detail.max_views})`
                      : badge.label}
                  </span>
                </span>
              )}
            </div>

            {/* Active Controlled Link QR & Share URL */}
            {detail.mode === "controlled_link" &&
              detail.status === "active" &&
              detail.share_url && (
                <div className="flex flex-col gap-3">
                  {detail.qr_code_data_url && (
                    <div className="bg-[var(--bg-paper)] border border-[var(--border-hairline)] rounded-[14px] p-5 flex flex-col items-center gap-3">
                      <img
                        src={detail.qr_code_data_url}
                        alt={`Kode QR ${detail.tracking_id}`}
                        width={160}
                        height={160}
                        className="w-[160px] h-[160px] block rounded-[8px] bg-white p-1.5 border border-[var(--border-hairline)]"
                      />
                      <span className="font-mono text-[13px] font-medium text-[var(--ink-secondary)]">
                        Kode: {detail.tracking_id}
                      </span>
                    </div>
                  )}

                  <div className="bg-[var(--bg-paper)] border border-[var(--border-hairline)] rounded-[10px] px-3.5 py-2.5 flex items-center justify-between gap-2">
                    <span className="font-mono text-[13px] text-[var(--ink-primary)] truncate">
                      {detail.share_url}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopy("share_url", detail.share_url || "")
                      }
                      className="shrink-0 min-h-[36px] px-2.5 rounded-[8px] inline-flex items-center gap-1.5 font-sans text-[13px] font-semibold text-[var(--sem-blue)] hover:bg-[var(--sem-blue-tint)]"
                    >
                      {copiedKey === "share_url" ? (
                        <>
                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Tersalin</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Salin</span>
                        </>
                      )}
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-[var(--ink-muted)]">
                    <span>
                      Kuota: {detail.views_used}/{detail.max_views} buka ·{" "}
                      {detail.requires_pin ? "PIN aktif" : "Tanpa PIN"} ·
                      Berlaku s.d. {formatWIB(detail.expires_at)}
                    </span>
                    {detail.qr_code_data_url && (
                      <a
                        href={detail.qr_code_data_url}
                        download={`qr-${detail.tracking_id.toLowerCase()}.png`}
                        className="inline-flex items-center gap-1 font-semibold text-[var(--ink-primary)] hover:underline"
                      >
                        <Download className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Unduh QR</span>
                      </a>
                    )}
                  </div>
                </div>
              )}

            {/* Protected Export SHA-256 */}
            {detail.mode === "protected_export" && detail.sha256_hash && (
              <div className="bg-[var(--bg-paper)] border border-[var(--border-hairline)] rounded-[12px] p-3.5 flex flex-col gap-2">
                <span className="font-sans text-[12px] font-semibold text-[var(--ink-muted)]">
                  Sidik Jari File (SHA-256)
                </span>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[12px] text-[var(--ink-primary)] break-all">
                    {detail.sha256_hash}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopy("sha256", detail.sha256_hash || "")
                    }
                    className="shrink-0 min-h-[36px] px-2.5 rounded-[8px] inline-flex items-center gap-1.5 font-sans text-[12px] font-semibold text-[var(--sem-blue)] hover:bg-[var(--sem-blue-tint)]"
                  >
                    {copiedKey === "sha256" ? "Tersalin" : "Salin"}
                  </button>
                </div>
              </div>
            )}

            {/* EXIF & Redactions metadata */}
            {(detail.stripped_exif_categories.length > 0 ||
              detail.redactions.length > 0) && (
              <div className="flex flex-wrap gap-2">
                {detail.redactions.length > 0 && (
                  <span className="px-2.5 py-1 rounded-[6px] bg-[var(--bg-paper)] border border-[var(--border-hairline)] font-sans text-[12px] text-[var(--ink-secondary)]">
                    {detail.redactions.length} area sensor permanen
                  </span>
                )}
                {detail.stripped_exif_categories.map((cat) => (
                  <span
                    key={cat}
                    className="px-2.5 py-1 rounded-[6px] bg-[var(--bg-paper)] border border-[var(--border-hairline)] font-sans text-[12px] text-[var(--ink-secondary)]"
                  >
                    EXIF dihapus: {cat}
                  </span>
                ))}
              </div>
            )}

            {/* Access Logs Timeline */}
            <div className="flex flex-col gap-3">
              <h3 className="font-sans text-[13px] font-semibold text-[var(--ink-primary)]">
                Riwayat Aktivitas ({detail.access_logs.length})
              </h3>
              {detail.access_logs.length === 0 ? (
                <p className="font-sans text-[13px] text-[var(--ink-muted)]">
                  Belum ada catatan akses.
                </p>
              ) : (
                <ul className="flex flex-col gap-3">
                  {detail.access_logs.map((log) => (
                    <li key={log.id} className="flex items-start gap-3">
                      <span
                        className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${eventDotColor(log.event_type)}`}
                        aria-hidden="true"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="font-sans text-[13px] font-medium text-[var(--ink-primary)]">
                          {log.message}
                        </p>
                        <p className="font-sans text-[12px] text-[var(--ink-muted)] mt-0.5">
                          {formatWIB(log.created_at)} · IP {log.ip_masked}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Kill Switch Button inside Modal for Active Controlled Link */}
            {detail.mode === "controlled_link" && detail.status === "active" && (
              <button
                type="button"
                onClick={() => onRequestRevoke(detail)}
                className="min-h-[44px] w-full rounded-[10px] bg-[var(--sem-red)] text-white font-sans text-[14px] font-semibold hover:bg-[#b91c1c] active:bg-[#991b1b] transition-colors"
              >
                Cabut Akses Sekarang
              </button>
            )}
          </>
        ) : null}
      </div>
    </div>
  );
}

