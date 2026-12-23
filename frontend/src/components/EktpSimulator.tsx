import { useEffect, useRef, useState, type PointerEvent } from "react";
import ektpPhotoAvatar from "../assets/figma/ektp-photo-avatar.svg";
import ektpSignature from "../assets/figma/ektp-signature.svg";
import mascotJagaIdle from "../assets/figma/mascot-jaga-idle.svg";
import sliderArrows from "../assets/figma/slider-arrows.svg";

const CARD_BASE_WIDTH = 444;
const CARD_BASE_HEIGHT = 280;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function DummyEktpCard({ protectedMode }: { protectedMode: boolean }) {
  return (
    <div
      className="relative w-[444px] h-[280px] rounded-[16px] bg-[#dceffb] border border-[#9cc8e8] overflow-hidden select-none"
      aria-hidden="true"
    >
      <div className="absolute top-0 left-0 w-full h-[46px] bg-[#c5e4fa]" />
      <p className="absolute left-[159px] top-[7px] font-sans font-bold text-[11px] leading-normal text-[#13233a] whitespace-nowrap">
        PROVINSI SIMULASI
      </p>
      <p className="absolute left-[147px] top-[22px] font-sans font-semibold text-[10px] leading-normal text-[#1e3a5f] whitespace-nowrap">
        KOTA CONTOH (DUMMY DATA)
      </p>

      <p className="absolute left-[19px] top-[57px] font-sans font-bold text-[11px] leading-normal text-[#13233a] whitespace-nowrap">
        NIK
      </p>
      <p className="absolute left-[107px] top-[55px] font-mono font-medium text-[14px] leading-normal text-[#13233a] whitespace-nowrap">
        3174 0000 0000 0001
      </p>

      <p className="absolute left-[19px] top-[81px] font-sans font-medium text-[9.5px] leading-normal text-[#334155] whitespace-nowrap">
        Nama
      </p>
      <p className="absolute left-[113px] top-[81px] font-sans font-semibold text-[9.5px] leading-normal text-[#13233a] whitespace-nowrap">
        : BUDI SANTOSO
      </p>

      <p className="absolute left-[19px] top-[101px] font-sans font-medium text-[9.5px] leading-normal text-[#334155] whitespace-nowrap">
        Tempat/Tgl Lahir
      </p>
      <p className="absolute left-[113px] top-[101px] font-sans font-semibold text-[9.5px] leading-normal text-[#13233a] whitespace-nowrap">
        : JAKARTA, 17-08-1998
      </p>

      <p className="absolute left-[19px] top-[121px] font-sans font-medium text-[9.5px] leading-normal text-[#334155] whitespace-nowrap">
        Jenis Kelamin
      </p>
      <p className="absolute left-[113px] top-[121px] font-sans font-semibold text-[9.5px] leading-normal text-[#13233a] whitespace-nowrap">
        : LAKI-LAKI
      </p>

      <p className="absolute left-[19px] top-[141px] font-sans font-medium text-[9.5px] leading-normal text-[#334155] whitespace-nowrap">
        Alamat
      </p>
      <p className="absolute left-[113px] top-[141px] font-sans font-semibold text-[9.5px] leading-normal text-[#13233a] whitespace-nowrap">
        : JL. SIMULASI RAYA NO. 10
      </p>

      <p className="absolute left-[19px] top-[161px] font-sans font-medium text-[9.5px] leading-normal text-[#334155] whitespace-nowrap">
        RT / RW
      </p>
      <p className="absolute left-[113px] top-[161px] font-sans font-semibold text-[9.5px] leading-normal text-[#13233a] whitespace-nowrap">
        : 001 / 002
      </p>

      <p className="absolute left-[19px] top-[181px] font-sans font-medium text-[9.5px] leading-normal text-[#334155] whitespace-nowrap">
        Kel / Desa
      </p>
      <p className="absolute left-[113px] top-[181px] font-sans font-semibold text-[9.5px] leading-normal text-[#13233a] whitespace-nowrap">
        : KEBAYORAN SIMULASI
      </p>

      <p className="absolute left-[19px] top-[201px] font-sans font-medium text-[9.5px] leading-normal text-[#334155] whitespace-nowrap">
        Status Perkawinan
      </p>
      <p className="absolute left-[113px] top-[201px] font-sans font-semibold text-[9.5px] leading-normal text-[#13233a] whitespace-nowrap">
        : BELUM KAWIN
      </p>

      <p className="absolute left-[19px] top-[221px] font-sans font-medium text-[9.5px] leading-normal text-[#334155] whitespace-nowrap">
        Berlaku Hingga
      </p>
      <p className="absolute left-[113px] top-[221px] font-sans font-semibold text-[9.5px] leading-normal text-[#13233a] whitespace-nowrap">
        : SEUMUR HIDUP
      </p>

      <img
        src={ektpPhotoAvatar}
        alt=""
        width={92}
        height={112}
        draggable={false}
        className="absolute left-[329px] top-[57px] w-[92px] h-[112px] block"
      />
      <p className="absolute left-[329px] top-[175px] font-sans font-medium text-[8.5px] leading-normal text-[#13233a] whitespace-pre">
        {"JAKARTA  09-12-2026"}
      </p>
      <img
        src={ektpSignature}
        alt=""
        width={84}
        height={34}
        draggable={false}
        className="absolute left-[333px] top-[191px] w-[84px] h-[34px] block"
      />

      {protectedMode && (
        <>
          <div className="absolute left-[113px] top-[139px] w-[198px] h-[38px] rounded-[3px] bg-[#13233a]" />
          <div className="absolute left-[325px] top-[189px] w-[100px] h-[38px] rounded-[3px] bg-[#13233a]" />

          <div className="absolute left-[205px] top-[61px] w-[221px] h-[83px] flex items-center justify-center pointer-events-none">
            <p className="-rotate-18 font-sans font-bold text-[10.5px] leading-normal text-[#13233a]/30 whitespace-nowrap">
              KHUSUS HRD PT NUSANTARA · REKRUTMEN
            </p>
          </div>
          <div className="absolute left-[221px] top-[61px] w-[147px] h-[59px] flex items-center justify-center pointer-events-none">
            <p className="-rotate-18 font-mono font-medium text-[10px] leading-normal text-[#13233a]/35 whitespace-nowrap">
              TRACKING ID: TJ-8K2M-9P1Q
            </p>
          </div>

          <div className="absolute bottom-0 left-0 w-full h-[26px] bg-[#13233a]/92 px-4 flex items-center justify-between">
            <p className="font-mono font-medium text-[9.5px] leading-normal text-[#fdfcf8] whitespace-pre">
              {"TANDAJAGA  |  TJ-8K2M-9P1Q"}
            </p>
          </div>
        </>
      )}
    </div>
  );
}

