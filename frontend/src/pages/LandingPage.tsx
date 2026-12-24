import { useEffect, useState } from "react";
import { motion, useReducedMotion, useScroll, useSpring } from "framer-motion";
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
import { useSmoothScroll } from "../hooks/useSmoothScroll";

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
    index: "01",
    title: "Tanda Air Kontekstual",
    description:
      "Menjaga NIK dan wajah tetap terbaca sistem resmi, atau menutup rapat seluruh kartu untuk sewa manual.",
    image: illustSafeZone,
    alt: "Ilustrasi tanda air kontekstual ramah OCR dan mode tutup penuh pada e-KTP",
  },
  {
    index: "02",
    title: "Sensor Piksel Permanen",
    description:
      "Menimpa piksel tanda tangan atau NIK secara permanen sehingga tidak tembus saat kontras foto dinaikkan.",
    image: illustPixelRedact,
    alt: "Ilustrasi sensor piksel permanen yang menimpa area sensitif dokumen",
  },
  {
    index: "03",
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
    accentClass: "text-[#f5c438]",
    description: "Memegang kunci penuh dan tombol Cabut Akses kapan saja.",
  },
  {
    role: "Penerima",
    accentClass: "text-[#93c5fd]",
    description: "Melihat dokumen sesuai kuota tanpa menerima file mentah.",
  },
  {
    role: "Admin",
    accentClass: "text-[#c4b5fd]",
    description: "Hanya memantau grafik sistem, akses berkas tertutup otomatis.",
  },
] as const;

