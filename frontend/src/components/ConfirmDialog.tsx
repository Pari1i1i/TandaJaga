import { useEffect, useId } from "react";
import { AlertTriangle, HelpCircle, X } from "lucide-react";
import { Button } from "./Button";

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: "danger" | "default";
  isLoading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel = "Batal",
  tone = "danger",
  isLoading = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const titleId = useId();
  const descId = useId();

  useEffect(() => {
    if (!open || isLoading) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, isLoading, onCancel]);

  if (!open) return null;

  const isDanger = tone === "danger";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={descId}
      className="fixed inset-0 z-50 bg-[#13233a]/50 flex items-center justify-center p-4"
      onClick={(e) => {
        if (!isLoading && e.target === e.currentTarget) onCancel();
      }}
    >
      <div
        data-lenis-prevent
        className="w-full max-w-[420px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[20px] shadow-[var(--shadow-popover)] p-6 flex flex-col gap-5"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span
              aria-hidden="true"
              className={`w-10 h-10 rounded-[12px] shrink-0 inline-flex items-center justify-center ${
                isDanger
                  ? "bg-[var(--sem-red-tint)] text-[var(--sem-red)]"
                  : "bg-[var(--sem-blue-tint)] text-[var(--sem-blue)]"
              }`}
            >
              {isDanger ? (
                <AlertTriangle className="w-5 h-5" />
              ) : (
                <HelpCircle className="w-5 h-5" />
              )}
            </span>
            <div className="flex flex-col gap-1">
              <h2
                id={titleId}
                className="font-serif text-[22px] leading-[28px] text-[var(--ink-primary)]"
              >
                {title}
              </h2>
              <p
                id={descId}
                className="font-sans text-[14px] leading-[21px] text-[var(--ink-secondary)]"
              >
                {description}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={isLoading}
            aria-label="Tutup dialog"
            onClick={onCancel}
            className="min-h-[40px] min-w-[40px] -mt-1 -mr-1 rounded-[10px] inline-flex items-center justify-center text-[var(--ink-secondary)] hover:bg-[var(--bg-muted)] disabled:opacity-50"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex items-center justify-end gap-2.5 pt-1">
          <Button variant="secondary" disabled={isLoading} onClick={onCancel}>
            {cancelLabel}
          </Button>
          {isDanger ? (
            <button
              type="button"
              disabled={isLoading}
              onClick={onConfirm}
              className="min-h-[44px] px-5 rounded-[10px] inline-flex items-center justify-center gap-2 font-sans text-[14px] leading-[20px] font-semibold transition-colors disabled:opacity-60 bg-[var(--sem-red)] text-white hover:bg-[#b91c1c] active:bg-[#991b1b]"
            >
              {confirmLabel}
            </button>
          ) : (
            <Button variant="primary" disabled={isLoading} onClick={onConfirm}>
              {confirmLabel}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

