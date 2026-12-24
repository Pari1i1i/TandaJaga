import { AppNavbar } from "../components/AppNavbar";
import { useAuth } from "../context/AuthContext";

interface WorkspacePlaceholderPageProps {
  title: string;
  description: string;
  nextPhase: string;
}

export function WorkspacePlaceholderPage({
  title,
  description,
  nextPhase,
}: WorkspacePlaceholderPageProps) {
  const { user } = useAuth();

  return (
    <div className="min-h-dvh bg-[var(--bg-paper)] text-[var(--ink-primary)] flex flex-col">
      <AppNavbar />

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