export function EktpSimulator() {
  const [splitPercent, setSplitPercent] = useState<number>(50);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [stageWidth, setStageWidth] = useState<number>(CARD_BASE_WIDTH);
  const stageRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;

    const updateWidth = () => {
      const nextWidth = el.getBoundingClientRect().width;
      if (nextWidth > 0) {
        setStageWidth(nextWidth);
      }
    };

    updateWidth();

    if (typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver(updateWidth);
      observer.observe(el);
      return () => observer.disconnect();
    }

    window.addEventListener("resize", updateWidth);
    return () => window.removeEventListener("resize", updateWidth);
  }, []);

  const updateFromClientX = (clientX: number) => {
    const el = stageRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const pct = clamp(((clientX - rect.left) / rect.width) * 100, 0, 100);
    setSplitPercent(pct);
  };

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    setIsDragging(true);
    if (e.currentTarget.setPointerCapture) {
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    updateFromClientX(e.clientX);
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    updateFromClientX(e.clientX);
  };

  const handlePointerUp = (e: PointerEvent<HTMLDivElement>) => {
    setIsDragging(false);
    if (e.currentTarget.releasePointerCapture && e.currentTarget.hasPointerCapture?.(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const scale = clamp(stageWidth / CARD_BASE_WIDTH, 0.5, 1);

  return (
    <div className="w-full bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[16px] shadow-[var(--shadow-popover)] p-4 sm:p-[22px] flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-[10px]">
          <img
            src={mascotJagaIdle}
            alt="Maskot Jaga TandaJaga"
            width={34}
            height={34}
            fetchPriority="high"
            className="w-[34px] h-[34px] shrink-0 block"
          />
          <p className="font-sans font-semibold text-[16px] sm:text-[18px] leading-[24px] tracking-[-0.01em] text-[var(--ink-primary)]">
            Simulator Proteksi e-KTP
          </p>
        </div>
      </div>

      <div className="bg-[var(--bg-paper)] border border-[var(--border-hairline)] rounded-[12px] p-3 sm:p-5 flex flex-col gap-3 select-none">
        <div className="flex items-center justify-between gap-2 text-[11px] leading-[16px]">
          <span
            className={`px-2.5 py-1 rounded-[6px] font-medium transition-colors ${
              splitPercent > 50
                ? "bg-[var(--bg-muted)] text-[var(--ink-primary)]"
                : "bg-[var(--bg-muted)]/60 text-[var(--ink-secondary)]"
            }`}
          >
            Mentah · EXIF GPS
          </span>
          <span
            className={`px-2.5 py-1 rounded-[6px] font-semibold transition-colors ${
              splitPercent <= 50
                ? "bg-[var(--sem-green-tint)] text-[var(--sem-green)]"
                : "bg-[var(--sem-green-tint)]/70 text-[var(--sem-green)]"
            }`}
          >
            Terproteksi · EXIF Bersih
          </span>
        </div>

        <div
          ref={stageRef}
          data-testid="ektp-simulator-stage"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="relative w-full max-w-[444px] mx-auto aspect-[444/280] touch-none cursor-ew-resize"
        >
          <div
            style={{
              width: CARD_BASE_WIDTH,
              height: CARD_BASE_HEIGHT,
              transform: `scale(${scale})`,
              transformOrigin: "top left",
            }}
            className="relative rounded-[16px] overflow-hidden"
          >
            <DummyEktpCard protectedMode />

            <div
              data-testid="ektp-raw-layer"
              style={{
                clipPath: `inset(0 ${100 - splitPercent}% 0 0)`,
              }}
              className="absolute inset-0"
            >
              <DummyEktpCard protectedMode={false} />
            </div>

            <div
              style={{ left: `${splitPercent}%` }}
              className="absolute top-0 bottom-0 w-[2px] -translate-x-1/2 bg-[var(--brand-navy)] pointer-events-none"
            />
          </div>

          <div
            style={{ left: `${splitPercent}%` }}
            aria-hidden="true"
            className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-[40px] h-[40px] rounded-full bg-[var(--accent-yellow)] border-2 border-[var(--brand-navy)] shadow-[var(--shadow-popover)] flex items-center justify-center pointer-events-none"
          >
            <img
              src={sliderArrows}
              alt=""
              width={18}
              height={18}
              draggable={false}
              className="w-[18px] h-[18px] block"
            />
          </div>
        </div>

        <div className="pt-1 flex flex-col gap-1">
          <div className="flex items-center justify-between text-[12px] text-[var(--ink-muted)]">
            <label htmlFor="ektp-split-range" className="font-medium">
              Geser untuk bandingkan foto mentah dan hasil proteksi
            </label>
            <span className="font-mono text-[12px] text-[var(--ink-primary)]">
              {Math.round(splitPercent)}%
            </span>
          </div>
          <input
            id="ektp-split-range"
            type="range"
            min={0}
            max={100}
            value={Math.round(splitPercent)}
            onChange={(e) => setSplitPercent(Number(e.target.value))}
            aria-label="Geser perbandingan e-KTP mentah dan terproteksi"
            className="w-full min-h-[44px] accent-[var(--brand-navy)] cursor-pointer"
          />
        </div>
      </div>
    </div>
  );
}

