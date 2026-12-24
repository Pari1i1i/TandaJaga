import { useEffect, useState } from "react";
import { LogOut, Menu, X } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { BrandLogo } from "./BrandLogo";
import { Button } from "./Button";
import { ConfirmDialog } from "./ConfirmDialog";

const OWNER_NAV = [
  { to: "/studio", label: "Protection Studio" },
  { to: "/dashboard", label: "Dashboard" },
  { to: "/tracer", label: "Leak Tracer" },
];

const ADMIN_NAV = [
  { to: "/admin", tab: "overview", label: "Ringkasan" },
  { to: "/admin?tab=users", tab: "users", label: "Manajemen Akun" },
  { to: "/admin?tab=logs", tab: "logs", label: "Log Keamanan" },
];

export function AppNavbar() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmLogoutOpen, setConfirmLogoutOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const isAdmin = user?.role === "security_admin";
  const adminTab =
    new URLSearchParams(location.search).get("tab") || "overview";
  const firstName = user?.full_name?.trim().split(/\s+/)[0] || "Pengguna";
  const initial = firstName.charAt(0).toUpperCase();

  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [menuOpen]);

  const requestLogout = () => {
    setMenuOpen(false);
    setConfirmLogoutOpen(true);
  };

  const handleLogout = async () => {
    setIsLoggingOut(true);
    try {
      await logout();
      setConfirmLogoutOpen(false);
      navigate("/login", { replace: true });
    } finally {
      setIsLoggingOut(false);
    }
  };

  return (
    <header className="sticky top-0 z-30 bg-[var(--bg-surface)] border-b border-[var(--border-hairline)]">
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 h-[64px] lg:h-[72px] flex items-center justify-between gap-4">
        <BrandLogo to="/" />

        <nav
          aria-label="Navigasi ruang kerja"
          className="hidden md:flex items-center gap-7 h-full"
        >
          {isAdmin ? (
            ADMIN_NAV.map((item) => {
              const active =
                location.pathname === "/admin" && adminTab === item.tab;
              return (
                <Link
                  key={item.tab}
                  to={item.to}
                  aria-current={active ? "page" : undefined}
                  className={`h-full inline-flex items-center font-sans text-[14px] transition-colors border-b-2 ${
                    active
                      ? "border-[var(--sem-purple)] text-[var(--sem-purple)] font-semibold"
                      : "border-transparent text-[var(--ink-secondary)] font-medium hover:text-[var(--ink-primary)]"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })
          ) : (
            OWNER_NAV.map((item) => {
              const active = location.pathname === item.to;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  aria-current={active ? "page" : undefined}
                  className={`h-full inline-flex items-center font-sans text-[14px] transition-colors border-b-2 ${
                    active
                      ? "border-[var(--brand-navy)] text-[var(--ink-primary)] font-semibold"
                      : "border-transparent text-[var(--ink-secondary)] font-medium hover:text-[var(--ink-primary)]"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })
          )}
        </nav>

        <div className="hidden md:flex items-center gap-3">
          {isAdmin && (
            <span className="px-2.5 py-1 rounded-[6px] bg-[var(--sem-purple-tint)] text-[var(--sem-purple)] font-sans text-[12px] font-semibold">
              Mode Blind Admin
            </span>
          )}

          <div
            className="min-h-[40px] pl-1.5 pr-3 rounded-[10px] bg-[var(--bg-paper)] border border-[var(--border-hairline)] inline-flex items-center gap-2"
            title={user?.full_name}
          >
            <span
              aria-hidden="true"
              className="w-7 h-7 rounded-[7px] bg-[var(--brand-navy)] text-[var(--ink-inverse)] font-sans text-[12px] font-semibold inline-flex items-center justify-center"
            >
              {initial}
            </span>
            <span className="font-sans text-[13px] font-medium text-[var(--ink-primary)] max-w-[120px] truncate">
              {firstName}
            </span>
          </div>

          <Button
            variant="secondary"
            disabled={isLoggingOut}
            onClick={requestLogout}
            className="px-3.5"
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
            <span>{isLoggingOut ? "Keluar..." : "Keluar"}</span>
          </Button>
        </div>

        <button
          type="button"
          aria-expanded={menuOpen}
          aria-controls="mobile-app-nav"
          onClick={() => setMenuOpen((prev) => !prev)}
          className="md:hidden min-h-[44px] px-3 rounded-[10px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[14px] font-medium text-[var(--ink-primary)] inline-flex items-center gap-2"
        >
          {menuOpen ? (
            <>
              <X className="w-4 h-4" aria-hidden="true" />
              <span>Tutup</span>
            </>
          ) : (
            <>
              <Menu className="w-4 h-4" aria-hidden="true" />
              <span>Menu</span>
            </>
          )}
        </button>
      </div>

      {menuOpen && (
        <div
          id="mobile-app-nav"
          className="md:hidden bg-[var(--bg-paper)] border-b border-[var(--border-hairline)] shadow-[var(--shadow-popover)] px-4 py-4 flex flex-col gap-2"
        >
          <div className="px-2 pb-2 border-b border-[var(--border-hairline)] flex items-center justify-between gap-2">
            <span className="font-sans text-[13px] font-semibold text-[var(--ink-primary)]">
              {user?.full_name}
            </span>
            {isAdmin && (
              <span className="px-2 py-0.5 rounded-[6px] bg-[var(--sem-purple-tint)] text-[var(--sem-purple)] text-[11px] font-semibold">
                Mode Blind Admin
              </span>
            )}
          </div>

          <nav aria-label="Navigasi mobile ruang kerja" className="flex flex-col gap-1">
            {isAdmin ? (
              ADMIN_NAV.map((item) => {
                const active =
                  location.pathname === "/admin" && adminTab === item.tab;
                return (
                  <Link
                    key={item.tab}
                    to={item.to}
                    onClick={() => setMenuOpen(false)}
                    className={`min-h-[44px] px-3 rounded-[10px] inline-flex items-center text-[14px] ${
                      active
                        ? "bg-[var(--sem-purple-tint)] text-[var(--sem-purple)] font-semibold"
                        : "text-[var(--ink-secondary)] font-medium hover:bg-[var(--bg-muted)]/60"
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })
            ) : (
              OWNER_NAV.map((item) => {
                const active = location.pathname === item.to;
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    onClick={() => setMenuOpen(false)}
                    className={`min-h-[44px] px-3 rounded-[10px] inline-flex items-center text-[14px] ${
                      active
                        ? "bg-[var(--bg-muted)] text-[var(--ink-primary)] font-semibold"
                        : "text-[var(--ink-secondary)] font-medium hover:bg-[var(--bg-muted)]/60"
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })
            )}
          </nav>

          <Button
            variant="secondary"
            disabled={isLoggingOut}
            onClick={requestLogout}
            className="w-full mt-1"
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
            <span>{isLoggingOut ? "Keluar..." : "Keluar"}</span>
          </Button>
        </div>
      )}

      <ConfirmDialog
        open={confirmLogoutOpen}
        title="Keluar dari akun?"
        description="Sesi aktif kamu akan diakhiri dan kamu perlu masuk kembali untuk mengakses ruang kerja."
        confirmLabel={isLoggingOut ? "Keluar..." : "Ya, Keluar"}
        tone="danger"
        isLoading={isLoggingOut}
        onConfirm={() => void handleLogout()}
        onCancel={() => setConfirmLogoutOpen(false)}
      />
    </header>
  );
}

