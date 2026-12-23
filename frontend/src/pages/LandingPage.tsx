import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Link } from "react-router-dom";
import illustBlindAdmin from "../assets/figma/illust-blind-admin.svg";
import illustControlledLink from "../assets/figma/illust-controlled-link.svg";
import illustFinalCta from "../assets/figma/illust-final-cta.svg";
import illustLeakTracer from "../assets/figma/illust-leak-tracer.svg";
import illustPixelRedact from "../assets/figma/illust-pixel-redact.svg";
import illustProtectedExport from "../assets/figma/illust-protected-export.svg";
import illustSafeZone from "../assets/figma/illust-safe-zone.svg";
import { BrandLogo } from "../components/BrandLogo";
import { ButtonLink } from "../components/Button";
import { EktpSimulator } from "../components/EktpSimulator";
import { LandingNavbar } from "../components/LandingNavbar";

const EASE_OUT: [number, number, number, number] = [0.22, 1, 0.36, 1];

const SECTION_NAV = [
  { id: "hero", label: "Beranda & Simulator" },
  { id: "dual-mode", label: "Dua Jalur Pengiriman" },
  { id: "proteksi", label: "Anatomi Proteksi" },
  { id: "blind-admin", label: "Arsitektur Blind Admin" },
  { id: "mulai", label: "Mulai Proteksi" },
] as const;

type SectionId = (typeof SECTION_NAV)[number]["id"];

const ANATOMY_CARDS = [
  {
    title: "Tanda Air Kontekstual",
    description:
      "Menjaga NIK dan wajah tetap terbaca sistem resmi, atau menutup rapat seluruh kartu untuk sewa manual.",
    image: illustSafeZone,
    alt: "Ilustrasi tanda air kontekstual ramah OCR dan mode tutup penuh pada e-KTP",
  },
  {
    title: "Sensor Piksel Permanen",
    description:
      "Menimpa piksel tanda tangan atau NIK secara permanen sehingga tidak tembus saat kontras foto dinaikkan.",
    image: illustPixelRedact,
    alt: "Ilustrasi sensor piksel permanen yang menimpa area sensitif dokumen",
  },
  {
    title: "Leak Tracer Forensik",
    description:
      "Lacak kode tanda air atau unggah foto yang bocor untuk langsung mengetahui siapa penerima aslinya.",
    image: illustLeakTracer,
    alt: "Ilustrasi kaca pembesar forensik memindai kode tanda air pada foto bocor",
  },
] as const;

const ROLE_ROWS = [
  {
    role: "Pemilik",
    pillClass: "bg-[var(--bg-muted)] text-[var(--brand-navy)]",
    description: "Memegang kunci penuh dan tombol Cabut Akses kapan saja.",
  },
  {
    role: "Penerima",
    pillClass: "bg-[var(--sem-blue-tint)] text-[var(--sem-blue)]",
    description: "Melihat dokumen sesuai kuota tanpa menerima file mentah.",
  },
  {
    role: "Admin",
    pillClass: "bg-[var(--sem-purple-tint)] text-[var(--sem-purple)]",
    description: "Hanya memantau grafik sistem, akses berkas tertutup otomatis.",
  },
] as const;

