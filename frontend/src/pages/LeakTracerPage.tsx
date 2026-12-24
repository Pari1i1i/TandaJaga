import {
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
} from "react";
import { AlertCircle, Check, Copy } from "lucide-react";
import mascotJagaIdle from "../assets/figma/mascot-jaga-idle.svg";
import mascotJagaSafe from "../assets/figma/mascot-jaga-safe.svg";
import { AppNavbar } from "../components/AppNavbar";
import { Button } from "../components/Button";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { ApiError } from "../lib/api";
import { revokeDistribution } from "../lib/distributionsApi";
import { searchLeakByFile, searchLeakByTrackingId } from "../lib/tracerApi";
import type { DistributionStatus } from "../types/distributions";
import type { TracerSearchResponse } from "../types/tracer";

type SearchTab = "code" | "file";

function formatWIB(iso?: string | null): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Jakarta",
  }).format(d)} WIB`;
}

function formatTimeShortWIB(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Jakarta",
  }).format(d);
}

function statusPill(status: DistributionStatus): {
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

function logDotColor(eventType: string): string {
  switch (eventType) {
    case "unlocked":
      return "bg-[var(--sem-blue)]";
    case "pin_failed":
      return "bg-[var(--sem-amber)]";
    case "auto_locked":
    case "revoked":
    case "blocked":
      return "bg-[var(--sem-red)]";
    default:
      return "bg-[var(--sem-green)]";
  }
}

export function LeakTracerPage() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [tab, setTab] = useState<SearchTab>("code");
  const [codeInput, setCodeInput] = useState("");
  const [isDragging, setIsDragging] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [searchResult, setSearchResult] = useState<TracerSearchResponse | null>(
    null,
  );
  const [copiedReport, setCopiedReport] = useState(false);

  const [confirmRevokeOpen, setConfirmRevokeOpen] = useState(false);
  const [isRevoking, setIsRevoking] = useState(false);

  const handleCodeSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMessage(null);
    const clean = codeInput.trim().toUpperCase();
    if (clean.length < 4) {
      setErrorMessage("Masukkan kode Tracking ID yang valid (contoh: TJ-8K2M-9P1Q).");
      return;
    }

    setIsSearching(true);
    try {
      const res = await searchLeakByTrackingId(clean);
      setSearchResult(res);
    } catch (err) {
      setErrorMessage(
        err instanceof ApiError
          ? err.message
          : "Gagal melacak kode. Silakan coba lagi.",
      );
    } finally {
      setIsSearching(false);
    }
  };

  const runFileSearch = async (file: File) => {
    setErrorMessage(null);
    setIsSearching(true);
    try {
      const res = await searchLeakByFile(file);
      setSearchResult(res);
    } catch (err) {
      setErrorMessage(
        err instanceof ApiError
          ? err.message
          : "Gagal memeriksa berkas. Pastikan ukuran maksimal 10 MB.",
      );
    } finally {
      setIsSearching(false);
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) void runFileSearch(file);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void runFileSearch(file);
  };

  const handleCopyEvidence = async () => {
    const r = searchResult?.result;
    if (!r) return;
    const lines = [
      "BUKTI PELACAKAN KEBOCORAN DOKUMEN (TANDAJAGA)",
      `Tracking ID: ${r.tracking_id}`,
      `Metode Cocok: ${searchResult.match_method === "sha256" ? "Sidik Jari File (SHA-256)" : "Kode Tracking ID"}`,
      `Penerima: ${r.recipient_name}`,
      `Keperluan: ${r.purpose}`,
      `Mode Proteksi: ${r.mode === "controlled_link" ? "Tautan Terkendali" : "Ekspor Terproteksi"}`,
      `Dibuat Pada: ${formatWIB(r.created_at)}`,
      `Status Saat Ini: ${r.status}`,
      ...(r.sha256_hash ? [`SHA-256: ${r.sha256_hash}`] : []),
      "",
      "Riwayat Akses:",
      ...r.access_logs.map(
        (l) => `- [${formatWIB(l.created_at)}] ${l.message} (IP ${l.ip_masked})`,
      ),
    ];
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopiedReport(true);
      window.setTimeout(() => setCopiedReport(false), 2500);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleConfirmRevoke = async () => {
    const target = searchResult?.result;
    if (!target) return;
    setIsRevoking(true);
    try {
      const revoked = await revokeDistribution(target.id);
      setSearchResult((prev) =>
        prev && prev.result
          ? {
              ...prev,
              result: {
                ...prev.result,
                status: "revoked",
                revoked_at: revoked.revoked_at,
              },
            }
          : prev,
      );
      setConfirmRevokeOpen(false);
    } catch (err) {
      setErrorMessage(
        err instanceof ApiError
          ? err.message
          : "Gagal mencabut akses tautan.",
      );
      setConfirmRevokeOpen(false);
    } finally {
      setIsRevoking(false);
    }
  };

  const matched = searchResult?.matched ? searchResult.result ?? null : null;
  const matchedStatus = matched ? statusPill(matched.status) : null;

  return (
    <div className="min-h-dvh bg-[var(--bg-paper)] text-[var(--ink-primary)] flex flex-col">
      <AppNavbar />

      <main className="flex-1 max-w-[960px] mx-auto w-full px-4 sm:px-6 py-6 sm:py-8 flex flex-col gap-6">
        <h1 className="font-serif text-[26px] sm:text-[28px] leading-[34px] tracking-[-0.01em] text-[var(--ink-primary)]">
          Lacak Sumber Kebocoran
        </h1>

        {/* Search Card (Figma 35:406 & 36:439) */}
        <section className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[20px] p-5 sm:p-7 flex flex-col gap-5">
          <div
            role="tablist"
            aria-label="Metode pelacakan kebocoran"
            className="inline-flex self-start bg-[var(--bg-paper)] border border-[var(--border-hairline)] p-1 rounded-[12px] gap-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === "code"}
              onClick={() => {
                setTab("code");
                setErrorMessage(null);
              }}
              className={`min-h-[38px] px-4 rounded-[9px] font-sans text-[13px] transition-colors ${
                tab === "code"
                  ? "bg-[var(--bg-surface)] text-[var(--ink-primary)] font-semibold shadow-xs border border-[var(--border-hairline)]"
                  : "text-[var(--ink-secondary)] font-medium hover:text-[var(--ink-primary)]"
              }`}
            >
              Cari Kode Lacak
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "file"}
              onClick={() => {
                setTab("file");
                setErrorMessage(null);
              }}
              className={`min-h-[38px] px-4 rounded-[9px] font-sans text-[13px] transition-colors ${
                tab === "file"
                  ? "bg-[var(--bg-surface)] text-[var(--ink-primary)] font-semibold shadow-xs border border-[var(--border-hairline)]"
                  : "text-[var(--ink-secondary)] font-medium hover:text-[var(--ink-primary)]"
              }`}
            >
              Unggah File Bocor
            </button>
          </div>

          {tab === "code" ? (
            <form
              onSubmit={(e) => void handleCodeSubmit(e)}
              noValidate
              className="flex flex-col sm:flex-row gap-3"
            >
              <input
                type="text"
                aria-label="Kode Tracking ID"
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                placeholder="TJ-8K2M-9P1Q"
                className="flex-1 min-h-[48px] rounded-[12px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] px-4 font-mono text-[15px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]/60 focus:border-[var(--brand-navy)] focus:border-2 focus:outline-none"
              />
              <Button
                type="submit"
                variant="primary"
                disabled={isSearching}
                className="min-h-[48px] px-6 shrink-0"
              >
                {isSearching ? "Melacak..." : "Lacak Sekarang"}
              </Button>
            </form>
          ) : (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              className={`rounded-[14px] border-2 border-dashed py-10 px-6 flex flex-col items-center text-center gap-3 transition-colors ${
                isDragging
                  ? "border-[var(--sem-purple)] bg-[var(--sem-purple-tint)]/60"
                  : "border-[var(--sem-purple)]/45 bg-[var(--bg-paper)]"
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,application/pdf"
                onChange={handleFileChange}
                className="sr-only"
                aria-label="Pilih file bocor"
              />
              <img
                src={mascotJagaIdle}
                alt=""
                aria-hidden="true"
                width={64}
                height={64}
                className="w-16 h-16 block"
              />
              <div className="flex flex-col gap-1">
                <p className="font-sans text-[15px] font-semibold text-[var(--ink-primary)]">
                  Tarik file bocor ke sini
                </p>
                <p className="font-sans text-[13px] text-[var(--ink-secondary)]">
                  JPG, PNG, atau PDF (dihitung SHA-256 di memori, tidak disimpan)
                </p>
              </div>
              <Button
                variant="navy"
                disabled={isSearching}
                onClick={() => fileInputRef.current?.click()}
                className="mt-1"
              >
                {isSearching ? "Memeriksa SHA-256..." : "Pilih File Bocor"}
              </Button>
            </div>
          )}

          {errorMessage && (
            <div
              role="alert"
              className="bg-[var(--sem-red-tint)] border border-[var(--sem-red)]/30 rounded-[10px] px-3.5 py-2.5 flex items-start gap-2 text-[13px] text-[var(--sem-red)]"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{errorMessage}</span>
            </div>
          )}
        </section>

        {/* Search Result: Matched (Figma 35:406) */}
        {matched && matchedStatus && (
          <section className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[20px] p-5 sm:p-7 flex flex-col gap-6">
            <div className="bg-[var(--sem-purple-tint)] border border-[var(--sem-purple)] rounded-[14px] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <img
                  src={mascotJagaSafe}
                  alt=""
                  aria-hidden="true"
                  width={36}
                  height={36}
                  className="w-9 h-9 block shrink-0"
                />
                <div>
                  <p className="font-sans text-[15px] font-semibold text-[var(--sem-purple)]">
                    Sumber Kebocoran Teridentifikasi
                  </p>
                  <p className="font-sans text-[12px] text-[var(--ink-secondary)]">
                    {searchResult?.match_method === "sha256"
                      ? "Cocok persis lewat sidik jari file (SHA-256)"
                      : "Cocok lewat kode Tracking ID"}
                  </p>
                </div>
              </div>
              <span className="px-3 py-1 rounded-full bg-[var(--bg-surface)] border border-[var(--sem-purple)] font-mono text-[12px] font-semibold text-[var(--sem-purple)]">
                {matched.tracking_id}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Left: Detail Penerima & Pengiriman */}
              <div className="flex flex-col gap-3">
                <h2 className="font-sans text-[13px] font-semibold text-[var(--ink-secondary)]">
                  Detail Penerima &amp; Pengiriman
                </h2>
                <dl className="flex flex-col gap-3 text-[13px]">
                  <div className="flex items-center justify-between gap-4">
                    <dt className="text-[var(--ink-secondary)]">Penerima</dt>
                    <dd className="font-semibold text-[var(--ink-primary)] text-right">
                      {matched.recipient_name}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <dt className="text-[var(--ink-secondary)]">Keperluan</dt>
                    <dd className="font-semibold text-[var(--ink-primary)] text-right">
                      {matched.purpose}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <dt className="text-[var(--ink-secondary)]">Mode Proteksi</dt>
                    <dd className="font-semibold text-[var(--ink-primary)] text-right">
                      {matched.mode === "controlled_link"
                        ? "Tautan Terkendali"
                        : "Ekspor Terproteksi"}{" "}
                      ({matched.context_mode === "full_protection" ? "Proteksi Penuh" : "Ramah Verifikasi"})
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <dt className="text-[var(--ink-secondary)]">Dibuat Pada</dt>
                    <dd className="font-semibold text-[var(--ink-primary)] text-right">
                      {formatWIB(matched.created_at)}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <dt className="text-[var(--ink-secondary)]">Status Saat Ini</dt>
                    <dd>
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] text-[12px] font-medium ${matchedStatus.bg} ${matchedStatus.text}`}
                      >
                        <span
                          className={`w-[7px] h-[7px] rounded-full ${matchedStatus.dot}`}
                          aria-hidden="true"
                        />
                        <span>
                          {matched.status === "active" && matched.max_views > 0
                            ? `Aktif (${matched.views_used}/${matched.max_views})`
                            : matchedStatus.label}
                        </span>
                      </span>
                    </dd>
                  </div>
                  {matched.sha256_hash && (
                    <div className="pt-2 border-t border-[var(--border-hairline)] flex flex-col gap-1">
                      <dt className="text-[12px] text-[var(--ink-muted)]">SHA-256</dt>
                      <dd className="font-mono text-[11px] text-[var(--ink-secondary)] break-all">
                        {matched.sha256_hash}
                      </dd>
                    </div>
                  )}
                </dl>
              </div>

              {/* Right: Riwayat Akses Terkait */}
              <div className="md:border-l md:border-[var(--border-hairline)] md:pl-6 flex flex-col gap-3">
                <h2 className="font-sans text-[13px] font-semibold text-[var(--ink-secondary)]">
                  Riwayat Akses Terkait
                </h2>
                {matched.access_logs.length === 0 ? (
                  <p className="font-sans text-[13px] text-[var(--ink-muted)]">
                    Belum ada log akses tercatat.
                  </p>
                ) : (
                  <ul className="flex flex-col gap-2.5">
                    {matched.access_logs.slice(0, 6).map((log) => (
                      <li
                        key={log.id}
                        className="bg-[var(--bg-paper)] border border-[var(--border-hairline)] rounded-[12px] px-3.5 py-2.5 flex items-start justify-between gap-3"
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <span
                            className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${logDotColor(log.event_type)}`}
                            aria-hidden="true"
                          />
                          <div className="min-w-0">
                            <p className="font-sans text-[13px] font-medium text-[var(--ink-primary)]">
                              {log.message}
                            </p>
                            <p className="font-sans text-[11px] text-[var(--ink-muted)] mt-0.5">
                              {log.device_label} · IP {log.ip_masked}
                            </p>
                          </div>
                        </div>
                        <span className="font-sans text-[11px] text-[var(--ink-muted)] shrink-0">
                          {formatTimeShortWIB(log.created_at)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            <div className="pt-4 border-t border-[var(--border-hairline)] flex flex-wrap items-center justify-end gap-3">
              <Button variant="secondary" onClick={() => void handleCopyEvidence()}>
                {copiedReport ? (
                  <>
                    <Check className="w-4 h-4 text-[var(--sem-green)]" aria-hidden="true" />
                    <span>Bukti Tersalin</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" aria-hidden="true" />
                    <span>Salin Bukti Laporan</span>
                  </>
                )}
              </Button>

              {matched.mode === "controlled_link" && matched.status === "active" && (
                <button
                  type="button"
                  onClick={() => setConfirmRevokeOpen(true)}
                  className="min-h-[44px] px-5 rounded-[10px] bg-[var(--sem-red)] text-white font-sans text-[14px] font-semibold hover:bg-[#b91c1c] transition-colors"
                >
                  Cabut Akses Sekarang
                </button>
              )}
            </div>
          </section>
        )}

        {/* Search Result: Not Found (Figma 36:439) */}
        {searchResult && !searchResult.matched && (
          <section className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[20px] p-8 flex flex-col items-center text-center gap-3">
            <img
              src={mascotJagaIdle}
              alt=""
              aria-hidden="true"
              width={64}
              height={64}
              className="w-16 h-16 block"
            />
            <h2 className="font-sans text-[16px] font-semibold text-[var(--ink-primary)]">
              Tidak Ditemukan Kecocokan
            </h2>
            <p className="font-sans text-[13px] text-[var(--ink-secondary)] max-w-[420px]">
              Kode atau file ini tidak tercatat di akun Anda.
              {searchResult.computed_sha256
                ? " Jika foto sudah di-screenshot atau dikompres WhatsApp, gunakan tab Cari Kode Lacak berdasarkan Tracking ID pada watermark."
                : ""}
            </p>
            <Button
              variant="secondary"
              onClick={() => {
                setSearchResult(null);
                setCodeInput("");
              }}
              className="mt-1"
            >
              Coba Pencarian Lain
            </Button>
          </section>
        )}
      </main>

      <ConfirmDialog
        open={confirmRevokeOpen}
        title="Cabut akses tautan ini?"
        description={
          matched
            ? `Tautan untuk ${matched.recipient_name} (${matched.tracking_id}) akan langsung dinonaktifkan dan berkas terenkripsi di vault akan dihapus permanen.`
            : ""
        }
        confirmLabel={isRevoking ? "Mencabut..." : "Ya, Cabut Akses"}
        tone="danger"
        isLoading={isRevoking}
        onConfirm={() => void handleConfirmRevoke()}
        onCancel={() => setConfirmRevokeOpen(false)}
      />
    </div>
  );
}

