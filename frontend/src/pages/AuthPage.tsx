import { useRef, useState, type FormEvent } from "react";
import { AlertCircle, Eye, EyeOff } from "lucide-react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import authMascotLogin from "../assets/figma/auth-mascot-login.svg";
import authMascotRegister from "../assets/figma/auth-mascot-register.svg";
import { BrandLogo } from "../components/BrandLogo";
import { Button } from "../components/Button";
import { useAuth } from "../context/AuthContext";
import { ApiError } from "../lib/api";

interface AuthPageProps {
  mode: "login" | "register";
}

interface RegisterFieldErrors {
  fullName?: string;
  email?: string;
  password?: string;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function AuthPage({ mode }: AuthPageProps) {
  const isLogin = mode === "login";
  const { user, isLoading, login, register } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<RegisterFieldErrors>({});
  const hasNavigatedRef = useRef(false);

  if (!isLoading && user && !hasNavigatedRef.current) {
    return (
      <Navigate
        to={user.role === "security_admin" ? "/admin" : "/dashboard"}
        replace
      />
    );
  }

  const clearErrors = () => {
    setFormError(null);
    setFieldErrors({});
  };

  const handleQuickFill = (demoEmail: string, demoPassword: string) => {
    setEmail(demoEmail);
    setPassword(demoPassword);
    clearErrors();
  };

  const handleLoginSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    clearErrors();

    const cleanEmail = email.trim();
    if (!cleanEmail || !password) {
      setFormError("Masukkan alamat email dan kata sandi terlebih dahulu.");
      return;
    }

    setIsSubmitting(true);
    try {
      const loggedIn = await login({ email: cleanEmail, password });
      const state = location.state as { from?: unknown } | null;
      const fromPath =
        typeof state?.from === "string" && state.from.startsWith("/")
          ? state.from
          : null;

      hasNavigatedRef.current = true;
      if (loggedIn.role === "security_admin") {
        navigate("/admin", { replace: true });
      } else {
        navigate(fromPath ?? "/dashboard", { replace: true });
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setFormError(err.message);
      } else {
        setFormError("Tidak dapat terhubung ke server. Periksa koneksi lalu coba lagi.");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRegisterSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    clearErrors();

    const nextErrors: RegisterFieldErrors = {};
    const cleanName = fullName.trim();
    const cleanEmail = email.trim();

    if (cleanName.length < 2) {
      nextErrors.fullName = "Nama lengkap minimal 2 karakter.";
    }
    if (!EMAIL_PATTERN.test(cleanEmail)) {
      nextErrors.email = "Masukkan format alamat email yang valid.";
    }
    if (password.length < 8 || !/\d/.test(password)) {
      nextErrors.password = "Kata sandi minimal 8 karakter dan mengandung angka.";
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }

    setIsSubmitting(true);
    try {
      await register({
        full_name: cleanName,
        email: cleanEmail,
        password,
      });
      hasNavigatedRef.current = true;
      navigate("/studio", { replace: true });
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === "EMAIL_EXISTS") {
          setFieldErrors({ email: err.message });
        } else {
          setFormError(err.message);
        }
      } else {
        setFormError("Tidak dapat terhubung ke server. Periksa koneksi lalu coba lagi.");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-dvh bg-[var(--bg-paper)] text-[var(--ink-primary)] flex flex-col lg:flex-row">
      <aside className="bg-[var(--bg-muted)] border-b lg:border-b-0 lg:border-r border-[var(--border-hairline)] px-5 py-4 lg:px-11 lg:py-10 lg:w-[460px] xl:w-[520px] shrink-0 flex flex-col justify-between">
        <div className="flex items-center justify-between gap-4">
          <BrandLogo to="/" />
          <Link
            to="/"
            className="min-h-[44px] inline-flex items-center font-sans text-[14px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] transition-colors"
          >
            Kembali ke Beranda
          </Link>
        </div>

        <div className="hidden lg:flex flex-col items-center gap-6 my-auto py-8">
          <img
            src={isLogin ? authMascotLogin : authMascotRegister}
            alt="Maskot Jaga TandaJaga"
            width={312}
            height={312}
            className="w-[264px] xl:w-[312px] h-auto block"
          />
          <p className="font-serif text-[26px] leading-[34px] tracking-[-0.01em] text-center text-[var(--ink-primary)] max-w-[340px]">
            {isLogin
              ? "Kendali penuh atas setiap dokumenmu."
              : "Mulai berbagi dokumen dengan aman."}
          </p>
        </div>

        <p className="hidden lg:block font-sans text-[13px] leading-[18px] text-[var(--ink-muted)] text-center">
          TandaJaga · Privasi Dokumen Identitas
        </p>
      </aside>

      <main className="flex-1 flex items-center justify-center px-4 py-8 sm:px-8 lg:px-12">
        <div className="w-full max-w-[440px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[16px] shadow-[var(--shadow-popover)] p-6 sm:px-9 sm:py-8 flex flex-col gap-5">
          <nav
            aria-label="Pilih mode autentikasi"
            className="bg-[var(--bg-muted)] border border-[var(--border-hairline)] p-1 rounded-[10px] grid grid-cols-2 gap-1"
          >
            <Link
              to="/login"
              aria-current={isLogin ? "page" : undefined}
              onClick={clearErrors}
              className={`min-h-[40px] rounded-[6px] inline-flex items-center justify-center font-sans text-[14px] transition-colors ${
                isLogin
                  ? "bg-[var(--bg-surface)] text-[var(--ink-primary)] font-semibold shadow-sm"
                  : "text-[var(--ink-secondary)] font-medium hover:text-[var(--ink-primary)]"
              }`}
            >
              Masuk
            </Link>
            <Link
              to="/register"
              aria-current={!isLogin ? "page" : undefined}
              onClick={clearErrors}
              className={`min-h-[40px] rounded-[6px] inline-flex items-center justify-center font-sans text-[14px] transition-colors ${
                !isLogin
                  ? "bg-[var(--bg-surface)] text-[var(--ink-primary)] font-semibold shadow-sm"
                  : "text-[var(--ink-secondary)] font-medium hover:text-[var(--ink-primary)]"
              }`}
            >
              Daftar Akun
            </Link>
          </nav>

          <div className="flex flex-col gap-1.5">
            <h1 className="font-serif text-[28px] leading-[34px] tracking-[-0.01em] text-[var(--ink-primary)]">
              {isLogin ? "Masuk ke TandaJaga" : "Buat Akun Baru"}
            </h1>
            <p className="font-sans text-[13px] leading-[18px] text-[var(--ink-secondary)]">
              {isLogin
                ? "Masukkan email dan kata sandi akunmu untuk melanjutkan."
                : "Daftar sebagai pemilik dokumen untuk mulai berbagi aman."}
            </p>
          </div>

          {formError && (
            <div
              role="alert"
              className="bg-[var(--sem-red-tint)] border border-[var(--sem-red)]/30 rounded-[10px] px-3.5 py-3 flex items-start gap-2.5 text-[13px] leading-[18px] text-[var(--sem-red)]"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{formError}</span>
            </div>
          )}

          {isLogin ? (
            <>
              <form onSubmit={(e) => void handleLoginSubmit(e)} noValidate className="flex flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="login-email"
                    className="font-sans text-[14px] leading-[20px] font-medium text-[var(--ink-primary)]"
                  >
                    Alamat Email
                  </label>
                  <input
                    id="login-email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="nama@contoh.id"
                    className="min-h-[44px] w-full rounded-[10px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] px-3.5 text-[16px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]/70 focus:border-[var(--sem-blue)] focus:border-2 focus:outline-none"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="login-password"
                    className="font-sans text-[14px] leading-[20px] font-medium text-[var(--ink-primary)]"
                  >
                    Kata Sandi
                  </label>
                  <div className="relative">
                    <input
                      id="login-password"
                      name="password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Masukkan kata sandi"
                      className="min-h-[44px] w-full rounded-[10px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] pl-3.5 pr-12 text-[16px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]/70 focus:border-[var(--sem-blue)] focus:border-2 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
                      className="absolute right-0 top-0 min-h-[44px] min-w-[44px] inline-flex items-center justify-center text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] rounded-r-[10px]"
                    >
                      {showPassword ? (
                        <EyeOff className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <Eye className="w-4 h-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>

                <Button
                  type="submit"
                  variant="primary"
                  disabled={isSubmitting}
                  className="w-full mt-1"
                >
                  {isSubmitting ? "Memproses masuk..." : "Masuk ke Dashboard"}
                </Button>
              </form>

              <div className="bg-[var(--bg-paper)] border border-[var(--border-hairline)] rounded-[10px] p-3.5 flex flex-col gap-2.5">
                <div className="flex flex-col gap-0.5">
                  <p className="font-sans text-[12px] font-semibold text-[var(--ink-primary)]">
                    Akses Cepat Akun Demo
                  </p>
                  <p className="font-sans text-[12px] leading-[17px] text-[var(--ink-muted)]">
                    Owner diarahkan ke Dashboard, Blind Admin diarahkan ke Konsol Admin.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() =>
                      handleQuickFill("owner@tandajaga.demo", "DemoOwner#2026")
                    }
                    className="w-full px-3 text-[13px]"
                  >
                    Isi Demo Owner
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() =>
                      handleQuickFill("admin@tandajaga.demo", "DemoAdmin#2026")
                    }
                    className="w-full px-3 text-[13px]"
                  >
                    Isi Demo Blind Admin
                  </Button>
                </div>
              </div>
            </>
          ) : (
            <form onSubmit={(e) => void handleRegisterSubmit(e)} noValidate className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="register-name"
                  className="font-sans text-[14px] leading-[20px] font-medium text-[var(--ink-primary)]"
                >
                  Nama Lengkap
                </label>
                <input
                  id="register-name"
                  name="full_name"
                  type="text"
                  autoComplete="name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Nama lengkap kamu"
                  aria-invalid={Boolean(fieldErrors.fullName)}
                  aria-describedby={fieldErrors.fullName ? "register-name-error" : undefined}
                  className={`min-h-[44px] w-full rounded-[10px] bg-[var(--bg-surface)] px-3.5 text-[16px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]/70 focus:outline-none ${
                    fieldErrors.fullName
                      ? "border-[1.5px] border-[var(--sem-red)]"
                      : "border border-[var(--border-hairline)] focus:border-[var(--sem-blue)] focus:border-2"
                  }`}
                />
                {fieldErrors.fullName && (
                  <p
                    id="register-name-error"
                    role="alert"
                    className="font-sans text-[13px] leading-[18px] text-[var(--sem-red)]"
                  >
                    {fieldErrors.fullName}
                  </p>
                )}
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="register-email"
                  className="font-sans text-[14px] leading-[20px] font-medium text-[var(--ink-primary)]"
                >
                  Email
                </label>
                <input
                  id="register-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nama@contoh.id"
                  aria-invalid={Boolean(fieldErrors.email)}
                  aria-describedby={fieldErrors.email ? "register-email-error" : undefined}
                  className={`min-h-[44px] w-full rounded-[10px] bg-[var(--bg-surface)] px-3.5 text-[16px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]/70 focus:outline-none ${
                    fieldErrors.email
                      ? "border-[1.5px] border-[var(--sem-red)]"
                      : "border border-[var(--border-hairline)] focus:border-[var(--sem-blue)] focus:border-2"
                  }`}
                />
                {fieldErrors.email && (
                  <p
                    id="register-email-error"
                    role="alert"
                    className="font-sans text-[13px] leading-[18px] text-[var(--sem-red)]"
                  >
                    {fieldErrors.email}
                  </p>
                )}
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="register-password"
                  className="font-sans text-[14px] leading-[20px] font-medium text-[var(--ink-primary)]"
                >
                  Kata Sandi
                </label>
                <div className="relative">
                  <input
                    id="register-password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimal 8 karakter dan angka"
                    aria-invalid={Boolean(fieldErrors.password)}
                    aria-describedby={
                      fieldErrors.password ? "register-password-error" : undefined
                    }
                    className={`min-h-[44px] w-full rounded-[10px] bg-[var(--bg-surface)] pl-3.5 pr-12 text-[16px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]/70 focus:outline-none ${
                      fieldErrors.password
                        ? "border-[1.5px] border-[var(--sem-red)]"
                        : "border border-[var(--border-hairline)] focus:border-[var(--sem-blue)] focus:border-2"
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
                    className="absolute right-0 top-0 min-h-[44px] min-w-[44px] inline-flex items-center justify-center text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] rounded-r-[10px]"
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <Eye className="w-4 h-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
                {fieldErrors.password && (
                  <p
                    id="register-password-error"
                    role="alert"
                    className="font-sans text-[13px] leading-[18px] text-[var(--sem-red)]"
                  >
                    {fieldErrors.password}
                  </p>
                )}
              </div>

              <Button
                type="submit"
                variant="navy"
                disabled={isSubmitting}
                className="w-full mt-1"
              >
                {isSubmitting ? "Membuat akun..." : "Buat Akun TandaJaga"}
              </Button>
            </form>
          )}
        </div>
      </main>
    </div>
  );
}