export function LandingPage() {
  const prefersReducedMotion = useReducedMotion();
  const [activeSection, setActiveSection] = useState<SectionId>("hero");

  useEffect(() => {
    const root = document.documentElement;
    root.classList.add("landing-snap-root");
    return () => {
      root.classList.remove("landing-snap-root");
    };
  }, []);

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;

    const elements = SECTION_NAV.map((s) => document.getElementById(s.id)).filter(
      (el): el is HTMLElement => el !== null,
    );

    if (elements.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio);
        if (visible[0]?.target.id) {
          setActiveSection(visible[0].target.id as SectionId);
        }
      },
      { threshold: [0.35, 0.6] },
    );

    elements.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  const revealProps = prefersReducedMotion
    ? {}
    : {
        initial: { opacity: 0, y: 16 },
        whileInView: { opacity: 1, y: 0 },
        viewport: { once: true, amount: 0.25 },
        transition: { duration: 0.42, ease: EASE_OUT },
      };

  return (
    <div className="min-h-dvh bg-[var(--bg-paper)] text-[var(--ink-primary)]">
      <LandingNavbar />

      <aside
        aria-label="Navigasi bagian halaman"
        className="hidden xl:flex fixed right-6 top-1/2 -translate-y-1/2 z-30 flex-col gap-2.5"
      >
        {SECTION_NAV.map((item) => {
          const isActive = activeSection === item.id;
          return (
            <a
              key={item.id}
              href={`#${item.id}`}
              aria-label={item.label}
              aria-current={isActive ? "location" : undefined}
              title={item.label}
              className="group w-7 h-7 flex items-center justify-center rounded-full"
            >
              <span
                className={`block rounded-full transition-all ${
                  isActive
                    ? "w-2.5 h-6 bg-[var(--brand-navy)]"
                    : "w-2 h-2 bg-[var(--border-hairline)] group-hover:bg-[var(--ink-secondary)]"
                }`}
              />
            </a>
          );
        })}
      </aside>

      <main>
        {/* Section 1: Hero & Interactive Simulator */}
        <section
          id="hero"
          className="min-h-[calc(100dvh-60px)] lg:min-h-[calc(100dvh-72px)] snap-start flex flex-col justify-center bg-[var(--bg-paper)]"
        >
          <div className="max-w-[1200px] mx-auto w-full px-4 sm:px-6 lg:px-12 py-8 lg:py-12">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
              <motion.div
                className="lg:col-span-6 flex flex-col items-start gap-6"
                initial={prefersReducedMotion ? false : { opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.45, ease: EASE_OUT }}
              >
                <h1 className="font-serif text-[32px] sm:text-[42px] lg:text-[48px] leading-[1.12] tracking-[-0.02em] text-[var(--ink-primary)] max-w-[560px]">
                  Kirim foto e-KTP tanpa kehilangan kendali.
                </h1>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full sm:w-auto">
                  <ButtonLink to="/studio" variant="primary" className="w-full sm:w-auto">
                    Lindungi Dokumen Sekarang
                  </ButtonLink>
                  <ButtonLink
                    href="#dual-mode"
                    variant="secondary"
                    className="w-full sm:w-auto"
                  >
                    Lihat Cara Kerja Dual-Mode
                  </ButtonLink>
                </div>
              </motion.div>

              <motion.div
                className="lg:col-span-6 w-full"
                initial={prefersReducedMotion ? false : { opacity: 0, y: 18 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.45, delay: 0.08, ease: EASE_OUT }}
              >
                <EktpSimulator />
              </motion.div>
            </div>
          </div>
        </section>

        {/* Section 2: Dual-Mode Visual Showcase */}
        <section
          id="dual-mode"
          className="min-h-[calc(100dvh-60px)] lg:min-h-[calc(100dvh-72px)] snap-start flex flex-col justify-center bg-[var(--bg-paper)] border-t border-[var(--border-hairline)]"
        >
          <motion.div
            {...revealProps}
            className="max-w-[1296px] mx-auto w-full px-4 sm:px-6 lg:px-16 py-10 lg:py-14"
          >
            <h2 className="font-serif text-[28px] sm:text-[34px] lg:text-[36px] leading-[1.2] text-center text-[var(--ink-primary)] mb-8 lg:mb-10">
              Satu studio, dua jalur pengiriman.
            </h2>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 lg:gap-7">
              <article className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[24px] p-5 sm:p-7 flex flex-col gap-5">
                <div className="bg-[var(--sem-blue-tint)] rounded-[16px] p-3 sm:p-4 flex items-center justify-center overflow-hidden">
                  <img
                    src={illustControlledLink}
                    alt="Ilustrasi Controlled Link dengan kuota buka, PIN, dan tombol cabut akses"
                    width={572}
                    height={210}
                    className="w-full max-w-[572px] h-auto block"
                  />
                </div>
                <h3 className="font-serif text-[24px] sm:text-[26px] leading-[1.25] text-[var(--ink-primary)]">
                  Controlled Link
                </h3>
                <p className="font-sans text-[14px] leading-[22px] text-[var(--ink-secondary)]">
                  Penerima cukup melihat lewat tautan berkuota dan PIN tanpa menyimpan file
                  mentahnya. Cabut akses kapan saja dalam satu klik.
                </p>
              </article>

              <article className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[24px] p-5 sm:p-7 flex flex-col gap-5">
                <div className="bg-[var(--sem-green-tint)] rounded-[16px] p-3 sm:p-4 flex items-center justify-center overflow-hidden">
                  <img
                    src={illustProtectedExport}
                    alt="Ilustrasi Protected Export menghapus EXIF GPS dan menggabungkan dokumen ke PDF bersih"
                    width={572}
                    height={210}
                    className="w-full max-w-[572px] h-auto block"
                  />
                </div>
                <h3 className="font-serif text-[24px] sm:text-[26px] leading-[1.25] text-[var(--ink-primary)]">
                  Protected Export
                </h3>
                <p className="font-sans text-[14px] leading-[22px] text-[var(--ink-secondary)]">
                  Unduh JPG atau gabungan beberapa dokumen ke 1 PDF yang sudah bersih dari
                  lokasi GPS dan langsung dihapus dari server.
                </p>
              </article>
            </div>
          </motion.div>
        </section>

        {/* Section 3: Visual Protection Anatomy */}
        <section
          id="proteksi"
          className="min-h-[calc(100dvh-60px)] lg:min-h-[calc(100dvh-72px)] snap-start flex flex-col justify-center bg-[var(--bg-surface)] border-t border-b border-[var(--border-hairline)]"
        >
          <motion.div
            {...revealProps}
            className="max-w-[1296px] mx-auto w-full px-4 sm:px-6 lg:px-16 py-10 lg:py-14"
          >
            <h2 className="font-serif text-[28px] sm:text-[34px] lg:text-[36px] leading-[1.2] text-[var(--ink-primary)] mb-8 lg:mb-10">
              Tetap sah untuk verifikator.
            </h2>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {ANATOMY_CARDS.map((card) => (
                <article
                  key={card.title}
                  className="bg-[var(--bg-paper)] border border-[var(--border-hairline)] rounded-[20px] p-5 flex flex-col gap-4"
                >
                  <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[14px] p-2.5 flex items-center justify-center overflow-hidden">
                    <img
                      src={card.image}
                      alt={card.alt}
                      width={368}
                      height={172}
                      className="w-full max-w-[368px] h-auto block"
                    />
                  </div>
                  <h3 className="font-serif text-[22px] leading-[1.28] text-[var(--ink-primary)]">
                    {card.title}
                  </h3>
                  <p className="font-sans text-[13px] leading-[20px] text-[var(--ink-secondary)]">
                    {card.description}
                  </p>
                </article>
              ))}
            </div>
          </motion.div>
        </section>

        {/* Section 4: Blind Admin Visual Architecture */}
        <section
          id="blind-admin"
          className="min-h-[calc(100dvh-60px)] lg:min-h-[calc(100dvh-72px)] snap-start flex flex-col justify-center bg-[var(--bg-paper)]"
        >
          <motion.div
            {...revealProps}
            className="max-w-[1296px] mx-auto w-full px-4 sm:px-6 lg:px-16 py-10 lg:py-14"
          >
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
              <div className="lg:col-span-5 flex flex-col gap-5">
                <h2 className="font-serif text-[28px] sm:text-[34px] lg:text-[36px] leading-[1.22] text-[var(--ink-primary)]">
                  Bahkan admin sistem tidak bisa membuka dokumenmu.
                </h2>

                <div className="lg:hidden bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[24px] p-3 flex items-center justify-center">
                  <img
                    src={illustBlindAdmin}
                    alt="Diagram arsitektur Blind Admin yang memisahkan brankas terenkripsi pemilik dari konsol admin"
                    width={620}
                    height={320}
                    className="w-full max-w-[620px] h-auto block"
                  />
                </div>

                <div className="flex flex-col gap-2.5">
                  {ROLE_ROWS.map((row) => (
                    <div
                      key={row.role}
                      className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[14px] px-4 py-3 flex items-center gap-3.5"
                    >
                      <span
                        className={`shrink-0 w-[96px] sm:w-[104px] h-[28px] rounded-full inline-flex items-center justify-center font-sans text-[12px] font-semibold ${row.pillClass}`}
                      >
                        {row.role}
                      </span>
                      <p className="font-sans text-[13px] leading-[19px] text-[var(--ink-secondary)]">
                        {row.description}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="hidden lg:flex lg:col-span-7 bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[24px] p-3 items-center justify-center">
                <img
                  src={illustBlindAdmin}
                  alt="Diagram arsitektur Blind Admin yang memisahkan brankas terenkripsi pemilik dari konsol admin"
                  width={620}
                  height={320}
                  className="w-full max-w-[620px] h-auto block"
                />
              </div>
            </div>
          </motion.div>
        </section>

        {/* Section 5: Final CTA Banner & Compact Footer */}
        <section
          id="mulai"
          className="min-h-[calc(100dvh-60px)] lg:min-h-[calc(100dvh-72px)] snap-start flex flex-col justify-center bg-[var(--bg-paper)] border-t border-[var(--border-hairline)]"
        >
          <motion.div
            {...revealProps}
            className="max-w-[1296px] mx-auto w-full px-4 sm:px-6 lg:px-16 py-10 lg:py-14 flex flex-col gap-10"
          >
            <div className="bg-[var(--brand-navy)] rounded-[24px] px-6 py-7 sm:px-10 sm:py-8 lg:pl-11 lg:pr-10 flex flex-col-reverse lg:flex-row items-center justify-between gap-6">
              <div className="flex flex-col items-center lg:items-start gap-4 text-center lg:text-left">
                <h2 className="font-serif text-[26px] sm:text-[32px] leading-[1.25] text-[var(--ink-inverse)]">
                  Siap berbagi e-KTP dengan kendali penuh?
                </h2>
                <ButtonLink to="/studio" variant="primary" className="w-full sm:w-auto">
                  Buka Protection Studio
                </ButtonLink>
              </div>

              <img
                src={illustFinalCta}
                alt="Ilustrasi perisai dan segel proteksi e-KTP TandaJaga"
                width={256}
                height={136}
                className="w-[210px] sm:w-[256px] h-auto block shrink-0"
              />
            </div>

            <footer className="border-t border-[var(--border-hairline)] pt-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <BrandLogo to="/" />
              <nav
                aria-label="Tautan footer"
                className="flex flex-wrap items-center gap-x-7 gap-y-1 font-sans text-[13px] font-medium text-[var(--ink-secondary)]"
              >
                <Link
                  to="/studio"
                  className="min-h-[44px] inline-flex items-center hover:text-[var(--ink-primary)] transition-colors"
                >
                  Protection Studio
                </Link>
                <Link
                  to="/dashboard"
                  className="min-h-[44px] inline-flex items-center hover:text-[var(--ink-primary)] transition-colors"
                >
                  Dashboard Owner
                </Link>
                <Link
                  to="/tracer"
                  className="min-h-[44px] inline-flex items-center hover:text-[var(--ink-primary)] transition-colors"
                >
                  Leak Tracer
                </Link>
                <Link
                  to="/login"
                  className="min-h-[44px] inline-flex items-center hover:text-[var(--ink-primary)] transition-colors"
                >
                  Masuk Akun Demo
                </Link>
              </nav>
            </footer>
          </motion.div>
        </section>
      </main>
    </div>
  );
}

