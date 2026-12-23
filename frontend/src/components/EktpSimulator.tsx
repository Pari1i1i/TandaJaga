import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import { useReducedMotion } from "framer-motion";
import { Pause, Play } from "lucide-react";
import ektpPhotoAvatar from "../assets/figma/ektp-photo-avatar.svg";
import ektpSignature from "../assets/figma/ektp-signature.svg";
import mascotJagaIdle from "../assets/figma/mascot-jaga-idle.svg";
import sliderArrows from "../assets/figma/slider-arrows.svg";

const CARD_BASE_WIDTH = 444;
const CARD_BASE_HEIGHT = 280;
const SWEEP_MID = 50;
const SWEEP_AMPLITUDE = 42; // 8% to 92%
const SWEEP_PERIOD_MS = 9000; // ~4.5s end-to-end
const RESUME_IDLE_MS = 3500;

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
  const prefersReducedMotion = useReducedMotion();
  const [splitPercent, setSplitPercent] = useState<number>(SWEEP_MID);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [isAutoPaused, setIsAutoPaused] = useState<boolean>(Boolean(prefersReducedMotion));
  const [stageWidth, setStageWidth] = useState<number>(CARD_BASE_WIDTH);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const splitRef = useRef<number>(SWEEP_MID);
  const phaseRef = useRef<number>(0);
  const isInteractingRef = useRef<boolean>(false);
  const resumeTimerRef = useRef<number | null>(null);

  const setSplit = (next: number) => {
    const clamped = clamp(next, 0, 100);
    splitRef.current = clamped;
    setSplitPercent(clamped);
  };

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

  // Slow continuous end-to-end auto-sweep (8% <-> 92%) with seamless user override
  useEffect(() => {
    if (prefersReducedMotion || isAutoPaused || typeof window === "undefined") {
      return;
    }

    let rafId = 0;
    let lastTime: number | null = null;
    const omega = (2 * Math.PI) / SWEEP_PERIOD_MS;

    const tick = (now: number) => {
      if (lastTime !== null && !isInteractingRef.current) {
        const dt = Math.min(now - lastTime, 64);
        phaseRef.current = (phaseRef.current + dt * omega) % (2 * Math.PI);
        const nextSplit = SWEEP_MID + SWEEP_AMPLITUDE * Math.sin(phaseRef.current);
        splitRef.current = nextSplit;
        setSplitPercent(nextSplit);
      }
      lastTime = now;
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [prefersReducedMotion, isAutoPaused]);

  useEffect(() => {
    return () => {
      if (resumeTimerRef.current !== null) {
        window.clearTimeout(resumeTimerRef.current);
      }
    };
  }, []);

  const pauseForManualControl = () => {
    isInteractingRef.current = true;
    if (resumeTimerRef.current !== null) {
      window.clearTimeout(resumeTimerRef.current);
      resumeTimerRef.current = null;
    }
  };

  const scheduleAutoResume = () => {
    if (prefersReducedMotion || isAutoPaused) return;
    if (resumeTimerRef.current !== null) {
      window.clearTimeout(resumeTimerRef.current);
    }
    resumeTimerRef.current = window.setTimeout(() => {
      // Sync phase to the exact resting split so resume has zero jump
      const normalized = clamp((splitRef.current - SWEEP_MID) / SWEEP_AMPLITUDE, -1, 1);
      phaseRef.current = Math.asin(normalized);
      isInteractingRef.current = false;
      resumeTimerRef.current = null;
    }, RESUME_IDLE_MS);
  };

  const updateFromClientX = (clientX: number) => {
    const el = stageRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    setSplit(((clientX - rect.left) / rect.width) * 100);
  };

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    pauseForManualControl();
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
    if (
      e.currentTarget.releasePointerCapture &&
      e.currentTarget.hasPointerCapture?.(e.pointerId)
    ) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    scheduleAutoResume();
  };

  const handleSliderKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    let next: number | null = null;
    if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
      next = splitRef.current - 5;
    } else if (e.key === "ArrowRight" || e.key === "ArrowUp") {
      next = splitRef.current + 5;
    } else if (e.key === "PageDown") {
      next = splitRef.current - 15;
    } else if (e.key === "PageUp") {
      next = splitRef.current + 15;
    } else if (e.key === "Home") {
      next = 0;
    } else if (e.key === "End") {
      next = 100;
    }

    if (next !== null) {
      e.preventDefault();
      pauseForManualControl();
      setSplit(next);
      scheduleAutoResume();
    }
  };

  const handleToggleAutoSweep = () => {
    setIsAutoPaused((prev) => {
      const nextPaused = !prev;
      if (!nextPaused) {
        const normalized = clamp((splitRef.current - SWEEP_MID) / SWEEP_AMPLITUDE, -1, 1);
        phaseRef.current = Math.asin(normalized);
        isInteractingRef.current = false;
      }
      return nextPaused;
    });
  };

  const scale = clamp(stageWidth / CARD_BASE_WIDTH, 0.5, 1);
  const roundedSplit = Math.round(splitPercent);

  return (
    <div className="w-full max-w-[604px] lg:ml-auto bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[20px] shadow-[0_20px_48px_-12px_rgba(19,35,58,0.12)] p-5 sm:p-7 flex flex-col gap-5">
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

        {!prefersReducedMotion && (
          <button
            type="button"
            onClick={handleToggleAutoSweep}
            aria-pressed={isAutoPaused}
            aria-label={
              isAutoPaused
                ? "Putar gerak otomatis simulator"
                : "Jeda gerak otomatis simulator"
            }
            title={isAutoPaused ? "Putar gerak otomatis" : "Jeda gerak otomatis"}
            className="min-h-[44px] min-w-[44px] rounded-[10px] inline-flex items-center justify-center text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-muted)] transition-colors"
          >
            {isAutoPaused ? (
              <Play className="w-4 h-4" aria-hidden="true" />
            ) : (
              <Pause className="w-4 h-4" aria-hidden="true" />
            )}
          </button>
        )}
      </div>

      <div className="relative py-2 sm:py-3 select-none">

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
            role="slider"
            tabIndex={0}
            aria-label="Geser perbandingan e-KTP mentah dan terproteksi"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={roundedSplit}
            aria-valuetext={`${roundedSplit}% foto mentah`}
            onKeyDown={handleSliderKeyDown}
            onFocus={pauseForManualControl}
            onBlur={scheduleAutoResume}
            style={{ left: `${splitPercent}%` }}
            className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-[44px] h-[44px] rounded-full bg-[var(--accent-yellow)] border-2 border-[var(--brand-navy)] shadow-[var(--shadow-popover)] flex items-center justify-center cursor-ew-resize transition-transform hover:scale-105"
          >
            <img
              src={sliderArrows}
              alt=""
              aria-hidden="true"
              width={18}
              height={18}
              draggable={false}
              className="w-[18px] h-[18px] block pointer-events-none"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
