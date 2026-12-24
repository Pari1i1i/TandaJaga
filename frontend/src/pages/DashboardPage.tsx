import { useCallback, useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Search, X } from "lucide-react";
import dashboardHeroScene from "../assets/figma/dashboard-hero-scene.svg";
import eventCleanExport from "../assets/figma/event-clean-export.svg";
import eventLocked from "../assets/figma/event-locked.svg";
import eventOpened from "../assets/figma/event-opened.svg";
import leakTracerLens from "../assets/figma/leak-tracer-lens.svg";
import mascotJagaIdle from "../assets/figma/mascot-jaga-idle.svg";
import statActiveLinks from "../assets/figma/stat-active-links.svg";
import statPinAlert from "../assets/figma/stat-pin-alert.svg";
import statProtectedDocs from "../assets/figma/stat-protected-docs.svg";
import thumbCleanPdf from "../assets/figma/thumb-clean-pdf.svg";
import thumbLockedKtp from "../assets/figma/thumb-locked-ktp.svg";
import thumbRevokedLink from "../assets/figma/thumb-revoked-link.svg";
import { AppNavbar } from "../components/AppNavbar";
import { ButtonLink } from "../components/Button";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { DistributionDetailModal } from "../components/DistributionDetailModal";
import { useOwnerEvents } from "../hooks/useOwnerEvents";
import { ApiError } from "../lib/api";
import {
  getDistributionDetail,
  listDistributions,
  revokeDistribution,
} from "../lib/distributionsApi";
import type {
  ActivityEvent,
  DashboardSummary,
  DistributionDetailResponse,
  DistributionItem,
  PaginationMeta,
} from "../types/distributions";

const PAGE_LIMIT = 6;

type ModeFilter = "all" | "controlled_link" | "protected_export";

interface RevokeTarget {
  id: string;
  recipientName: string;
  trackingId: string;
}

interface LiveToast {
  id: string;
  title: string;
  message: string;
}