export function LandingPage() {
  const prefersReducedMotion = useReducedMotion();
  const [activeSection, setActiveSection] = useState<SectionId>("hero");
  const { scrollYProgress } = useScroll();
  const smoothProgress = useSpring(scrollYProgress, {
    stiffness: 120,
    damping: 24,
    restDelta: 0.001,
  });

  useSmoothScroll(Boolean(prefersReducedMotion));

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

    const handleScroll = () => {
      const atBottom =
        window.innerHeight + window.scrollY >=
        document.documentElement.scrollHeight - 40;
      if (atBottom) {
        setActiveSection("mulai");
      }
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", handleScroll);
    };
  }, []);

  const revealProps = prefersReducedMotion
    ? {}
    : {
        initial: { opacity: 0, y: 28 },
        whileInView: { opacity: 1, y: 0 },
        viewport: { once: true, amount: 0.18 },
        transition: { duration: 0.7, ease: EASE_OUT },
      };

  const isDarkSection = activeSection === "blind-admin";

  return (
    <div className="min-h-dvh bg-[var(--bg-paper)] text-[var(--ink-primary)]">
      <LandingNavbar />

      {!prefersReducedMotion && (
        <motion.div
          aria-hidden="true"
          style={{ scaleX: smoothProgress }}
          className={`fixed top-[60px] lg:top-[72px] left-0 right-0 z-40 h-[2px] origin-left pointer-events-none transition-colors duration-300 ${
            isDarkSection ? "bg-[var(--accent-yellow)]" : "bg-[var(--brand-navy)]"
          }`}
        />
      )}

      <aside
        aria-label="Navigasi bagian halaman"
        className="hidden lg:flex fixed right-6 top-1/2 -translate-y-1/2 z-30 flex-col gap-2.5"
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
                className={`block rounded-full transition-all duration-200 ${
                  isActive
                    ? isDarkSection
                      ? "w-2.5 h-6 bg-white"
                      : "w-2.5 h-6 bg-[var(--brand-navy)]"
                    : isDarkSection
                      ? "w-2 h-2 bg-white/30 group-hover:bg-white/70"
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
          className="min-h-[calc(100dvh-60px)] lg:min-h-[calc(100dvh-72px)] flex flex-col justify-center bg-[var(--bg-paper)]"
        >
          <div className="max-w-[1248px] mx-auto w-full px-4 sm:px-6 lg:px-12 py-8 lg:py-12">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-14 items-center">
              <motion.div
                className="lg:col-span-6 flex flex-col items-start gap-8"
                initial={prefersReducedMotion ? false : { opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.45, ease: EASE_OUT }}
              >
                <h1 className="font-serif text-[36px] sm:text-[48px] lg:text-[60px] leading-[1.07] tracking-[-0.02em] text-[var(--ink-primary)] max-w-[560px]">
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

        {/* Section 2: Dual-Mode Visual Showcase (Warm Sand + Full-Color Split Cards) */}
        <section
          id="dual-mode"
          className="min-h-[calc(100dvh-60px)] lg:min-h-[calc(100dvh-72px)] flex flex-col justify-center bg-[var(--bg-muted)] border-t border-[var(--border-hairline)]"
        >
          <motion.div
            {...revealProps}
            className="max-w-[1296px] mx-auto w-full px-4 sm:px-6 lg:px-16 py-12 lg:py-16"
          >
            <h2 className="font-serif text-[30px] sm:text-[38px] lg:text-[44px] leading-[1.18] tracking-[-0.015em] text-center text-[var(--ink-primary)] mb-8 lg:mb-11">
              Satu studio, dua jalur pengiriman.
            </h2>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 lg:gap-7">
              <article className="bg-[var(--sem-blue-tint)] border border-[#bfdbfe] rounded-[28px] p-6 sm:p-9 flex flex-col justify-between gap-6 lg:min-h-[520px] transition-transform duration-300 hover:-translate-y-1">
                <div className="bg-[var(--sem-blue-tint)] border border-[#dbeafe] rounded-[20px] px-4 py-6 sm:py-7 flex items-center justify-center overflow-hidden">
                  <img
                    src={illustControlledLink}
                    alt="Ilustrasi Controlled Link dengan kuota buka, PIN, dan tombol cabut akses"
                    width={572}
                    height={210}
                    className="w-full max-w-[572px] h-auto block"
                  />
                </div>
                <div className="flex flex-col gap-3">
                  <h3 className="font-serif text-[26px] sm:text-[32px] leading-[1.2] tracking-[-0.01em] text-[var(--ink-primary)]">
                    Controlled Link
                  </h3>
                  <p className="font-sans text-[15px] leading-[24px] text-[var(--ink-secondary)]">
                    Penerima cukup melihat lewat tautan berkuota dan PIN tanpa menyimpan file
                    mentahnya. Cabut akses kapan saja dalam satu klik.
                  </p>
                </div>
              </article>

              <article className="bg-[var(--sem-green-tint)] border border-[#bbf7d0] rounded-[28px] p-6 sm:p-9 flex flex-col justify-between gap-6 lg:min-h-[520px] transition-transform duration-300 hover:-translate-y-1">
                <div className="bg-[var(--sem-green-tint)] border border-[#dcfce7] rounded-[20px] px-4 py-6 sm:py-7 flex items-center justify-center overflow-hidden">
                  <img
                    src={illustProtectedExport}
                    alt="Ilustrasi Protected Export menghapus EXIF GPS dan menggabungkan dokumen ke PDF bersih"
                    width={572}
                    height={210}
                    className="w-full max-w-[572px] h-auto block"
                  />
                </div>
                <div className="flex flex-col gap-3">
                  <h3 className="font-serif text-[26px] sm:text-[32px] leading-[1.2] tracking-[-0.01em] text-[var(--ink-primary)]">
                    Protected Export
                  </h3>
                  <p className="font-sans text-[15px] leading-[24px] text-[var(--ink-secondary)]">
                    Unduh JPG atau gabungan beberapa dokumen ke 1 PDF yang sudah bersih dari
                    lokasi GPS dan langsung dihapus dari server.
                  </p>
                </div>
              </article>
            </div>
          </motion.div>
        </section>

        {/* Section 3: Visual Protection Anatomy (Tall Editorial Cards) */}
        <section
          id="proteksi"
          className="min-h-[calc(100dvh-60px)] lg:min-h-[calc(100dvh-72px)] flex flex-col justify-center bg-[var(--bg-surface)] border-t border-b border-[var(--border-hairline)]"
        >
          <motion.div
            {...revealProps}
            className="max-w-[1296px] mx-auto w-full px-4 sm:px-6 lg:px-16 py-12 lg:py-16"
          >
            <h2 className="font-serif text-[30px] sm:text-[38px] lg:text-[44px] leading-[1.18] tracking-[-0.015em] text-[var(--ink-primary)] mb-8 lg:mb-11">
              Tetap sah untuk verifikator.
            </h2>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {ANATOMY_CARDS.map((card) => (
                <article
                  key={card.title}
                  className="bg-[var(--bg-paper)] border border-[var(--border-hairline)] rounded-[24px] p-6 sm:p-7 flex flex-col gap-4 lg:min-h-[490px] transition-all duration-300 hover:-translate-y-1 hover:border-[var(--ink-primary)]/25"
                >
                  <div className="bg-[#f8f6f0] border border-[var(--border-hairline)] rounded-[16px] p-4 sm:p-5 lg:h-[256px] flex items-center justify-center overflow-hidden">
                    <img
                      src={card.image}
                      alt={card.alt}
                      width={368}
                      height={172}
                      className="w-full max-w-[368px] h-auto block"
                    />
                  </div>
                  <span className="font-mono text-[12px] leading-[16px] font-medium tracking-[0.04em] text-[var(--ink-muted)] mt-1">
                    {card.index}
                  </span>
                  <h3 className="font-serif text-[24px] sm:text-[26px] leading-[1.24] tracking-[-0.01em] text-[var(--ink-primary)]">
                    {card.title}
                  </h3>
                  <p className="font-sans text-[14px] leading-[22px] text-[var(--ink-secondary)]">
                    {card.description}
                  </p>
                </article>
              ))}
            </div>
          </motion.div>
        </section>

        {/* Section 4: Blind Admin Visual Architecture (Full Deep Navy Climax) */}
        <section
          id="blind-admin"
          className="min-h-[calc(100dvh-60px)] lg:min-h-[calc(100dvh-72px)] flex flex-col justify-center bg-[var(--brand-navy)] text-[var(--ink-inverse)]"
        >
          <motion.div
            {...revealProps}
            className="max-w-[1296px] mx-auto w-full px-4 sm:px-6 lg:px-16 py-12 lg:py-16"
          >
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-14 items-center">
              <div className="lg:col-span-5 flex flex-col gap-7">
                <h2 className="font-serif text-[30px] sm:text-[38px] lg:text-[44px] leading-[1.18] tracking-[-0.015em] text-[var(--ink-inverse)]">
                  Bahkan admin sistem tidak bisa membuka dokumenmu.
                </h2>

                <div className="lg:hidden bg-[var(--bg-surface)] rounded-[24px] p-4 shadow-[0_24px_56px_-12px_rgba(0,0,0,0.28)] flex items-center justify-center">
                  <img
                    src={illustBlindAdmin}
                    alt="Diagram arsitektur Blind Admin yang memisahkan brankas terenkripsi pemilik dari konsol admin"
                    width={620}
                    height={320}
                    className="w-full max-w-[620px] h-auto block"
                  />
                </div>

                <dl className="divide-y divide-white/15 border-t border-b border-white/15">
                  {ROLE_ROWS.map((row) => (
                    <div
                      key={row.role}
                      className="py-4 sm:py-5 grid grid-cols-1 sm:grid-cols-[108px_1fr] gap-1 sm:gap-5 items-baseline"
                    >
                      <dt
                        className={`font-sans text-[14px] leading-[20px] font-semibold tracking-[-0.01em] ${row.accentClass}`}
                      >
                        {row.role}
                      </dt>
                      <dd className="font-sans text-[14px] leading-[22px] text-[#cbd5e1]">
                        {row.description}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>

              <div className="hidden lg:flex lg:col-span-7 bg-[var(--bg-surface)] rounded-[28px] p-6 shadow-[0_24px_56px_-12px_rgba(0,0,0,0.28)] items-center justify-center">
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

        {/* Section 5: Final CTA Banner & Compact Footer (Natural Compact Height) */}
        <section
          id="mulai"
          className="bg-[var(--bg-paper)] border-t border-[var(--border-hairline)]"
        >
          <motion.div
            {...revealProps}
            className="max-w-[1296px] mx-auto w-full px-4 sm:px-6 lg:px-16 py-12 lg:pt-[72px] lg:pb-12 flex flex-col gap-12"
          >
            <div className="bg-[var(--brand-navy)] rounded-[28px] px-6 py-8 sm:px-12 sm:py-10 lg:pl-14 lg:pr-12 flex flex-col-reverse lg:flex-row items-center justify-between gap-6">
              <div className="flex flex-col items-center lg:items-start gap-5 text-center lg:text-left">
                <h2 className="font-serif text-[28px] sm:text-[36px] leading-[1.22] tracking-[-0.015em] text-[var(--ink-inverse)]">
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

            <footer className="border-t border-[var(--border-hairline)] pt-7 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <BrandLogo to="/" />
              <p className="font-sans text-[13px] leading-[18px] text-[var(--ink-muted)]">
                © 2026 TandaJaga. Seluruh hak cipta dilindungi.
              </p>
            </footer>
          </motion.div>
        </section>
      </main>
    </div>
  );
}
