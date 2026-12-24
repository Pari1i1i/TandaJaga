import { useCallback, useEffect, useState, type FormEvent } from "react";
import { AlertCircle } from "lucide-react";
import { useParams } from "react-router-dom";
import mascotJagaIdle from "../assets/figma/mascot-jaga-idle.svg";
import mascotJagaLocked from "../assets/figma/mascot-jaga-locked.svg";
import mascotJagaSafe from "../assets/figma/mascot-jaga-safe.svg";
import { BrandLogo } from "../components/BrandLogo";
import { Button } from "../components/Button";
import { ApiError } from "../lib/api";
import { getShareMeta, ShareUnlockError, unlockShare } from "../lib/sharesApi";
import type {
  ShareLinkStatus,
  ShareMetaResponse,
  UnlockShareResponse,
} from "../types/shares";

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

function blockedCardContent(
  status: Exclude<ShareLinkStatus, "active">,
  meta: ShareMetaResponse,
): {
  mascot: string;
  badgeBg: string;
  badgeDot: string;
  badgeText: string;
  badgeLabel: string;
  title: string;
  description: string;
} {
  switch (status) {
    case "locked":
      return {
        mascot: mascotJagaLocked,
        badgeBg: "bg-[var(--sem-red-tint)]",
        badgeDot: "bg-[var(--sem-red)]",
        badgeText: "text-[var(--sem-red)]",
        badgeLabel: "Terkunci",
        title: "Tautan Dikunci Otomatis",
        description: `${meta.max_pin_attempts || 3}x salah PIN. Hubungi pemilik untuk tautan baru.`,
      };
    case "revoked":
      return {
        mascot: mascotJagaLocked,
        badgeBg: "bg-[var(--sem-red-tint)]",
        badgeDot: "bg-[var(--sem-red)]",
        badgeText: "text-[var(--sem-red)]",
        badgeLabel: "Dicabut",
        title: "Akses Telah Dicabut Pemilik",
        description: "Tautan dinonaktifkan oleh pemilik dokumen.",
      };
    case "expired":
      return {
        mascot: mascotJagaIdle,
        badgeBg: "bg-[var(--bg-muted)]",
        badgeDot: "bg-[var(--ink-muted)]",
        badgeText: "text-[var(--ink-secondary)]",
        badgeLabel: "Kedaluwarsa",
        title: "Masa Berlaku Tautan Habis",
        description: `Berakhir pada ${formatWIB(meta.expires_at)}.`,
      };
    default:
      return {
        mascot: mascotJagaIdle,
        badgeBg: "bg-[var(--bg-muted)]",
        badgeDot: "bg-[var(--ink-muted)]",
        badgeText: "text-[var(--ink-secondary)]",
        badgeLabel: "Kuota Habis",
        title: "Batas Pembukaan Tercapai",
        description: `Sudah mencapai batas ${meta.max_views}x pembukaan.`,
      };
  }
}