function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  if (Number.isNaN(diffMs) || diffMs < 60_000) return "Baru saja";
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}j`;
  const days = Math.floor(hours / 24);
  return `${days}h`;
}

function eventVisual(ev: ActivityEvent): { icon: string; shortLabel: string; toastTitle: string } {
  switch (ev.event_type) {
    case "unlocked":
      return {
        icon: eventOpened,
        shortLabel: "Dibuka",
        toastTitle: "Tautan Dibuka",
      };
    case "pin_failed":
      return {
        icon: eventLocked,
        shortLabel: "Salah PIN",
        toastTitle: "Percobaan PIN Salah",
      };
    case "auto_locked":
      return {
        icon: eventLocked,
        shortLabel: "Terkunci PIN",
        toastTitle: "Tautan Terkunci (3x PIN)",
      };
    case "revoked":
      return {
        icon: eventLocked,
        shortLabel: "Dicabut",
        toastTitle: "Akses Tautan Dicabut",
      };
    case "blocked":
      return {
        icon: eventLocked,
        shortLabel: "Ditolak",
        toastTitle: "Akses Ditolak",
      };
    default:
      return {
        icon: eventCleanExport,
        shortLabel: "Dibuat",
        toastTitle: "Distribusi Baru",
      };
  }
}

function ActiveEktpMiniPreview({ trackingId }: { trackingId: string }) {
  return (
    <div
      aria-hidden="true"
      className="w-[158px] h-[98px] rounded-[7px] bg-[#dceffb] border border-[#9cc8e8] overflow-hidden relative flex flex-col justify-between shadow-xs"
    >
      <div className="bg-[#c5e4fa] px-2 py-1 text-center">
        <p className="font-sans font-bold text-[5px] leading-[6px] text-[#13233a]">
          PROVINSI SIMULASI
        </p>
      </div>
      <div className="px-2 py-1 flex items-start justify-between gap-2 flex-1">
        <div className="flex flex-col gap-1 flex-1 pt-0.5">
          <div className="h-[4px] w-16 rounded bg-[#13233a]/70" />
          <div className="h-[3px] w-14 rounded bg-[#334155]/40" />
          <div className="h-[3px] w-12 rounded bg-[#334155]/30" />
          <div className="h-[10px] w-16 rounded-[2px] bg-[#13233a] mt-0.5" />
        </div>
        <div className="flex flex-col items-center gap-1 shrink-0">
          <div className="w-[26px] h-[30px] rounded-[3px] bg-[#93c5fd] border border-[#60a5fa]" />
          <div className="w-[26px] h-[9px] rounded-[2px] bg-[#13233a]" />
        </div>
      </div>
      <div className="bg-[#13233a]/90 px-2 py-0.5">
        <p className="font-mono text-[5.5px] text-[#fdfcf8] truncate">
          TANDAJAGA | {trackingId}
        </p>
      </div>
    </div>
  );
}

function QuotaMeter({ used, max }: { used: number; max: number }) {
  const segments = Math.min(5, Math.max(1, max));
  const filled = max > 0 ? Math.round((used / max) * segments) : 0;
  return (
    <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--bg-surface)] border border-[var(--border-hairline)]">
      {Array.from({ length: segments }).map((_, i) => (
        <span
          key={i}
          className={`h-[5px] w-[12px] rounded-full ${
            i < filled ? "bg-[var(--sem-blue)]" : "bg-[var(--border-hairline)]"
          }`}
        />
      ))}
      <span className="font-sans text-[10px] font-semibold text-[var(--ink-secondary)] ml-0.5">
        {used}/{max}
      </span>
    </div>
  );
}

export function DashboardPage() {
  const [modeFilter, setModeFilter] = useState<ModeFilter>("all");
  const [searchInput, setSearchInput] = useState("");
  const [appliedQuery, setAppliedQuery] = useState("");
  const [page, setPage] = useState(1);

  const [items, setItems] = useState<DistributionItem[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    limit: PAGE_LIMIT,
    total: 0,
    total_pages: 1,
  });
  const [summary, setSummary] = useState<DashboardSummary>({
    total_distributions: 0,
    active_links: 0,
    protected_exports: 0,
    alert_count: 0,
  });
  const [recentEvents, setRecentEvents] = useState<ActivityEvent[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Detail modal state
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [detailData, setDetailData] = useState<DistributionDetailResponse | null>(null);

  // Kill Switch confirmation state
  const [revokeTarget, setRevokeTarget] = useState<RevokeTarget | null>(null);
  const [isRevoking, setIsRevoking] = useState(false);

  // Live SSE toast
  const [liveToast, setLiveToast] = useState<LiveToast | null>(null);

  const fetchDashboard = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!opts?.silent) setIsLoading(true);
      setLoadError(null);
      try {
        const res = await listDistributions({
          mode: modeFilter,
          q: appliedQuery,
          page,
          limit: PAGE_LIMIT,
          includeSummary: true,
        });
        setItems(res.items ?? []);
        setPagination(
          res.pagination ?? {
            page: 1,
            limit: PAGE_LIMIT,
            total: 0,
            total_pages: 1,
          },
        );
        if (res.summary) setSummary(res.summary);
        if (res.recent_events) setRecentEvents(res.recent_events);
      } catch (err) {
        if (err instanceof ApiError) {
          setLoadError(err.message);
        } else {
          setLoadError("Gagal memuat data dashboard. Silakan coba muat ulang.");
        }
      } finally {
        if (!opts?.silent) setIsLoading(false);
      }
    },
    [modeFilter, appliedQuery, page],
  );

  useEffect(() => {
    void fetchDashboard();
  }, [fetchDashboard]);

  // Debounce search query
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setAppliedQuery(searchInput);
      setPage(1);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  // Auto-dismiss live toast after 5s
  useEffect(() => {
    if (!liveToast) return;
    const timer = window.setTimeout(() => setLiveToast(null), 5000);
    return () => window.clearTimeout(timer);
  }, [liveToast]);

  const handleSSEEvent = useCallback(
    (ev: ActivityEvent) => {
      setRecentEvents((prev) => {
        if (prev.some((existing) => existing.id === ev.id)) return prev;
        return [ev, ...prev].slice(0, 20);
      });
      const visual = eventVisual(ev);
      setLiveToast({
        id: ev.id,
        title: visual.toastTitle,
        message: ev.message,
      });
      void fetchDashboard({ silent: true });
    },
    [fetchDashboard],
  );

  const sseStatus = useOwnerEvents(true, handleSSEEvent);

  const openDetailModal = async (distId: string) => {
    setDetailOpen(true);
    setDetailLoading(true);
    setDetailError(null);
    setDetailData(null);
    try {
      const detail = await getDistributionDetail(distId);
      setDetailData(detail);
    } catch (err) {
      if (err instanceof ApiError) {
        setDetailError(err.message);
      } else {
        setDetailError("Gagal memuat detail distribusi.");
      }
    } finally {
      setDetailLoading(false);
    }
  };

  const handleConfirmRevoke = async () => {
    if (!revokeTarget) return;
    setIsRevoking(true);
    try {
      await revokeDistribution(revokeTarget.id);
      setRevokeTarget(null);
      if (detailOpen && detailData?.id === revokeTarget.id) {
        setDetailOpen(false);
      }
      setLiveToast({
        id: `revoked-${Date.now()}`,
        title: "Akses Tautan Dicabut",
        message: `Tautan ${revokeTarget.recipientName} (${revokeTarget.trackingId}) berhasil dicabut.`,
      });
      await fetchDashboard({ silent: true });
    } catch (err) {
      setLoadError(
        err instanceof ApiError
          ? err.message
          : "Gagal mencabut akses tautan. Silakan coba lagi.",
      );
      setRevokeTarget(null);
    } finally {
      setIsRevoking(false);
    }
  };

  const rangeStart =
    pagination.total === 0 ? 0 : (pagination.page - 1) * pagination.limit + 1;
  const rangeEnd = Math.min(
    pagination.total,
    pagination.page * pagination.limit,
  );

  return (
    <div className="min-h-dvh bg-[var(--bg-paper)] text-[var(--ink-primary)] flex flex-col">
      <AppNavbar />

      <main className="flex-1 max-w-[1280px] mx-auto w-full px-4 sm:px-6 py-6 sm:py-7 flex flex-col gap-6">
        {/* Hero & Visual Stats Row (Figma 58:649) */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-5 bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[20px] px-6 py-5 flex items-center justify-between gap-4 min-h-[144px]">
            <div className="flex flex-col items-start gap-3">
              <h1 className="font-serif text-[26px] leading-[32px] tracking-[-0.01em] text-[var(--ink-primary)]">
                Kendali Dokumen
              </h1>
              <ButtonLink to="/studio" variant="primary">
                + Lindungi Dokumen
              </ButtonLink>
            </div>
            <img
              src={dashboardHeroScene}
              alt=""
              aria-hidden="true"
              width={176}
              height={112}
              className="hidden sm:block w-[160px] xl:w-[176px] h-auto shrink-0"
            />
          </div>

          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[20px] px-5 py-4 flex flex-col justify-between min-h-[144px]">
              <div className="flex items-center justify-between gap-2">
                <img
                  src={statActiveLinks}
                  alt=""
                  aria-hidden="true"
                  width={48}
                  height={48}
                  className="w-[48px] h-[48px] shrink-0 block"
                />
                <span className="font-serif text-[34px] leading-none text-[var(--sem-blue)]">
                  {summary.active_links}
                </span>
              </div>
              <span className="font-sans text-[13px] font-medium text-[var(--ink-secondary)]">
                Tautan Aktif
              </span>
            </div>

            <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[20px] px-5 py-4 flex flex-col justify-between min-h-[144px]">
              <div className="flex items-center justify-between gap-2">
                <img
                  src={statProtectedDocs}
                  alt=""
                  aria-hidden="true"
                  width={48}
                  height={48}
                  className="w-[48px] h-[48px] shrink-0 block"
                />
                <span className="font-serif text-[34px] leading-none text-[var(--ink-primary)]">
                  {summary.total_distributions}
                </span>
              </div>
              <span className="font-sans text-[13px] font-medium text-[var(--ink-secondary)]">
                Terlindungi
              </span>
            </div>

            <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[20px] px-5 py-4 flex flex-col justify-between min-h-[144px]">
              <div className="flex items-center justify-between gap-2">
                <img
                  src={statPinAlert}
                  alt=""
                  aria-hidden="true"
                  width={48}
                  height={48}
                  className="w-[48px] h-[48px] shrink-0 block"
                />
                <span className="font-serif text-[34px] leading-none text-[var(--sem-red)]">
                  {summary.alert_count}
                </span>
              </div>
              <span className="font-sans text-[13px] font-medium text-[var(--ink-secondary)]">
                Terkunci PIN
              </span>
            </div>
          </div>
        </section>

        {/* Main Content Columns (Figma 58:706) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left 8 cols: Pengiriman Dokumen */}
          <section className="lg:col-span-8 bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[22px] p-5 sm:p-6 flex flex-col gap-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-sans font-semibold text-[16px] text-[var(--ink-primary)]">
                Pengiriman Dokumen
              </h2>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search
                    className="w-3.5 h-3.5 text-[var(--ink-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="Cari penerima atau kode..."
                    aria-label="Cari penerima atau kode"
                    className="h-[34px] w-[190px] sm:w-[210px] pl-8 pr-3 rounded-full bg-[var(--bg-paper)] border border-[var(--border-hairline)] font-sans text-[12px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]/75 focus:border-[var(--sem-blue)] focus:outline-none"
                  />
                </div>

                <div
                  role="group"
                  aria-label="Filter mode distribusi"
                  className="inline-flex items-center gap-1.5"
                >
                  {(
                    [
                      { id: "all", label: "Semua" },
                      { id: "controlled_link", label: "Tautan" },
                      { id: "protected_export", label: "Ekspor" },
                    ] as const
                  ).map((f) => {
                    const active = modeFilter === f.id;
                    return (
                      <button
                        key={f.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => {
                          setModeFilter(f.id);
                          setPage(1);
                        }}
                        className={`min-h-[34px] px-3.5 rounded-full font-sans text-[12px] transition-colors border ${
                          active
                            ? "bg-[var(--brand-navy)] text-white border-[var(--brand-navy)] font-semibold"
                            : "bg-[var(--bg-paper)] text-[var(--ink-secondary)] border-[var(--border-hairline)] font-medium hover:text-[var(--ink-primary)]"
                        }`}
                      >
                        {f.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {loadError && (
              <div
                role="alert"
                className="bg-[var(--sem-red-tint)] border border-[var(--sem-red)]/30 rounded-[12px] px-4 py-3 text-[13px] text-[var(--sem-red)]"
              >
                {loadError}
              </div>
            )}

            {isLoading ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {[0, 1, 2, 3].map((idx) => (
                  <div
                    key={idx}
                    className="h-[188px] rounded-[16px] bg-[var(--bg-paper)] border border-[var(--border-hairline)] animate-pulse"
                  />
                ))}
              </div>
            ) : items.length === 0 ? (
              <div className="bg-[var(--bg-paper)] border border-dashed border-[#d6d1c4] rounded-[16px] py-12 px-6 flex flex-col items-center text-center gap-3">
                <img
                  src={mascotJagaIdle}
                  alt=""
                  aria-hidden="true"
                  width={72}
                  height={72}
                  className="w-[72px] h-[72px] block"
                />
                <p className="font-sans text-[15px] font-semibold text-[var(--ink-primary)]">
                  Belum ada pengiriman dokumen
                </p>
                <p className="font-sans text-[13px] text-[var(--ink-secondary)] max-w-[340px]">
                  Lindungi e-KTP atau dokumen pribadimu lewat Protection Studio untuk mulai memantau sebarannya di sini.
                </p>
                <ButtonLink to="/studio" variant="primary" className="mt-1">
                  Lindungi Dokumen Pertama
                </ButtonLink>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {items.map((item) => {
                  const isActiveLink =
                    item.mode === "controlled_link" && item.status === "active";
                  const isExport = item.mode === "protected_export";
                  const isLocked = item.status === "locked";

                  const stageBg = isActiveLink
                    ? "bg-[var(--sem-blue-tint)]"
                    : isExport
                      ? "bg-[var(--sem-green-tint)]"
                      : isLocked
                        ? "bg-[var(--sem-red-tint)]"
                        : "bg-[var(--bg-muted)]";

                  const badgeCfg = isActiveLink
                    ? {
                        bg: "bg-[var(--sem-blue-tint)]",
                        dot: "bg-[var(--sem-blue)]",
                        text: "text-[var(--sem-blue)]",
                        label: "Aktif",
                      }
                    : isExport
                      ? {
                          bg: "bg-[var(--sem-green-tint)]",
                          dot: "bg-[var(--sem-green)]",
                          text: "text-[var(--sem-green)]",
                          label: "Tanpa Simpan",
                        }
                      : isLocked
                        ? {
                            bg: "bg-[var(--sem-red-tint)]",
                            dot: "bg-[var(--sem-red)]",
                            text: "text-[var(--sem-red)]",
                            label: "3x PIN",
                          }
                        : item.status === "revoked"
                          ? {
                              bg: "bg-[var(--sem-red-tint)]",
                              dot: "bg-[var(--sem-red)]",
                              text: "text-[var(--sem-red)]",
                              label: "Dicabut",
                            }
                          : item.status === "expired"
                            ? {
                                bg: "bg-[var(--sem-amber-tint)]",
                                dot: "bg-[var(--sem-amber)]",
                                text: "text-[var(--sem-amber)]",
                                label: "Kedaluwarsa",
                              }
                            : {
                                bg: "bg-[var(--bg-surface)]",
                                dot: "bg-[var(--ink-muted)]",
                                text: "text-[var(--ink-secondary)]",
                                label: "Kuota Habis",
                              };

                  return (
                    <article
                      key={item.id}
                      className="bg-[var(--bg-paper)] border border-[var(--border-hairline)] rounded-[16px] p-3.5 flex flex-col gap-3"
                    >
                      {/* Visual Preview Stage */}
                      <div
                        className={`relative h-[116px] rounded-[12px] px-4 py-2.5 flex items-center justify-between overflow-hidden ${stageBg}`}
                      >
                        <div className="shrink-0">
                          {isActiveLink ? (
                            <ActiveEktpMiniPreview
                              trackingId={item.tracking_id}
                            />
                          ) : isExport ? (
                            <img
                              src={thumbCleanPdf}
                              alt=""
                              aria-hidden="true"
                              width={168}
                              height={88}
                              className="w-[152px] sm:w-[164px] h-auto block"
                            />
                          ) : isLocked ? (
                            <img
                              src={thumbLockedKtp}
                              alt=""
                              aria-hidden="true"
                              width={168}
                              height={88}
                              className="w-[152px] sm:w-[164px] h-auto block"
                            />
                          ) : (
                            <img
                              src={thumbRevokedLink}
                              alt=""
                              aria-hidden="true"
                              width={168}
                              height={88}
                              className="w-[152px] sm:w-[164px] h-auto block"
                            />
                          )}
                        </div>

                        <div className="h-full flex flex-col items-end justify-between py-0.5 z-10">
                          <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] font-sans text-[12px] font-medium ${badgeCfg.bg} ${badgeCfg.text}`}
                          >
                            <span
                              className={`w-[7px] h-[7px] rounded-full ${badgeCfg.dot}`}
                              aria-hidden="true"
                            />
                            <span>{badgeCfg.label}</span>
                          </span>

                          {item.mode === "controlled_link" &&
                            item.max_views > 0 &&
                            (isActiveLink || isLocked) && (
                              <QuotaMeter
                                used={item.views_used}
                                max={item.max_views}
                              />
                            )}
                        </div>
                      </div>

                      {/* Card Footer */}
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="font-sans font-semibold text-[14px] text-[var(--ink-primary)] truncate">
                            {item.recipient_name}
                          </p>
                          <p className="font-mono text-[11px] text-[var(--ink-muted)] mt-0.5">
                            {item.tracking_id}
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {isActiveLink ? (
                            <>
                              <button
                                type="button"
                                onClick={() => void openDetailModal(item.id)}
                                className="min-h-[34px] px-3 rounded-[8px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] font-sans text-[12px] font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-muted)] transition-colors"
                              >
                                QR &amp; Log
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setRevokeTarget({
                                    id: item.id,
                                    recipientName: item.recipient_name,
                                    trackingId: item.tracking_id,
                                  })
                                }
                                className="min-h-[34px] px-3 rounded-[8px] bg-[var(--sem-red-tint)] font-sans text-[12px] font-semibold text-[var(--sem-red)] hover:bg-[#fee2e2] transition-colors"
                              >
                                Cabut
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => void openDetailModal(item.id)}
                              className="min-h-[34px] px-3 rounded-[8px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] font-sans text-[12px] font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-muted)] transition-colors"
                            >
                              {isExport ? "Detail" : "Lihat Log"}
                            </button>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}

            {/* Pagination Bar */}
            {pagination.total > 0 && (
              <div className="pt-3 border-t border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-3">
                <span className="font-sans text-[12px] text-[var(--ink-muted)]">
                  {rangeStart}-{rangeEnd} dari {pagination.total}
                </span>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-label="Halaman sebelumnya"
                    disabled={pagination.page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="w-[34px] h-[34px] rounded-[8px] bg-[var(--bg-paper)] border border-[var(--border-hairline)] inline-flex items-center justify-center text-[var(--ink-primary)] disabled:opacity-40 hover:bg-[var(--bg-muted)]"
                  >
                    <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                  </button>

                  {Array.from({ length: pagination.total_pages }).map((_, i) => {
                    const pNum = i + 1;
                    const active = pNum === pagination.page;
                    return (
                      <button
                        key={pNum}
                        type="button"
                        aria-current={active ? "page" : undefined}
                        onClick={() => setPage(pNum)}
                        className={`w-[34px] h-[34px] rounded-[8px] font-sans text-[12px] inline-flex items-center justify-center border ${
                          active
                            ? "bg-[var(--brand-navy)] text-white border-[var(--brand-navy)] font-semibold"
                            : "bg-[var(--bg-paper)] text-[var(--ink-primary)] border-[var(--border-hairline)] hover:bg-[var(--bg-muted)]"
                        }`}
                      >
                        {pNum}
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    aria-label="Halaman berikutnya"
                    disabled={pagination.page >= pagination.total_pages}
                    onClick={() =>
                      setPage((p) => Math.min(pagination.total_pages, p + 1))
                    }
                    className="w-[34px] h-[34px] rounded-[8px] bg-[var(--bg-paper)] border border-[var(--border-hairline)] inline-flex items-center justify-center text-[var(--ink-primary)] disabled:opacity-40 hover:bg-[var(--bg-muted)]"
                  >
                    <ChevronRight className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* Right 4 cols: Radar Langsung (SSE) + Leak Tracer Quick Card */}
          <aside className="lg:col-span-4 flex flex-col gap-4">
            <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[22px] p-5 flex flex-col gap-3.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-sans font-semibold text-[15px] text-[var(--ink-primary)]">
                  Radar Langsung
                </h2>
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-sans text-[11px] font-semibold ${
                    sseStatus === "connected"
                      ? "bg-[var(--sem-green-tint)] text-[var(--sem-green)]"
                      : sseStatus === "reconnecting" || sseStatus === "connecting"
                        ? "bg-[var(--sem-amber-tint)] text-[var(--sem-amber)]"
                        : "bg-[var(--bg-muted)] text-[var(--ink-muted)]"
                  }`}
                >
                  <span
                    className={`w-[6px] h-[6px] rounded-full ${
                      sseStatus === "connected"
                        ? "bg-[var(--sem-green)]"
                        : sseStatus === "reconnecting" || sseStatus === "connecting"
                          ? "bg-[var(--sem-amber)]"
                          : "bg-[var(--ink-muted)]"
                    }`}
                    aria-hidden="true"
                  />
                  <span>
                    {sseStatus === "connected"
                      ? "Live"
                      : sseStatus === "reconnecting"
                        ? "Menghubungkan ulang"
                        : sseStatus === "connecting"
                          ? "Menghubungkan"
                          : "Offline"}
                  </span>
                </span>
              </div>

              {recentEvents.length === 0 ? (
                <p className="font-sans text-[13px] text-[var(--ink-muted)] py-4 text-center">
                  Belum ada aktivitas terbaru. Notifikasi akses akan muncul otomatis di sini.
                </p>
              ) : (
                <ul className="flex flex-col gap-2.5">
                  {recentEvents.slice(0, 6).map((ev) => {
                    const visual = eventVisual(ev);
                    return (
                      <li key={ev.id}>
                        <button
                          type="button"
                          onClick={() => void openDetailModal(ev.distribution_id)}
                          className="w-full text-left bg-[var(--bg-paper)] hover:bg-[var(--bg-muted)]/70 transition-colors rounded-[12px] px-3 py-2.5 flex items-center gap-3"
                        >
                          <img
                            src={visual.icon}
                            alt=""
                            aria-hidden="true"
                            width={36}
                            height={36}
                            className="w-[36px] h-[36px] shrink-0 block"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="font-sans text-[13px] font-semibold text-[var(--ink-primary)] truncate">
                              {ev.recipient_name}
                            </p>
                            <p className="font-sans text-[11px] text-[var(--ink-muted)] truncate">
                              {visual.shortLabel} · {formatRelativeTime(ev.created_at)}
                            </p>
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            {/* Leak Tracer Quick Card */}
            <div className="bg-[var(--sem-purple-tint)] border border-[var(--sem-purple)] rounded-[22px] p-5 flex items-center justify-between gap-3">
              <div className="flex flex-col items-start gap-2.5">
                <h2 className="font-serif text-[20px] leading-[24px] text-[var(--ink-primary)]">
                  Ada Foto Bocor?
                </h2>
                <ButtonLink to="/tracer" variant="navy">
                  Lacak Kode
                </ButtonLink>
              </div>
              <img
                src={leakTracerLens}
                alt=""
                aria-hidden="true"
                width={88}
                height={68}
                className="w-[88px] h-[68px] shrink-0 block"
              />
            </div>
          </aside>
        </div>
      </main>

      {/* Detail / QR & Access Log Modal */}
      <DistributionDetailModal
        open={detailOpen}
        loading={detailLoading}
        error={detailError}
        detail={detailData}
        onClose={() => setDetailOpen(false)}
        onRequestRevoke={(d) =>
          setRevokeTarget({
            id: d.id,
            recipientName: d.recipient_name,
            trackingId: d.tracking_id,
          })
        }
      />

      {/* Kill Switch Confirmation Dialog */}
      <ConfirmDialog
        open={revokeTarget !== null}
        title="Cabut akses tautan ini?"
        description={
          revokeTarget
            ? `Tautan untuk ${revokeTarget.recipientName} (${revokeTarget.trackingId}) akan langsung dinonaktifkan dan berkas terenkripsi di vault akan dihapus permanen.`
            : ""
        }
        confirmLabel={isRevoking ? "Mencabut..." : "Ya, Cabut Akses"}
        tone="danger"
        isLoading={isRevoking}
        onConfirm={() => void handleConfirmRevoke()}
        onCancel={() => setRevokeTarget(null)}
      />

      {/* Live Toast SSE (Figma 58:905) */}
      {liveToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-40 w-[calc(100vw-2.5rem)] max-w-[396px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[16px] shadow-[var(--shadow-toast)] p-3.5 flex items-start gap-3"
        >
          <div className="w-12 h-12 rounded-[10px] bg-[var(--sem-blue-tint)] flex items-center justify-center shrink-0">
            <img
              src={mascotJagaIdle}
              alt=""
              aria-hidden="true"
              width={40}
              height={40}
              className="w-10 h-10 block"
            />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <p className="font-sans text-[14px] font-semibold text-[var(--ink-primary)] truncate">
                {liveToast.title}
              </p>
              <span className="font-sans text-[12px] text-[var(--ink-muted)] shrink-0">
                Baru saja
              </span>
            </div>
            <p className="font-sans text-[13px] leading-[18px] text-[var(--ink-secondary)] mt-0.5">
              {liveToast.message}
            </p>
          </div>
          <button
            type="button"
            aria-label="Tutup notifikasi"
            onClick={() => setLiveToast(null)}
            className="p-1 rounded-[8px] text-[var(--ink-muted)] hover:bg-[var(--bg-muted)] shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}

