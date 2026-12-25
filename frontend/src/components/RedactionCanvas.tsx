import { useEffect, useRef, useState, type PointerEvent } from "react";
import { X } from "lucide-react";
import type {
  ContextMode,
  RedactionBox,
  RedactionStyle,
} from "../types/studio";

interface RedactionCanvasProps {
  imageUrl: string;
  imageAlt: string;
  redactions: RedactionBox[];
  activeStyle: RedactionStyle;
  contextMode: ContextMode;
  recipientName: string;
  purpose: string;
  onAddBox: (box: RedactionBox) => void;
  onMoveBox: (id: string, x: number, y: number) => void;
  onRemoveBox: (id: string) => void;
}

interface DraftRect {
  startX: number;
  startY: number;
  curX: number;
  curY: number;
}

interface MovingBox {
  id: string;
  offsetX: number;
  offsetY: number;
  w: number;
  h: number;
}

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

export function RedactionCanvas({
  imageUrl,
  imageAlt,
  redactions,
  activeStyle,
  contextMode,
  recipientName,
  purpose,
  onAddBox,
  onMoveBox,
  onRemoveBox,
}: RedactionCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [draft, setDraft] = useState<DraftRect | null>(null);
  const [moving, setMoving] = useState<MovingBox | null>(null);
  const [selectedBoxId, setSelectedBoxId] = useState<string | null>(null);

  useEffect(() => {
    if (selectedBoxId && !redactions.some((b) => b.id === selectedBoxId)) {
      setSelectedBoxId(null);
    }
  }, [redactions, selectedBoxId]);

  useEffect(() => {
    if (!selectedBoxId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const activeEl = document.activeElement as HTMLElement | null;
      if (
        activeEl &&
        (activeEl.tagName === "INPUT" ||
          activeEl.tagName === "TEXTAREA" ||
          activeEl.tagName === "SELECT" ||
          activeEl.isContentEditable)
      ) {
        return;
      }
      if (e.key === "Backspace" || e.key === "Delete") {
        e.preventDefault();
        onRemoveBox(selectedBoxId);
        setSelectedBoxId(null);
      } else if (e.key === "Escape") {
        setSelectedBoxId(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedBoxId, onRemoveBox]);

  const getNormalizedPoint = (e: PointerEvent<HTMLDivElement>) => {
    const el = containerRef.current;
    if (!el) return { x: 0, y: 0 };
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return { x: 0, y: 0 };
    return {
      x: clamp01((e.clientX - rect.left) / rect.width),
      y: clamp01((e.clientY - rect.top) / rect.height),
    };
  };

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    const target = e.target as HTMLElement;
    if (target.closest("button") || target.closest("[data-redaction-box]")) return;
    setSelectedBoxId(null);
    const pt = getNormalizedPoint(e);
    setDraft({ startX: pt.x, startY: pt.y, curX: pt.x, curY: pt.y });
    if (e.currentTarget.setPointerCapture) {
      e.currentTarget.setPointerCapture(e.pointerId);
    }
  };

  const handleBoxPointerDown = (
    e: PointerEvent<HTMLDivElement>,
    box: RedactionBox,
  ) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    if ((e.target as HTMLElement).closest("button")) return;
    e.stopPropagation();
    setSelectedBoxId(box.id);
    const pt = getNormalizedPoint(e);
    setMoving({
      id: box.id,
      offsetX: pt.x - box.x,
      offsetY: pt.y - box.y,
      w: box.w,
      h: box.h,
    });
    if (containerRef.current?.setPointerCapture) {
      containerRef.current.setPointerCapture(e.pointerId);
    }
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (moving) {
      const pt = getNormalizedPoint(e);
      const maxX = Math.max(0, 1 - moving.w);
      const maxY = Math.max(0, 1 - moving.h);
      const nextX = Math.min(Math.max(0, pt.x - moving.offsetX), maxX);
      const nextY = Math.min(Math.max(0, pt.y - moving.offsetY), maxY);
      onMoveBox(
        moving.id,
        Number(nextX.toFixed(4)),
        Number(nextY.toFixed(4)),
      );
      return;
    }
    if (!draft) return;
    const pt = getNormalizedPoint(e);
    setDraft((prev) => (prev ? { ...prev, curX: pt.x, curY: pt.y } : null));
  };

  const handlePointerUp = (e: PointerEvent<HTMLDivElement>) => {
    if (
      e.currentTarget.releasePointerCapture &&
      e.currentTarget.hasPointerCapture?.(e.pointerId)
    ) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    if (moving) {
      setMoving(null);
      return;
    }

    if (!draft) return;

    const x = Math.min(draft.startX, draft.curX);
    const y = Math.min(draft.startY, draft.curY);
    const w = Math.abs(draft.curX - draft.startX);
    const h = Math.abs(draft.curY - draft.startY);
    setDraft(null);

    if (w >= 0.025 && h >= 0.025) {
      const nextIndex = redactions.length + 1;
      const newId = `box-${Date.now()}-${nextIndex}`;
      onAddBox({
        id: newId,
        field_label: `Area Sensor #${nextIndex}`,
        x: Number(x.toFixed(4)),
        y: Number(y.toFixed(4)),
        w: Number(w.toFixed(4)),
        h: Number(h.toFixed(4)),
        style: activeStyle,
      });
      setSelectedBoxId(newId);
    }
  };

  const watermarkPrimary = recipientName.trim()
    ? `KHUSUS ${recipientName.trim().toUpperCase()}${purpose.trim() ? ` · ${purpose.trim().toUpperCase()}` : ""}`
    : "KHUSUS PENERIMA TERDAFTAR · TANDAJAGA";

  return (
    <div className="relative bg-[var(--bg-paper)] border border-[var(--border-hairline)] rounded-[12px] p-4 sm:p-6 flex flex-col items-center justify-center">
      {/* Subtle corner calibration ticks */}
      <span
        aria-hidden="true"
        className="pointer-events-none hidden sm:block absolute top-3.5 left-3.5 w-3.5 h-3.5 border-t-[1.5px] border-l-[1.5px] border-[#13233a]/25"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none hidden sm:block absolute top-3.5 right-3.5 w-3.5 h-3.5 border-t-[1.5px] border-r-[1.5px] border-[#13233a]/25"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none hidden sm:block absolute bottom-3.5 left-3.5 w-3.5 h-3.5 border-b-[1.5px] border-l-[1.5px] border-[#13233a]/25"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none hidden sm:block absolute bottom-3.5 right-3.5 w-3.5 h-3.5 border-b-[1.5px] border-r-[1.5px] border-[#13233a]/25"
      />

      <div
        ref={containerRef}
        data-testid="redaction-canvas"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={() => {
          setDraft(null);
          setMoving(null);
        }}
        className="relative w-full max-w-[660px] rounded-[12px] overflow-hidden border border-[var(--border-hairline)] select-none touch-none cursor-crosshair bg-white"
      >
        <img
          src={imageUrl}
          alt={imageAlt}
          draggable={false}
          className="w-full h-auto block pointer-events-none"
        />

        {/* Subtle live watermark preview */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden"
        >
          {contextMode === "full_protection" ? (
            <div className="absolute -inset-12 -rotate-20 flex flex-col justify-around gap-8 opacity-30">
              {[0, 1, 2, 3].map((row) => (
                <div
                  key={row}
                  className="flex justify-around gap-8 whitespace-nowrap font-sans font-bold text-[11px] sm:text-[13px] text-[#13233a]"
                >
                  <span>{watermarkPrimary}</span>
                  <span>{watermarkPrimary}</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="absolute right-[4%] top-[24%] -rotate-18 text-right opacity-30">
              <p className="font-sans font-bold text-[10px] sm:text-[12px] text-[#13233a] whitespace-nowrap">
                {watermarkPrimary}
              </p>
              <p className="font-mono text-[9px] sm:text-[10px] text-[#13233a]">
                TRACKING ID: PRATINJAU
              </p>
            </div>
          )}

          <div className="absolute bottom-0 left-0 right-0 h-[24px] sm:h-[28px] bg-[#13233a]/90 px-3 flex items-center justify-between">
            <span className="font-mono text-[9px] sm:text-[10px] text-[#fdfcf8] truncate">
              TANDAJAGA | PRATINJAU PROTEKSI
            </span>
          </div>
        </div>

        {/* Committed Redaction Boxes */}
        {redactions.map((box, index) => {
          const isPixelate = box.style === "pixelate";
          const isMovingThis = moving?.id === box.id;
          const isSelected = selectedBoxId === box.id;
          return (
            <div
              key={box.id}
              data-testid={`redaction-box-${index}`}
              data-redaction-box={box.id}
              data-selected={isSelected ? "true" : "false"}
              onPointerDown={(e) => handleBoxPointerDown(e, box)}
              style={{
                left: `${box.x * 100}%`,
                top: `${box.y * 100}%`,
                width: `${box.w * 100}%`,
                height: `${box.h * 100}%`,
                backgroundImage: isPixelate
                  ? "repeating-conic-gradient(#334155 0% 25%, #64748b 0% 50%)"
                  : undefined,
                backgroundSize: isPixelate ? "12px 12px" : undefined,
              }}
              className={`absolute rounded-[3px] border-2 ${
                isSelected
                  ? "border-[var(--accent-yellow)] ring-2 ring-[var(--accent-yellow)]/70"
                  : "border-[var(--sem-blue)]"
              } ${
                isMovingThis ? "cursor-grabbing" : "cursor-grab"
              } ${isPixelate ? "bg-[#475569]/95" : "bg-[#13233a]"}`}
            >
              <div className="absolute -top-7 left-0 inline-flex items-center gap-1 rounded-[6px] bg-[var(--sem-blue)] text-white px-2 py-0.5 text-[11px] font-medium whitespace-nowrap shadow-sm">
                <span>
                  Sensor #{index + 1}: {box.field_label}
                </span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (selectedBoxId === box.id) setSelectedBoxId(null);
                    onRemoveBox(box.id);
                  }}
                  aria-label={`Hapus ${box.field_label}`}
                  className="ml-0.5 p-0.5 rounded hover:bg-white/20 inline-flex items-center justify-center"
                >
                  <X className="w-3 h-3" aria-hidden="true" />
                </button>
              </div>
            </div>
          );
        })}

        {/* Active drag draft rectangle */}
        {draft && (
          <div
            style={{
              left: `${Math.min(draft.startX, draft.curX) * 100}%`,
              top: `${Math.min(draft.startY, draft.curY) * 100}%`,
              width: `${Math.abs(draft.curX - draft.startX) * 100}%`,
              height: `${Math.abs(draft.curY - draft.startY) * 100}%`,
            }}
            className="pointer-events-none absolute border-2 border-dashed border-[var(--sem-blue)] bg-[var(--sem-blue)]/20 rounded-[3px]"
          />
        )}
      </div>

      <p className="mt-3 font-sans text-[12px] text-[var(--ink-muted)] text-center">
        Tarik pada gambar untuk menambah kotak sensor, seret untuk memindahkan, atau klik lalu tekan Backspace untuk menghapus.
      </p>
    </div>
  );
}