export function GuestViewerPage() {
  const { token = "" } = useParams();

  const [meta, setMeta] = useState<ShareMetaResponse | null>(null);
  const [isLoadingMeta, setIsLoadingMeta] = useState(true);
  const [notFoundError, setNotFoundError] = useState<string | null>(null);

  const [pin, setPin] = useState("");
  const [isUnlocking, setIsUnlocking] = useState(false);
  const [unlockError, setUnlockError] = useState<string | null>(null);
  const [unlocked, setUnlocked] = useState<UnlockShareResponse | null>(null);

  const loadMeta = useCallback(async () => {
    if (!token) {
      setNotFoundError("Tautan dokumen tidak valid.");
      setIsLoadingMeta(false);
      return;
    }
    setIsLoadingMeta(true);
    setNotFoundError(null);
    try {
      const res = await getShareMeta(token);
      setMeta(res);
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        setNotFoundError("Tautan dokumen tidak ditemukan atau alamat tidak valid.");
      } else if (err instanceof ApiError) {
        setNotFoundError(err.message);
      } else {
        setNotFoundError("Gagal memuat informasi tautan. Silakan muat ulang halaman.");
      }
    } finally {
      setIsLoadingMeta(false);
    }
  }, [token]);

  useEffect(() => {
    void loadMeta();
  }, [loadMeta]);

  const handleUnlock = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!meta) return;
    setUnlockError(null);

    const cleanPin = pin.trim();
    if (meta.requires_pin && cleanPin.length < 4) {
      setUnlockError("Masukkan PIN akses minimal 4 digit angka.");
      return;
    }

    setIsUnlocking(true);
    try {
      const res = await unlockShare(token, {
        human_confirmed: true,
        pin: meta.requires_pin ? cleanPin : undefined,
      });
      setUnlocked(res);
      setPin("");
    } catch (err) {
      if (err instanceof ShareUnlockError) {
        if (err.linkStatus && err.linkStatus !== "active") {
          setMeta((prev) =>
            prev
              ? { ...prev, status: err.linkStatus!, can_unlock: false }
              : prev,
          );
          setUnlockError(null);
        } else {
          setUnlockError(err.message);
        }
      } else if (err instanceof ApiError) {
        setUnlockError(err.message);
      } else {
        setUnlockError("Gagal membuka dokumen. Silakan coba lagi.");
      }
    } finally {
      setIsUnlocking(false);
    }
  };

  const handleCloseView = () => {
    setUnlocked(null);
    void loadMeta();
  };

  return (
    <div className="min-h-dvh bg-[var(--bg-paper)] text-[var(--ink-primary)] flex flex-col">
      {/* Public Top Bar (Figma 37:406) */}
      <header className="h-[64px] bg-[var(--bg-surface)] border-b border-[var(--border-hairline)]">
        <div className="max-w-[1280px] mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-4">
          <BrandLogo to="/" />
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--sem-green-tint)] text-[var(--sem-green)] font-sans text-[12px] font-semibold">
            <span
              className="w-[6px] h-[6px] rounded-full bg-[var(--sem-green)]"
              aria-hidden="true"
            />
            <span>Tautan Terkendali</span>
          </span>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-8 sm:py-12">
        {isLoadingMeta ? (
          <div className="w-full max-w-[440px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[20px] p-8 text-center font-sans text-[14px] text-[var(--ink-secondary)]">
            Memeriksa status tautan dokumen...
          </div>
        ) : notFoundError || !meta ? (
          <section className="w-full max-w-[440px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[20px] shadow-[var(--shadow-popover)] p-7 sm:p-8 flex flex-col items-center text-center gap-4">
            <img
              src={mascotJagaLocked}
              alt=""
              aria-hidden="true"
              width={64}
              height={64}
              className="w-16 h-16 block"
            />
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] bg-[var(--sem-red-tint)] text-[var(--sem-red)] font-sans text-[12px] font-medium">
              <span className="w-[7px] h-[7px] rounded-full bg-[var(--sem-red)]" aria-hidden="true" />
              <span>Tidak Ditemukan</span>
            </span>
            <h1 className="font-serif text-[24px] leading-[30px] text-[var(--ink-primary)]">
              Tautan Tidak Valid
            </h1>
            <p className="font-sans text-[14px] leading-[22px] text-[var(--ink-secondary)]">
              {notFoundError || "Tautan dokumen tidak ditemukan."}
            </p>
          </section>
        ) : unlocked ? (
          /* Unlocked Protected Document View (Figma 37:406 right card) */
          <section className="w-full max-w-[780px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[20px] shadow-[var(--shadow-popover)] p-5 sm:p-6 flex flex-col gap-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h1 className="font-sans font-semibold text-[18px] leading-[24px] text-[var(--ink-primary)]">
                  {unlocked.purpose}
                </h1>
                <p className="font-sans text-[13px] text-[var(--ink-secondary)] mt-0.5">
                  Dikirim oleh {meta.sender_name} untuk {unlocked.recipient_name}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-3 py-1 rounded-full bg-[var(--sem-purple-tint)] border border-[var(--sem-purple)] font-mono text-[12px] font-semibold text-[var(--sem-purple)]">
                  {unlocked.tracking_id}
                </span>
                <span className="px-3 py-1 rounded-full bg-[var(--sem-blue-tint)] font-sans text-[12px] font-semibold text-[var(--sem-blue)]">
                  Sisa {unlocked.remaining_views}/{unlocked.max_views} buka
                </span>
              </div>
            </div>

            <div className="bg-[var(--bg-paper)] border border-[var(--border-hairline)] rounded-[14px] p-4 flex items-center justify-center overflow-hidden">
              <img
                src={unlocked.view_url}
                alt={`Dokumen terlindungi untuk ${unlocked.recipient_name}`}
                draggable={false}
                onContextMenu={(e) => e.preventDefault()}
                className="max-w-full max-h-[68vh] w-auto h-auto rounded-[10px] select-none block"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="font-sans text-[12px] text-[var(--ink-muted)]">
                Dibuka pada {formatWIB(unlocked.viewed_at)} · Berlaku s.d.{" "}
                {formatWIB(meta.expires_at)}
              </p>
              <Button variant="secondary" onClick={handleCloseView}>
                Tutup Tampilan
              </Button>
            </div>
          </section>
        ) : meta.status !== "active" ? (
          /* Inactive / Blocked State (Figma 37:515) */
          (() => {
            const blocked = blockedCardContent(meta.status, meta);
            return (
              <section className="w-full max-w-[440px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[20px] shadow-[var(--shadow-popover)] p-7 sm:p-8 flex flex-col items-center text-center gap-4">
                <img
                  src={blocked.mascot}
                  alt=""
                  aria-hidden="true"
                  width={64}
                  height={64}
                  className="w-16 h-16 block"
                />
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] font-sans text-[12px] font-medium ${blocked.badgeBg} ${blocked.badgeText}`}
                >
                  <span
                    className={`w-[7px] h-[7px] rounded-full ${blocked.badgeDot}`}
                    aria-hidden="true"
                  />
                  <span>{blocked.badgeLabel}</span>
                </span>
                <h1 className="font-serif text-[24px] leading-[30px] text-[var(--ink-primary)]">
                  {blocked.title}
                </h1>
                <p className="font-sans text-[14px] leading-[22px] text-[var(--ink-secondary)]">
                  {blocked.description}
                </p>
              </section>
            );
          })()
        ) : (
          /* Active Anti-Bot Gate (Figma 37:406 left card) */
          <form
            onSubmit={(e) => void handleUnlock(e)}
            noValidate
            className="w-full max-w-[440px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[20px] shadow-[var(--shadow-popover)] p-6 sm:p-7 flex flex-col gap-5"
          >
            <div className="flex flex-col items-center text-center gap-2.5">
              <img
                src={mascotJagaSafe}
                alt=""
                aria-hidden="true"
                width={64}
                height={64}
                className="w-16 h-16 block"
              />
              <h1 className="font-serif text-[24px] leading-[30px] text-[var(--ink-primary)]">
                Dokumen Terlindungi Siap Dibuka
              </h1>
              <p className="font-sans text-[13px] text-[var(--ink-secondary)]">
                {meta.sender_name} · {meta.purpose}
              </p>
            </div>

            <div className="bg-[var(--bg-paper)] border border-[var(--border-hairline)] rounded-[12px] p-4 flex flex-col gap-2.5 text-[13px]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--ink-secondary)]">Status Tautan</span>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-[6px] bg-[var(--sem-blue-tint)] text-[var(--sem-blue)] font-medium text-[12px]">
                  <span className="w-[6px] h-[6px] rounded-full bg-[var(--sem-blue)]" aria-hidden="true" />
                  <span>Aktif</span>
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--ink-secondary)]">Sisa Kuota Buka</span>
                <span className="font-semibold text-[var(--ink-primary)]">
                  {meta.remaining_views} dari {meta.max_views} kali
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--ink-secondary)]">Berlaku Sampai</span>
                <span className="font-semibold text-[var(--ink-primary)]">
                  {formatWIB(meta.expires_at)}
                </span>
              </div>
            </div>

            {meta.requires_pin && (
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="guest-pin"
                  className="font-sans text-[13px] font-semibold text-[var(--ink-primary)]"
                >
                  PIN Akses
                </label>
                <input
                  id="guest-pin"
                  type="password"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={8}
                  value={pin}
                  onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
                  placeholder="Masukkan PIN 4 sampai 8 digit"
                  className="min-h-[48px] w-full rounded-[12px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] px-4 text-center font-mono text-[18px] tracking-[0.25em] text-[var(--ink-primary)] placeholder:font-sans placeholder:text-[14px] placeholder:tracking-normal placeholder:text-[var(--ink-muted)]/70 focus:border-[var(--brand-navy)] focus:border-2 focus:outline-none"
                />
              </div>
            )}

            {unlockError && (
              <div
                role="alert"
                className="bg-[var(--sem-red-tint)] border border-[var(--sem-red)]/30 rounded-[10px] px-3.5 py-2.5 flex items-start gap-2 text-[13px] text-[var(--sem-red)]"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{unlockError}</span>
              </div>
            )}

            <Button
              type="submit"
              variant="primary"
              disabled={isUnlocking}
              className="w-full min-h-[46px]"
            >
              {isUnlocking ? "Membuka Dokumen..." : "Buka Dokumen"}
            </Button>
          </form>
        )}
      </main>
    </div>
  );
}

