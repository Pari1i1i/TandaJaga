import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { BrandLogo } from "../components/BrandLogo";
import { Button } from "../components/Button";
import { useAuth } from "../context/AuthContext";

interface WorkspacePlaceholderPageProps {
  title: string;
  description: string;
  nextPhase: string;
}

const OWNER_NAV = [
  { to: "/studio", label: "Protection Studio" },
  { to: "/dashboard", label: "Dashboard" },
  { to: "/tracer", label: "Leak Tracer" },
];

export function WorkspacePlaceholderPage({
  title,
  description,
  nextPhase,
}: WorkspacePlaceholderPageProps) {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const isAdmin = user?.role === "security_admin";

  const handleLogout = async () => {
    setIsLoggingOut(true);
    try {
      await logout();
      navigate("/login", { replace: true });
    } finally {
      setIsLoggingOut(false);
    }
  };

  return (
    <div className="min-h-dvh bg-[var(--bg-paper)] text-[var(--ink-primary)] flex flex-col">
      <header className="sticky top-0 z-30 bg-[var(--bg-surface)] border-b border-[var(--border-hairline)]">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 min-h-[64px] py-2 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-6">
            <BrandLogo to="/" />
            <nav aria-label="Navigasi ruang kerja" className="flex flex-wrap items-center gap-1">
              {isAdmin ? (
                <Link
                  to="/admin"
                  aria-current="page"
                  className="min-h-[44px] px-3 rounded-[8px] inline-flex items-center gap-2 font-sans text-[14px] font-semibold bg-[var(--sem-purple-tint)] text-[var(--sem-purple)]"
                >
                  <span>Konsol Blind Admin</span>
                </Link>
              ) : (
                OWNER_NAV.map((item) => {
                  const active = location.pathname === item.to;
                  return (
                    <Link
                      key={item.to}
                      to={item.to}
                      aria-current={active ? "page" : undefined}
                      className={`min-h-[44px] px-3 rounded-[8px] inline-flex items-center font-sans text-[14px] transition-colors ${
                        active
                          ? "bg-[var(--bg-muted)] text-[var(--ink-primary)] font-semibold"
                          : "text-[var(--ink-secondary)] font-medium hover:text-[var(--ink-primary)] hover:bg-[var(--bg-paper)]"
                      }`}
                    >
                      {item.label}
                    </Link>
                  );
                })
              )}
            </nav>
          </div>

          <div className="flex items-center gap-3">
            {isAdmin && (
              <span className="px-2.5 py-1 rounded-[6px] bg-[var(--sem-purple-tint)] text-[var(--sem-purple)] font-sans text-[12px] font-semibold">
                Mode Blind Admin
              </span>
            )}
            <span className="hidden sm:inline font-sans text-[14px] font-medium text-[var(--ink-secondary)]">
              {user?.full_name}
            </span>
            <Button
              variant="secondary"
              disabled={isLoggingOut}
              onClick={() => void handleLogout()}
            >
              {isLoggingOut ? "Keluar..." : "Keluar"}
            </Button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-[1280px] mx-auto w-full px-4 sm:px-6 py-10">
        <div className="max-w-[720px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[16px] p-6 sm:p-8 flex flex-col gap-5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-1 rounded-[6px] bg-[var(--bg-muted)] text-[var(--ink-primary)] font-sans text-[12px] font-semibold">
              Segera hadir pada tahap {nextPhase}
            </span>
            <span className="px-2.5 py-1 rounded-[6px] bg-[var(--sem-green-tint)] text-[var(--sem-green)] font-sans text-[12px] font-semibold">
              Sesi terverifikasi
            </span>
          </div>

          <div className="flex flex-col gap-2">
            <h1 className="font-serif text-[28px] leading-[34px] tracking-[-0.01em] text-[var(--ink-primary)]">
              {title}
            </h1>
            <p className="font-sans text-[15px] leading-[24px] text-[var(--ink-secondary)]">
              {description}
            </p>
          </div>

          {user && (
            <dl className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-[var(--border-hairline)]">
              <div>
                <dt className="font-sans text-[12px] font-medium text-[var(--ink-muted)]">
                  Nama Pengguna
                </dt>
                <dd className="font-sans text-[14px] font-semibold text-[var(--ink-primary)] mt-0.5">
                  {user.full_name}
                </dd>
              </div>
              <div>
                <dt className="font-sans text-[12px] font-medium text-[var(--ink-muted)]">
                  Alamat Email
                </dt>
                <dd className="font-mono text-[13px] text-[var(--ink-primary)] mt-0.5 break-all">
                  {user.email}
                </dd>
              </div>
              <div>
                <dt className="font-sans text-[12px] font-medium text-[var(--ink-muted)]">
                  Peran Akses
                </dt>
                <dd className="font-mono text-[13px] text-[var(--ink-primary)] mt-0.5">
                  {user.role}
                </dd>
              </div>
            </dl>
          )}
        </div>
      </main>
    </div>
  );
}

