import { useEffect, useState } from "react";
import { Menu, X } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { BrandLogo } from "./BrandLogo";
import { Button, ButtonLink } from "./Button";
import { ConfirmDialog } from "./ConfirmDialog";

const NAV_LINKS = [
  { label: "Cara Kerja", href: "#dual-mode" },
  { label: "Privasi & Blind Admin", href: "#blind-admin" },
  { label: "Leak Tracer", href: "#proteksi" },
];

export function LandingNavbar() {
  const { user, logout } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmLogoutOpen, setConfirmLogoutOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
      }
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
    } finally {
      setIsLoggingOut(false);
    }
  };

  return (
    <header className="sticky top-0 z-40 h-[60px] lg:h-[72px] bg-[#fdfcf8]/95 backdrop-blur-sm border-b border-[var(--border-hairline)]">
      <div className="max-w-[1440px] mx-auto h-full px-4 sm:px-6 lg:px-12 flex items-center justify-between gap-4">
        <BrandLogo to="/" />

        <nav
          aria-label="Navigasi utama"
          className="hidden lg:flex items-center gap-7 h-full"
        >
          {NAV_LINKS.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="h-full min-h-[44px] inline-flex items-center font-sans text-[14px] leading-[20px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] transition-colors nav-tab-underline"
            >
              {item.label}
            </a>
          ))}
        </nav>

        <div className="hidden lg:flex items-center gap-3">
          {user ? (
            user.role === "security_admin" ? (
              <>
                <Button variant="secondary" onClick={requestLogout}>
                  Keluar
                </Button>
                <ButtonLink to="/admin" variant="primary">
                  Buka Konsol Admin
                </ButtonLink>
              </>
            ) : (
              <>
                <ButtonLink to="/dashboard" variant="secondary">
                  Dashboard
                </ButtonLink>
                <ButtonLink to="/studio" variant="primary">
                  Buka Protection Studio
                </ButtonLink>
              </>
            )
          ) : (
            <>
              <ButtonLink to="/login" variant="secondary">
                Masuk
              </ButtonLink>
              <ButtonLink to="/studio" variant="primary">
                Buka Protection Studio
              </ButtonLink>
            </>
          )}
        </div>

        <button
          type="button"
          aria-expanded={menuOpen}
          aria-controls="mobile-landing-nav"
          onClick={() => setMenuOpen((prev) => !prev)}
          className="lg:hidden min-h-[44px] px-3 rounded-[10px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[14px] font-medium text-[var(--ink-primary)] inline-flex items-center gap-2 hover:bg-[var(--bg-muted)] transition-colors"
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
          id="mobile-landing-nav"
          className="lg:hidden bg-[var(--bg-paper)] border-b border-[var(--border-hairline)] shadow-[var(--shadow-popover)] px-4 py-4 flex flex-col gap-2"
        >
          <nav aria-label="Navigasi mobile" className="flex flex-col gap-1">
            {NAV_LINKS.map((item) => (
              <a
                key={item.href}
                href={item.href}
                onClick={() => setMenuOpen(false)}
                className="min-h-[44px] px-3 rounded-[10px] inline-flex items-center font-sans text-[15px] font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-muted)] transition-colors"
              >
                {item.label}
              </a>
            ))}
          </nav>

          <div className="pt-2 mt-1 border-t border-[var(--border-hairline)] flex flex-col gap-2.5">
            {user ? (
              user.role === "security_admin" ? (
                <>
                  <ButtonLink
                    to="/admin"
                    variant="primary"
                    onClick={() => setMenuOpen(false)}
                    className="w-full"
                  >
                    Buka Konsol Admin
                  </ButtonLink>
                  <Button
                    variant="secondary"
                    onClick={requestLogout}
                    className="w-full"
                  >
                    Keluar
                  </Button>
                </>
              ) : (
                <>
                  <ButtonLink
                    to="/studio"
                    variant="primary"
                    onClick={() => setMenuOpen(false)}
                    className="w-full"
                  >
                    Buka Protection Studio
                  </ButtonLink>
                  <ButtonLink
                    to="/dashboard"
                    variant="secondary"
                    onClick={() => setMenuOpen(false)}
                    className="w-full"
                  >
                    Dashboard
                  </ButtonLink>
                </>
              )
            ) : (
              <>
                <ButtonLink
                  to="/studio"
                  variant="primary"
                  onClick={() => setMenuOpen(false)}
                  className="w-full"
                >
                  Buka Protection Studio
                </ButtonLink>
                <ButtonLink
                  to="/login"
                  variant="secondary"
                  onClick={() => setMenuOpen(false)}
                  className="w-full"
                >
                  Masuk
                </ButtonLink>
              </>
            )}
          </div>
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

