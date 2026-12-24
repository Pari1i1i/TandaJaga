import { useCallback, useEffect, useState } from "react";
import { RefreshCw, Search } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { AppNavbar } from "../components/AppNavbar";
import { Button } from "../components/Button";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { useAuth } from "../context/AuthContext";
import {
  getAdminStats,
  listAdminAuditLogs,
  listAdminUsers,
  updateAdminUserStatus,
} from "../lib/adminApi";
import { ApiError } from "../lib/api";
import type {
  AdminAuditLogsResponse,
  AdminStatsResponse,
  AdminUserItem,
  AdminUsersResponse,
  AuditSeverity,
  DailyStatPoint,
} from "../types/admin";

type AdminTab = "overview" | "users" | "logs";

function formatShortDate(ymd: string): string {
  const parts = ymd.split("-");
  if (parts.length !== 3) return ymd;
  const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  if (Number.isNaN(d.getTime())) return ymd;
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
  }).format(d);
}

function formatWIB(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Jakarta",
  }).format(d);
}

function severityBadge(sev: AuditSeverity): {
  bg: string;
  text: string;
  label: string;
} {
  switch (sev) {
    case "blocked":
      return {
        bg: "bg-[var(--sem-purple-tint)]",
        text: "text-[var(--sem-purple)]",
        label: "Diblokir",
      };
    case "critical":
      return {
        bg: "bg-[var(--sem-red-tint)]",
        text: "text-[var(--sem-red)]",
        label: "Kritis",
      };
    case "warning":
      return {
        bg: "bg-[var(--bg-muted)]",
        text: "text-[var(--ink-primary)]",
        label: "Peringatan",
      };
    default:
      return {
        bg: "bg-[var(--sem-blue-tint)]",
        text: "text-[var(--sem-blue)]",
        label: "Info",
      };
  }
}

function DailyTrendChart({ series }: { series: DailyStatPoint[] }) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const activeIdx =
    hoveredIdx !== null ? hoveredIdx : Math.max(0, series.length - 1);

  if (series.length === 0) {
    return (
      <div className="h-[200px] flex items-center justify-center text-[13px] text-[var(--ink-muted)]">
        Belum ada data tren 14 hari.
      </div>
    );
  }

  const width = 680;
  const height = 190;
  const padLeft = 34;
  const padRight = 24;
  const padTop = 28;
  const padBottom = 30;
  const chartW = width - padLeft - padRight;
  const chartH = height - padTop - padBottom;

  const maxVal = Math.max(3, ...series.map((p) => p.total));
  const yTicks = [0, Math.ceil(maxVal / 2), maxVal];

  const coords = series.map((pt, i) => {
    const x =
      series.length === 1
        ? padLeft + chartW / 2
        : padLeft + (i / (series.length - 1)) * chartW;
    const y = padTop + chartH - (pt.total / maxVal) * chartH;
    return { x, y, pt };
  });

  const linePath = coords
    .map((c, i) => `${i === 0 ? "M" : "L"} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(" ");
  const areaPath = `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(padTop + chartH).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(padTop + chartH).toFixed(1)} Z`;

  const activePoint = coords[activeIdx] ?? coords[coords.length - 1];

  return (
    <div className="w-full overflow-x-auto">
      <svg
        data-testid="admin-trend-chart"
        viewBox={`0 0 ${width} ${height}`}
        className="w-full min-w-[520px] h-auto block"
        role="img"
        aria-label="Grafik tren proteksi harian 14 hari terakhir"
      >
        <defs>
          <linearGradient id="adminTrendFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#13233a" stopOpacity="0.14" />
            <stop offset="100%" stopColor="#13233a" stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {yTicks.map((tick) => {
          const y = padTop + chartH - (tick / maxVal) * chartH;
          return (
            <g key={tick}>
              <line
                x1={padLeft}
                y1={y}
                x2={width - padRight}
                y2={y}
                stroke="#e4e0d4"
                strokeDasharray="3 3"
              />
              <text
                x={padLeft - 8}
                y={y + 4}
                textAnchor="end"
                className="fill-[#526072] text-[10px]"
              >
                {tick}
              </text>
            </g>
          );
        })}

        <path d={areaPath} fill="url(#adminTrendFill)" />
        <path
          d={linePath}
          fill="none"
          stroke="#13233a"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />

        {coords.map((c, idx) => {
          const isCurrent = idx === activeIdx;
          const showLabel = idx % 2 === 0 || idx === coords.length - 1;
          return (
            <g key={c.pt.date}>
              <circle
                cx={c.x}
                cy={c.y}
                r={isCurrent ? 5 : 3.5}
                fill={isCurrent ? "#f5c438" : "#ffffff"}
                stroke="#13233a"
                strokeWidth="2"
                className="cursor-pointer"
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
              />
              {showLabel && (
                <text
                  x={c.x}
                  y={height - 8}
                  textAnchor="middle"
                  className={`text-[10px] ${
                    idx === coords.length - 1
                      ? "fill-[#13233a] font-semibold"
                      : "fill-[#526072]"
                  }`}
                >
                  {formatShortDate(c.pt.date)}
                </text>
              )}
            </g>
          );
        })}

        {activePoint && (
          <g
            transform={`translate(${Math.min(width - 96, Math.max(padLeft, activePoint.x - 40))}, ${Math.max(4, activePoint.y - 26)})`}
          >
            <rect width="84" height="20" rx="6" fill="#13233a" />
            <text
              x="42"
              y="13.5"
              textAnchor="middle"
              className="fill-white text-[10px] font-semibold"
            >
              {formatShortDate(activePoint.pt.date)}: {activePoint.pt.total}
            </text>
          </g>
        )}
      </svg>
    </div>
  );
}

export function AdminConsolePage() {
  const { user: currentAdmin } = useAuth();
  const [searchParams] = useSearchParams();
  const rawTab = searchParams.get("tab");
  const activeTab: AdminTab =
    rawTab === "users" || rawTab === "logs" ? rawTab : "overview";

  const [stats, setStats] = useState<AdminStatsResponse | null>(null);
  const [usersData, setUsersData] = useState<AdminUsersResponse | null>(null);
  const [logsData, setLogsData] = useState<AdminAuditLogsResponse | null>(null);

  const [userSearch, setUserSearch] = useState("");
  const [userStatusFilter, setUserStatusFilter] = useState<
    "all" | "active" | "suspended"
  >("all");
  const [userPage, setUserPage] = useState(1);

  const [logSeverity, setLogSeverity] = useState<"all" | AuditSeverity>("all");
  const [logSearch, setLogSearch] = useState("");
  const [logPage, setLogPage] = useState(1);

  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [statusTarget, setStatusTarget] = useState<{
    user: AdminUserItem;
    nextSuspended: boolean;
  } | null>(null);
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);

  const loadStats = useCallback(async () => {
    const res = await getAdminStats();
    setStats(res);
  }, []);

  const loadUsers = useCallback(
    async (opts?: { limit?: number }) => {
      const res = await listAdminUsers({
        search: activeTab === "users" ? userSearch : "",
        status: activeTab === "users" ? userStatusFilter : "all",
        page: activeTab === "users" ? userPage : 1,
        limit: opts?.limit ?? (activeTab === "users" ? 10 : 5),
      });
      setUsersData(res);
    },
    [activeTab, userSearch, userStatusFilter, userPage],
  );

  const loadLogs = useCallback(
    async (opts?: { limit?: number }) => {
      const res = await listAdminAuditLogs({
        severity: activeTab === "logs" ? logSeverity : "all",
        search: activeTab === "logs" ? logSearch : "",
        page: activeTab === "logs" ? logPage : 1,
        limit: opts?.limit ?? (activeTab === "logs" ? 10 : 5),
      });
      setLogsData(res);
    },
    [activeTab, logSeverity, logSearch, logPage],
  );

  const refreshAll = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      await Promise.all([loadStats(), loadUsers(), loadLogs()]);
    } catch (err) {
      setErrorMessage(
        err instanceof ApiError
          ? err.message
          : "Gagal memuat data konsol Blind Security Admin.",
      );
    } finally {
      setIsLoading(false);
    }
  }, [loadStats, loadUsers, loadLogs]);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  const handleConfirmUserStatus = async () => {
    if (!statusTarget) return;
    setIsUpdatingStatus(true);
    setErrorMessage(null);
    try {
      await updateAdminUserStatus(
        statusTarget.user.id,
        statusTarget.nextSuspended,
      );
      setStatusTarget(null);
      await refreshAll();
    } catch (err) {
      setErrorMessage(
        err instanceof ApiError
          ? err.message
          : "Gagal memperbarui status akun.",
      );
      setStatusTarget(null);
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  const summary = stats?.summary;
  const ratio = stats?.mode_ratio;
  const series = stats?.daily_series ?? [];
  const dateRangeLabel =
    series.length >= 2
      ? `${formatShortDate(series[0].date)} - ${formatShortDate(series[series.length - 1].date)}`
      : "14 Hari Terakhir";

  return (
    <div className="min-h-dvh bg-[var(--bg-paper)] text-[var(--ink-primary)] flex flex-col">
      <AppNavbar />

      <main className="flex-1 max-w-[1280px] mx-auto w-full px-4 sm:px-6 py-6 sm:py-8 flex flex-col gap-6">
        {errorMessage && (
          <div
            role="alert"
            className="bg-[var(--sem-red-tint)] border border-[var(--sem-red)]/30 rounded-[12px] px-4 py-3 text-[13px] text-[var(--sem-red)]"
          >
            {errorMessage}
          </div>
        )}

        {activeTab === "overview" && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h1 className="font-serif text-[26px] sm:text-[28px] leading-[34px] text-[var(--ink-primary)]">
                Ringkasan Keamanan
              </h1>
              <Button
                variant="secondary"
                disabled={isLoading}
                onClick={() => void refreshAll()}
              >
                <RefreshCw className="w-4 h-4" aria-hidden="true" />
                <span>Muat Ulang</span>
              </Button>
            </div>

            {/* 4 KPI Cards (Figma 38:406) */}
            <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[18px] p-5 flex flex-col gap-2">
                <span className="font-sans text-[12px] font-medium text-[var(--ink-secondary)]">
                  Proteksi 14 Hari
                </span>
                <span className="font-serif text-[34px] leading-none text-[var(--ink-primary)]">
                  {summary?.total_distributions ?? 0}
                </span>
                <span className="font-sans text-[12px] text-[var(--ink-muted)]">
                  Dokumen diproses
                </span>
              </div>

              <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[18px] p-5 flex flex-col gap-2">
                <span className="font-sans text-[12px] font-medium text-[var(--ink-secondary)]">
                  Mode Tanpa Simpan
                </span>
                <span className="font-serif text-[34px] leading-none text-[var(--sem-green)]">
                  {Math.round(ratio?.zero_retention_pct ?? 0)}%
                </span>
                <span className="font-sans text-[12px] text-[var(--ink-muted)]">
                  {summary?.zero_retention_count ?? 0} dari{" "}
                  {summary?.total_distributions ?? 0} ekspor bersih
                </span>
              </div>

              <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[18px] p-5 flex flex-col gap-2">
                <span className="font-sans text-[12px] font-medium text-[var(--ink-secondary)]">
                  Tautan Aktif
                </span>
                <span className="font-serif text-[34px] leading-none text-[var(--sem-blue)]">
                  {summary?.active_links ?? 0}
                </span>
                <span className="font-sans text-[12px] text-[var(--ink-muted)]">
                  {summary?.locked_links ?? 0} terkunci,{" "}
                  {summary?.revoked_links ?? 0} dicabut
                </span>
              </div>

              <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[18px] p-5 flex flex-col gap-2">
                <span className="font-sans text-[12px] font-medium text-[var(--ink-secondary)]">
                  Percobaan PIN Gagal
                </span>
                <span className="font-serif text-[34px] leading-none text-[var(--sem-red)]">
                  {summary?.failed_pin_events ?? 0}
                </span>
                <span className="font-sans text-[12px] text-[var(--ink-muted)]">
                  {summary?.blocked_admin_attempts ?? 0} akses berkas admin diblokir
                </span>
              </div>
            </section>

            {/* Trend Chart + Storage Ratio */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              <div className="lg:col-span-8 bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[20px] p-5 sm:p-6 flex flex-col gap-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-sans font-semibold text-[15px] text-[var(--ink-primary)]">
                    Tren Proteksi Harian
                  </h2>
                  <span className="font-sans text-[12px] text-[var(--ink-muted)]">
                    {dateRangeLabel}
                  </span>
                </div>
                <DailyTrendChart series={series} />
              </div>

              <div className="lg:col-span-4 bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[20px] p-5 sm:p-6 flex flex-col gap-4">
                <h2 className="font-sans font-semibold text-[15px] text-[var(--ink-primary)]">
                  Rasio Penyimpanan
                </h2>

                <div className="h-3 rounded-full overflow-hidden flex gap-1 bg-[var(--bg-muted)]">
                  <div
                    style={{ width: `${ratio?.zero_retention_pct ?? 0}%` }}
                    className="h-full bg-[var(--sem-green)] rounded-full transition-all"
                  />
                  <div
                    style={{ width: `${ratio?.vault_pct ?? 0}%` }}
                    className="h-full bg-[var(--sem-blue)] rounded-full transition-all"
                  />
                </div>

                <div className="flex flex-col gap-2.5 text-[13px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 text-[var(--ink-secondary)]">
                      <span className="w-2 h-2 rounded-full bg-[var(--sem-green)]" aria-hidden="true" />
                      <span>Tanpa Simpan (Langsung Hapus)</span>
                    </span>
                    <span className="font-semibold text-[var(--ink-primary)]">
                      {summary?.zero_retention_count ?? 0} (
                      {Math.round(ratio?.zero_retention_pct ?? 0)}%)
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 text-[var(--ink-secondary)]">
                      <span className="w-2 h-2 rounded-full bg-[var(--sem-blue)]" aria-hidden="true" />
                      <span>Tautan Terkendali (Terenkripsi)</span>
                    </span>
                    <span className="font-semibold text-[var(--ink-primary)]">
                      {summary?.vault_count ?? 0} (
                      {Math.round(ratio?.vault_pct ?? 0)}%)
                    </span>
                  </div>
                </div>
              </div>
            </section>

            {/* Bottom Row: Account Preview + Security Audit Preview */}
            <section className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
              <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[20px] p-5 sm:p-6 flex flex-col gap-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-sans font-semibold text-[15px] text-[var(--ink-primary)]">
                    Manajemen Akun Pengguna
                  </h2>
                  <Link
                    to="/admin?tab=users"
                    className="font-sans text-[12px] font-semibold text-[var(--sem-purple)] hover:underline"
                  >
                    Lihat Semua
                  </Link>
                </div>

                <div className="flex flex-col gap-2.5">
                  {(usersData?.items ?? []).slice(0, 5).map((u) => {
                    const isSelf = u.id === currentAdmin?.id;
                    return (
                      <div
                        key={u.id}
                        className="bg-[var(--bg-paper)] border border-[var(--border-hairline)] rounded-[12px] px-4 py-3 flex flex-wrap items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="font-sans text-[13px] font-semibold text-[var(--ink-primary)] truncate">
                            {u.full_name}
                          </p>
                          <p className="font-sans text-[12px] text-[var(--ink-muted)] truncate">
                            {u.email} · {u.distribution_count} pengiriman
                          </p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {u.is_suspended && (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] bg-[var(--sem-red-tint)] text-[var(--sem-red)] text-[12px] font-medium">
                              <span className="w-[6px] h-[6px] rounded-full bg-[var(--sem-red)]" aria-hidden="true" />
                              <span>Ditangguhkan</span>
                            </span>
                          )}
                          {!isSelf && (
                            <button
                              type="button"
                              onClick={() =>
                                setStatusTarget({
                                  user: u,
                                  nextSuspended: !u.is_suspended,
                                })
                              }
                              className={`min-h-[34px] px-3 rounded-[8px] border font-sans text-[12px] font-semibold transition-colors ${
                                u.is_suspended
                                  ? "bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--ink-primary)] hover:bg-[var(--bg-muted)]"
                                  : "bg-[var(--bg-surface)] border-[var(--sem-red)]/35 text-[var(--sem-red)] hover:bg-[var(--sem-red-tint)]"
                              }`}
                            >
                              {u.is_suspended ? "Aktifkan" : "Tangguhkan"}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[20px] p-5 sm:p-6 flex flex-col gap-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-sans font-semibold text-[15px] text-[var(--ink-primary)]">
                    Log Keamanan Sistem
                  </h2>
                  <Link
                    to="/admin?tab=logs"
                    className="font-sans text-[12px] font-semibold text-[var(--sem-purple)] hover:underline"
                  >
                    Lihat Semua
                  </Link>
                </div>

                <div className="flex flex-col gap-2.5">
                  {(logsData?.items ?? []).slice(0, 5).map((log) => {
                    const badge = severityBadge(log.severity);
                    return (
                      <div
                        key={log.id}
                        className="bg-[var(--bg-paper)] border border-[var(--border-hairline)] rounded-[12px] px-4 py-3 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            className={`shrink-0 px-2.5 py-0.5 rounded-[6px] font-sans text-[11px] font-semibold ${badge.bg} ${badge.text}`}
                          >
                            {badge.label}
                          </span>
                          <span className="font-sans text-[13px] text-[var(--ink-primary)] truncate">
                            {log.summary_text}
                          </span>
                        </div>
                        <span className="font-sans text-[11px] text-[var(--ink-muted)] shrink-0">
                          {formatWIB(log.created_at)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>
          </>
        )}

        {activeTab === "users" && (
          <>
            <h1 className="font-serif text-[26px] sm:text-[28px] leading-[34px] text-[var(--ink-primary)]">
              Manajemen Akun Pengguna
            </h1>

            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="flex flex-wrap gap-4">
                <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[16px] px-5 py-4 min-w-[180px] flex flex-col gap-1">
                  <span className="font-sans text-[12px] text-[var(--ink-secondary)]">
                    Total Akun Terdaftar
                  </span>
                  <span className="font-serif text-[30px] leading-none text-[var(--ink-primary)]">
                    {summary?.total_users ?? 0}
                  </span>
                  <span className="font-sans text-[11px] text-[var(--ink-muted)]">
                    {summary?.active_users ?? 0} aktif,{" "}
                    {summary?.suspended_users ?? 0} ditangguhkan
                  </span>
                </div>

                <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[16px] px-5 py-4 min-w-[180px] flex flex-col gap-1">
                  <span className="font-sans text-[12px] text-[var(--ink-secondary)]">
                    Total Pengiriman (14 Hari)
                  </span>
                  <span className="font-serif text-[30px] leading-none text-[var(--sem-blue)]">
                    {summary?.total_distributions ?? 0}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search
                    className="w-4 h-4 text-[var(--ink-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    aria-label="Cari nama atau email"
                    value={userSearch}
                    onChange={(e) => {
                      setUserSearch(e.target.value);
                      setUserPage(1);
                    }}
                    placeholder="Cari nama atau email..."
                    className="h-[40px] w-[220px] pl-9 pr-3 rounded-[10px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[13px] text-[var(--ink-primary)] focus:border-[var(--sem-purple)] focus:outline-none"
                  />
                </div>

                {(
                  [
                    { id: "all", label: `Semua (${summary?.total_users ?? 0})` },
                    { id: "active", label: `Aktif (${summary?.active_users ?? 0})` },
                    {
                      id: "suspended",
                      label: `Ditangguhkan (${summary?.suspended_users ?? 0})`,
                    },
                  ] as const
                ).map((f) => {
                  const active = userStatusFilter === f.id;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        setUserStatusFilter(f.id);
                        setUserPage(1);
                      }}
                      className={`min-h-[38px] px-3.5 rounded-full font-sans text-[12px] border transition-colors ${
                        active
                          ? "bg-[var(--brand-navy)] text-white border-[var(--brand-navy)] font-semibold"
                          : "bg-[var(--bg-surface)] text-[var(--ink-secondary)] border-[var(--border-hairline)] hover:text-[var(--ink-primary)]"
                      }`}
                    >
                      {f.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <section className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[20px] p-5 sm:p-6 flex flex-col gap-3">
              {(usersData?.items ?? []).length === 0 ? (
                <p className="py-8 text-center text-[14px] text-[var(--ink-muted)]">
                  Tidak ada akun yang cocok dengan filter.
                </p>
              ) : (
                <div className="flex flex-col gap-2.5">
                  {(usersData?.items ?? []).map((u) => {
                    const isSelf = u.id === currentAdmin?.id;
                    return (
                      <div
                        key={u.id}
                        className="bg-[var(--bg-paper)] border border-[var(--border-hairline)] rounded-[12px] px-4 py-3.5 grid grid-cols-1 md:grid-cols-12 items-center gap-3"
                      >
                        <div className="md:col-span-4 min-w-0">
                          <p className="font-sans text-[14px] font-semibold text-[var(--ink-primary)] truncate">
                            {u.full_name}
                          </p>
                          <p className="font-sans text-[12px] text-[var(--ink-muted)] truncate">
                            {u.email}
                          </p>
                        </div>
                        <div className="md:col-span-2 font-sans text-[13px] text-[var(--ink-secondary)]">
                          {u.role === "security_admin" ? "Admin" : "Pemilik"}
                        </div>
                        <div className="md:col-span-2 font-sans text-[13px] font-semibold text-[var(--ink-primary)]">
                          {u.distribution_count} pengiriman
                        </div>
                        <div className="md:col-span-2">
                          <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] text-[12px] font-medium ${
                              u.is_suspended
                                ? "bg-[var(--sem-red-tint)] text-[var(--sem-red)]"
                                : "bg-[var(--sem-blue-tint)] text-[var(--sem-blue)]"
                            }`}
                          >
                            <span
                              className={`w-[6px] h-[6px] rounded-full ${
                                u.is_suspended
                                  ? "bg-[var(--sem-red)]"
                                  : "bg-[var(--sem-blue)]"
                              }`}
                              aria-hidden="true"
                            />
                            <span>{u.is_suspended ? "Ditangguhkan" : "Aktif"}</span>
                          </span>
                        </div>
                        <div className="md:col-span-2 flex md:justify-end">
                          {isSelf ? (
                            <span className="font-sans text-[12px] text-[var(--ink-muted)]">
                              Akun Aktif
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                setStatusTarget({
                                  user: u,
                                  nextSuspended: !u.is_suspended,
                                })
                              }
                              className={`min-h-[36px] px-3.5 rounded-[8px] border font-sans text-[12px] font-semibold transition-colors ${
                                u.is_suspended
                                  ? "bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--ink-primary)] hover:bg-[var(--bg-muted)]"
                                  : "bg-[var(--bg-surface)] border-[var(--sem-red)]/35 text-[var(--sem-red)] hover:bg-[var(--sem-red-tint)]"
                              }`}
                            >
                              {u.is_suspended ? "Aktifkan" : "Tangguhkan"}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {usersData && usersData.pagination.total_pages > 1 && (
                <div className="pt-3 border-t border-[var(--border-hairline)] flex items-center justify-between text-[12px] text-[var(--ink-muted)]">
                  <span>
                    Halaman {usersData.pagination.page} dari{" "}
                    {usersData.pagination.total_pages} ({usersData.pagination.total} akun)
                  </span>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="secondary"
                      disabled={userPage <= 1}
                      onClick={() => setUserPage((p) => Math.max(1, p - 1))}
                      className="min-h-[34px] px-3 text-[12px]"
                    >
                      Sebelumnya
                    </Button>
                    <Button
                      variant="secondary"
                      disabled={userPage >= usersData.pagination.total_pages}
                      onClick={() => setUserPage((p) => p + 1)}
                      className="min-h-[34px] px-3 text-[12px]"
                    >
                      Berikutnya
                    </Button>
                  </div>
                </div>
              )}
            </section>
          </>
        )}

        {activeTab === "logs" && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h1 className="font-serif text-[26px] sm:text-[28px] leading-[34px] text-[var(--ink-primary)]">
                Log Keamanan Sistem
              </h1>
              <Button
                variant="secondary"
                disabled={isLoading}
                onClick={() => void refreshAll()}
              >
                <RefreshCw className="w-4 h-4" aria-hidden="true" />
                <span>Muat Ulang Log</span>
              </Button>
            </div>

            <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[16px] p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    {
                      id: "all",
                      label: `Semua (${logsData?.severity_counts.all ?? 0})`,
                      activeCls: "bg-[var(--brand-navy)] text-white",
                      idleCls: "bg-[var(--bg-paper)] text-[var(--ink-secondary)]",
                    },
                    {
                      id: "blocked",
                      label: `Diblokir (${logsData?.severity_counts.blocked ?? 0})`,
                      activeCls: "bg-[var(--sem-purple)] text-white",
                      idleCls: "bg-[var(--sem-purple-tint)] text-[var(--sem-purple)]",
                    },
                    {
                      id: "critical",
                      label: `Kritis (${logsData?.severity_counts.critical ?? 0})`,
                      activeCls: "bg-[var(--sem-red)] text-white",
                      idleCls: "bg-[var(--sem-red-tint)] text-[var(--sem-red)]",
                    },
                    {
                      id: "warning",
                      label: `Peringatan (${logsData?.severity_counts.warning ?? 0})`,
                      activeCls: "bg-[var(--brand-navy)] text-white",
                      idleCls: "bg-[var(--bg-muted)] text-[var(--ink-primary)]",
                    },
                    {
                      id: "info",
                      label: `Info (${logsData?.severity_counts.info ?? 0})`,
                      activeCls: "bg-[var(--sem-blue)] text-white",
                      idleCls: "bg-[var(--sem-blue-tint)] text-[var(--sem-blue)]",
                    },
                  ] as const
                ).map((pill) => {
                  const active = logSeverity === pill.id;
                  return (
                    <button
                      key={pill.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        setLogSeverity(pill.id);
                        setLogPage(1);
                      }}
                      className={`min-h-[34px] px-3.5 rounded-full font-sans text-[12px] font-semibold transition-colors ${
                        active ? pill.activeCls : pill.idleCls
                      }`}
                    >
                      {pill.label}
                    </button>
                  );
                })}
              </div>

              <div className="relative">
                <Search
                  className="w-4 h-4 text-[var(--ink-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  aria-label="Cari email atau kode lacak"
                  value={logSearch}
                  onChange={(e) => {
                    setLogSearch(e.target.value);
                    setLogPage(1);
                  }}
                  placeholder="Cari email atau kode lacak..."
                  className="h-[38px] w-[220px] pl-9 pr-3 rounded-[10px] bg-[var(--bg-paper)] border border-[var(--border-hairline)] text-[13px] text-[var(--ink-primary)] focus:border-[var(--sem-purple)] focus:outline-none"
                />
              </div>
            </div>

            <section className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[20px] p-5 sm:p-6 flex flex-col gap-3">
              {(logsData?.items ?? []).length === 0 ? (
                <p className="py-8 text-center text-[14px] text-[var(--ink-muted)]">
                  Tidak ada log keamanan yang cocok.
                </p>
              ) : (
                <div className="flex flex-col gap-2.5">
                  {(logsData?.items ?? []).map((log) => {
                    const badge = severityBadge(log.severity);
                    return (
                      <div
                        key={log.id}
                        className="bg-[var(--bg-paper)] border border-[var(--border-hairline)] rounded-[12px] px-4 py-3.5 flex flex-wrap items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            className={`shrink-0 px-2.5 py-0.5 rounded-[6px] font-sans text-[11px] font-semibold ${badge.bg} ${badge.text}`}
                          >
                            {badge.label}
                          </span>
                          <div className="min-w-0">
                            <p className="font-sans text-[13px] font-medium text-[var(--ink-primary)]">
                              {log.summary_text}
                            </p>
                            <p className="font-mono text-[11px] text-[var(--ink-muted)] mt-0.5">
                              {log.action} · IP {log.ip_masked}
                            </p>
                          </div>
                        </div>
                        <span className="font-sans text-[12px] text-[var(--ink-muted)] shrink-0">
                          {formatWIB(log.created_at)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}

              {logsData && logsData.pagination.total_pages > 1 && (
                <div className="pt-3 border-t border-[var(--border-hairline)] flex items-center justify-between text-[12px] text-[var(--ink-muted)]">
                  <span>
                    Halaman {logsData.pagination.page} dari{" "}
                    {logsData.pagination.total_pages} ({logsData.pagination.total} log)
                  </span>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="secondary"
                      disabled={logPage <= 1}
                      onClick={() => setLogPage((p) => Math.max(1, p - 1))}
                      className="min-h-[34px] px-3 text-[12px]"
                    >
                      Sebelumnya
                    </Button>
                    <Button
                      variant="secondary"
                      disabled={logPage >= logsData.pagination.total_pages}
                      onClick={() => setLogPage((p) => p + 1)}
                      className="min-h-[34px] px-3 text-[12px]"
                    >
                      Berikutnya
                    </Button>
                  </div>
                </div>
              )}
            </section>
          </>
        )}
      </main>

      <ConfirmDialog
        open={statusTarget !== null}
        title={
          statusTarget?.nextSuspended
            ? "Tangguhkan akun pengguna ini?"
            : "Aktifkan kembali akun ini?"
        }
        description={
          statusTarget
            ? statusTarget.nextSuspended
              ? `Akun ${statusTarget.user.email} akan langsung ditangguhkan dan seluruh sesi aktifnya akan dicabut.`
              : `Akun ${statusTarget.user.email} akan diaktifkan kembali sehingga dapat masuk ke TandaJaga.`
            : ""
        }
        confirmLabel={
          isUpdatingStatus
            ? "Memproses..."
            : statusTarget?.nextSuspended
              ? "Ya, Tangguhkan"
              : "Ya, Aktifkan"
        }
        tone={statusTarget?.nextSuspended ? "danger" : "default"}
        isLoading={isUpdatingStatus}
        onConfirm={() => void handleConfirmUserStatus()}
        onCancel={() => setStatusTarget(null)}
      />
    </div>
  );
}

