import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
} from "react";
import {
  AlertCircle,
  Check,
  Copy,
  Download,
  Plus,
  X,
} from "lucide-react";
import { Link } from "react-router-dom";
import mascotJagaIdle from "../assets/figma/mascot-jaga-idle.svg";
import mascotJagaStamping from "../assets/figma/mascot-jaga-stamping.svg";
import { AppNavbar } from "../components/AppNavbar";
import { Button, ButtonLink } from "../components/Button";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { RedactionCanvas } from "../components/RedactionCanvas";
import { ApiError } from "../lib/api";
import {
  createControlledLink,
  exportProtectedDocument,
  inspectDocument,
} from "../lib/studioApi";
import type {
  ContextMode,
  ControlledLinkResponse,
  InspectResult,
  OutputFormat,
  RedactionBox,
  RedactionStyle,
  StudioMode,
} from "../types/studio";

interface LoadedDoc {
  id: string;
  file: File;
  previewUrl: string;
  inspect: InspectResult;
  redactions: RedactionBox[];
}

interface ExportSuccessState {
  trackingId: string;
  sha256Hash: string;
  filename: string;
}

type PendingConfirm =
  | { kind: "reset_studio" }
  | { kind: "remove_doc"; id: string; filename: string }
  | null;

const MAX_EXPORT_FILES = 5;

function formatFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function triggerBrowserDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function StudioPage() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const addMoreInputRef = useRef<HTMLInputElement | null>(null);

  const [docs, setDocs] = useState<LoadedDoc[]>([]);
  const [activeDocIndex, setActiveDocIndex] = useState(0);
  const [isInspecting, setIsInspecting] = useState(false);
  const [isDraggingFile, setIsDraggingFile] = useState(false);

  const [mode, setMode] = useState<StudioMode>("controlled_link");
  const [contextMode, setContextMode] = useState<ContextMode>("formal");
  const [redactionStyle, setRedactionStyle] = useState<RedactionStyle>("solid");

  const [recipientName, setRecipientName] = useState("");
  const [purpose, setPurpose] = useState("");
  const [maxViews, setMaxViews] = useState("1");
  const [expiresInHours, setExpiresInHours] = useState("24");
  const [pin, setPin] = useState("");
  const [outputFormat, setOutputFormat] = useState<OutputFormat>("image_jpeg");

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [linkResult, setLinkResult] = useState<ControlledLinkResponse | null>(null);
  const [exportResult, setExportResult] = useState<ExportSuccessState | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm>(null);

  const activeDoc = docs[activeDocIndex] ?? docs[0] ?? null;
  const activeRedactions = activeDoc?.redactions ?? [];
  const totalRedactionsCount = docs.reduce(
    (sum, d) => sum + d.redactions.length,
    0,
  );

  const updateActiveDocRedactions = (
    updater: (prev: RedactionBox[]) => RedactionBox[],
  ) => {
    if (!activeDoc) return;
    const targetId = activeDoc.id;
    setDocs((prev) =>
      prev.map((d) =>
        d.id === targetId ? { ...d, redactions: updater(d.redactions) } : d,
      ),
    );
  };

  // Clean up object URLs on unmount
  const docsRef = useRef<LoadedDoc[]>([]);
  docsRef.current = docs;
  useEffect(() => {
    return () => {
      docsRef.current.forEach((d) => URL.revokeObjectURL(d.previewUrl));
    };
  }, []);

  // Close Controlled Link modal on Escape
  useEffect(() => {
    if (!linkResult) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setLinkResult(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [linkResult]);

  const loadFiles = async (fileList: File[], append: boolean) => {
    if (fileList.length === 0) return;
    setErrorMessage(null);
    setExportResult(null);

    const remainingSlots = append ? MAX_EXPORT_FILES - docs.length : MAX_EXPORT_FILES;
    const filesToProcess = fileList.slice(0, Math.max(1, remainingSlots));

    setIsInspecting(true);
    try {
      const inspected: LoadedDoc[] = [];
      for (const file of filesToProcess) {
        const res = await inspectDocument(file);
        inspected.push({
          id: `doc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          file,
          previewUrl: URL.createObjectURL(file),
          inspect: res,
          redactions: [],
        });
      }

      if (append) {
        setDocs((prev) => {
          const next = [...prev, ...inspected].slice(0, MAX_EXPORT_FILES);
          if (next.length > 1) {
            setOutputFormat("pdf_merged");
          }
          return next;
        });
      } else {
        docs.forEach((d) => URL.revokeObjectURL(d.previewUrl));
        setDocs(inspected);
        setActiveDocIndex(0);
        if (inspected.length > 1) {
          setMode("protected_export");
          setOutputFormat("pdf_merged");
        }
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage("Gagal memeriksa berkas gambar. Pastikan format JPG atau PNG valid (maks 10 MB).");
      }
    } finally {
      setIsInspecting(false);
    }
  };

  const handleFileInputChange = (e: ChangeEvent<HTMLInputElement>, append = false) => {
    const selected = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = "";
    void loadFiles(selected, append);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingFile(false);
    const dropped = Array.from(e.dataTransfer.files);
    void loadFiles(dropped, false);
  };

  const resetStudioWorkspace = () => {
    docs.forEach((d) => URL.revokeObjectURL(d.previewUrl));
    setDocs([]);
    setActiveDocIndex(0);
    setMode("controlled_link");
    setRecipientName("");
    setPurpose("");
    setMaxViews("1");
    setExpiresInHours("24");
    setPin("");
    setOutputFormat("image_jpeg");
    setContextMode("formal");
    setRedactionStyle("solid");
    setErrorMessage(null);
    setExportResult(null);
  };

  const handleRemoveDoc = (id: string) => {
    setDocs((prev) => {
      const target = prev.find((d) => d.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      const next = prev.filter((d) => d.id !== id);
      if (activeDocIndex >= next.length) {
        setActiveDocIndex(Math.max(0, next.length - 1));
      }
      if (next.length <= 1 && outputFormat === "pdf_merged") {
        setOutputFormat("pdf_single");
      }
      return next;
    });
  };

  const handleStyleChange = (nextStyle: RedactionStyle) => {
    setRedactionStyle(nextStyle);
    updateActiveDocRedactions((prev) =>
      prev.map((b) => ({ ...b, style: nextStyle })),
    );
  };

  const handleCopy = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(key);
      window.setTimeout(() => setCopiedField(null), 2000);
    } catch {
      // Clipboard API unavailable in non-secure context
    }
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMessage(null);
    setExportResult(null);

    if (!activeDoc) {
      setErrorMessage("Unggah minimal 1 foto dokumen terlebih dahulu.");
      return;
    }

    const cleanRecipient = recipientName.trim();
    const cleanPurpose = purpose.trim();
    if (cleanRecipient.length < 2) {
      setErrorMessage("Nama penerima minimal 2 karakter.");
      return;
    }
    if (cleanPurpose.length < 2) {
      setErrorMessage("Keperluan pengiriman minimal 2 karakter.");
      return;
    }

    const cleanPin = pin.trim();
    if (mode === "controlled_link" && cleanPin !== "" && !/^\d{4,8}$/.test(cleanPin)) {
      setErrorMessage("PIN opsional harus berupa 4 sampai 8 digit angka.");
      return;
    }

    setIsSubmitting(true);
    try {
      if (mode === "controlled_link") {
        const fd = new FormData();
        fd.append("file", activeDoc.file);
        fd.append("recipient_name", cleanRecipient);
        fd.append("purpose", cleanPurpose);
        fd.append("context_mode", contextMode);
        fd.append("max_views", maxViews);
        fd.append("expires_in_hours", expiresInHours);
        if (cleanPin) fd.append("pin", cleanPin);
        if (activeRedactions.length > 0) {
          fd.append(
            "redactions",
            JSON.stringify(
              activeRedactions.map(({ field_label, x, y, w, h, style }) => ({
                field_label,
                x,
                y,
                w,
                h,
                style,
              })),
            ),
          );
        }

        const created = await createControlledLink(fd);
        resetStudioWorkspace();
        setLinkResult(created);
      } else {
        const effectiveFormat: OutputFormat =
          docs.length > 1 ? "pdf_merged" : outputFormat;
        const fd = new FormData();
        docs.forEach((d) => fd.append("files", d.file));
        fd.append("recipient_name", cleanRecipient);
        fd.append("purpose", cleanPurpose);
        fd.append("context_mode", contextMode);
        fd.append("output_format", effectiveFormat);
        const exportRedactions = docs.flatMap((doc, fileIndex) =>
          doc.redactions.map(({ field_label, x, y, w, h, style }) => ({
            field_label,
            x,
            y,
            w,
            h,
            style,
            file_index: fileIndex,
          })),
        );
        if (exportRedactions.length > 0) {
          fd.append("redactions", JSON.stringify(exportRedactions));
        }

        const exported = await exportProtectedDocument(fd);
        triggerBrowserDownload(exported.blob, exported.filename);
        resetStudioWorkspace();
        setExportResult({
          trackingId: exported.trackingId,
          sha256Hash: exported.sha256Hash,
          filename: exported.filename,
        });
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage("Terjadi kesalahan saat memproses dokumen. Silakan coba lagi.");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-dvh bg-[var(--bg-paper)] text-[var(--ink-primary)] flex flex-col">
      <AppNavbar />

      <main className="flex-1 max-w-[1280px] mx-auto w-full px-4 sm:px-6 py-6 sm:py-8 flex flex-col gap-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="font-serif text-[26px] sm:text-[28px] leading-[34px] tracking-[-0.01em] text-[var(--ink-primary)]">
            Protection Studio
          </h1>

          {activeDoc && !isSubmitting && (
            <Button
              variant="secondary"
              onClick={() => setPendingConfirm({ kind: "reset_studio" })}
            >
              Ganti Dokumen
            </Button>
          )}
        </div>

        {/* Hidden file inputs */}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png"
          onChange={(e) => handleFileInputChange(e, false)}
          className="sr-only"
          aria-label="Pilih berkas gambar"
        />
        <input
          ref={addMoreInputRef}
          type="file"
          accept="image/jpeg,image/png"
          multiple
          onChange={(e) => handleFileInputChange(e, true)}
          className="sr-only"
          aria-label="Tambah berkas gambar untuk PDF gabungan"
        />

        {!isSubmitting && exportResult && (
          <div
            role="status"
            className="bg-[var(--sem-green-tint)] border border-[#86efac] rounded-[16px] p-5 flex flex-col gap-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-sans text-[15px] font-semibold text-[var(--sem-green)]">
                Berhasil diunduh: {exportResult.filename}
              </p>
              <div className="flex items-center gap-2">
                <span className="font-mono text-[13px] font-semibold text-[var(--ink-primary)] bg-white px-2.5 py-1 rounded-[6px] border border-[var(--border-hairline)]">
                  {exportResult.trackingId}
                </span>
                <button
                  type="button"
                  aria-label="Tutup notifikasi ekspor"
                  onClick={() => setExportResult(null)}
                  className="w-8 h-8 rounded-[8px] inline-flex items-center justify-center text-[var(--ink-secondary)] hover:bg-white/70 hover:text-[var(--ink-primary)] transition-colors"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>
            <p className="font-sans text-[13px] text-[var(--ink-secondary)]">
              File diproses langsung di RAM dan tidak disimpan di server (Zero-Retention).
            </p>
            <div className="flex flex-wrap items-center justify-between gap-2 bg-white border border-[var(--border-hairline)] rounded-[10px] px-3 py-2">
              <span className="font-mono text-[12px] text-[var(--ink-secondary)] break-all">
                SHA-256: {exportResult.sha256Hash}
              </span>
              <button
                type="button"
                onClick={() => void handleCopy("sha256", exportResult.sha256Hash)}
                className="min-h-[36px] px-2.5 rounded-[8px] inline-flex items-center gap-1.5 text-[12px] font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-muted)]"
              >
                {copiedField === "sha256" ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[var(--sem-green)]" aria-hidden="true" />
                    <span>Tersalin</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Salin Hash</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        {isSubmitting ? (
          /* Processing State (Figma 19:718 right card) */
          <section
            aria-live="polite"
            className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[16px] p-6 sm:p-10"
          >
            <div className="bg-[var(--bg-paper)] border border-[var(--border-hairline)] rounded-[14px] py-14 px-6 flex flex-col items-center text-center gap-5 max-w-[640px] mx-auto">
              <img
                src={mascotJagaStamping}
                alt="Maskot Jaga sedang mengecap dokumen"
                width={96}
                height={96}
                className="w-[88px] h-[88px] block"
              />
              <h2 className="font-sans font-semibold text-[18px] text-[var(--ink-primary)]">
                Jaga sedang mengamankan dokumenmu...
              </h2>
              <ul className="flex flex-col gap-2 text-left font-sans text-[14px] text-[var(--ink-secondary)]">
                <li className="flex items-center gap-2.5">
                  <span className="w-2 h-2 rounded-full bg-[var(--sem-green)]" aria-hidden="true" />
                  <span>Menghapus data GPS, kamera &amp; waktu</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <span className="w-2 h-2 rounded-full bg-[var(--sem-green)]" aria-hidden="true" />
                  <span>
                    Membakar{" "}
                    {mode === "controlled_link"
                      ? activeRedactions.length
                      : totalRedactionsCount}{" "}
                    area sensor permanen ke piksel
                  </span>
                </li>
                <li className="flex items-center gap-2.5 font-medium text-[var(--sem-blue)]">
                  <span className="w-2 h-2 rounded-full bg-[var(--sem-blue)]" aria-hidden="true" />
                  <span>Mencetak tanda air &amp; kode pelacakan...</span>
                </li>
              </ul>
              <Button variant="primary" disabled className="min-w-[200px]">
                Sedang Memproses...
              </Button>
            </div>
          </section>
        ) : !activeDoc ? (
          /* Empty Upload State (Figma 19:718 left card) */
          <section className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[16px] p-5 sm:p-8">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDraggingFile(true);
              }}
              onDragLeave={() => setIsDraggingFile(false)}
              onDrop={handleDrop}
              className={`rounded-[14px] border-2 border-dashed py-14 px-6 flex flex-col items-center text-center gap-4 transition-colors ${
                isDraggingFile
                  ? "border-[var(--sem-blue)] bg-[var(--sem-blue-tint)]/40"
                  : "border-[#d6d1c4] bg-[var(--bg-paper)]"
              }`}
            >
              <img
                src={mascotJagaIdle}
                alt="Maskot Jaga siap memeriksa dokumen"
                width={88}
                height={88}
                className="w-[88px] h-[88px] block"
              />
              <div className="flex flex-col gap-1.5 max-w-[440px]">
                <h2 className="font-sans font-semibold text-[18px] text-[var(--ink-primary)]">
                  Unggah Foto e-KTP atau Dokumen
                </h2>
                <p className="font-sans text-[14px] leading-[22px] text-[var(--ink-secondary)]">
                  Format JPG atau PNG, maksimal 10 MB. Info GPS &amp; kamera diperiksa
                  otomatis sebelum diproses.
                </p>
              </div>

              {errorMessage && (
                <div
                  role="alert"
                  className="max-w-[440px] w-full bg-[var(--sem-red-tint)] border border-[var(--sem-red)]/30 rounded-[12px] px-4 py-3 flex items-start gap-2.5 text-left text-[13px] text-[var(--sem-red)]"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{errorMessage}</span>
                </div>
              )}

              <div className="flex items-center justify-center mt-1 w-full sm:w-auto">
                <Button
                  variant="primary"
                  disabled={isInspecting}
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full sm:w-auto min-w-[160px]"
                >
                  {isInspecting ? "Memeriksa EXIF..." : "Pilih File"}
                </Button>
              </div>
            </div>
          </section>
        ) : (
          /* Active 2-Column Studio Workspace (Figma 19:390 & 19:552) */
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Column: Canvas + EXIF + Multi-Doc Bar */}
            <div className="lg:col-span-8 flex flex-col gap-4">
              <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[16px] p-4 sm:p-5 flex flex-col gap-4">
                {/* Top Toolbar */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div
                    role="group"
                    aria-label="Gaya sensor piksel"
                    className="inline-flex items-center gap-1.5"
                  >
                    <button
                      type="button"
                      aria-pressed={redactionStyle === "solid"}
                      onClick={() => handleStyleChange("solid")}
                      className={`min-h-[44px] px-3.5 rounded-[10px] font-sans text-[13px] font-medium border transition-colors ${
                        redactionStyle === "solid"
                          ? "bg-[var(--bg-muted)] text-[var(--ink-primary)] border-[#d6d1c4] font-semibold"
                          : "bg-[var(--bg-surface)] text-[var(--ink-secondary)] border-[var(--border-hairline)] hover:text-[var(--ink-primary)]"
                      }`}
                    >
                      Blok Pekat
                    </button>
                    <button
                      type="button"
                      aria-pressed={redactionStyle === "pixelate"}
                      onClick={() => handleStyleChange("pixelate")}
                      className={`min-h-[44px] px-3.5 rounded-[10px] font-sans text-[13px] font-medium border transition-colors ${
                        redactionStyle === "pixelate"
                          ? "bg-[var(--bg-muted)] text-[var(--ink-primary)] border-[#d6d1c4] font-semibold"
                          : "bg-[var(--bg-surface)] text-[var(--ink-secondary)] border-[var(--border-hairline)] hover:text-[var(--ink-primary)]"
                      }`}
                    >
                      Buram
                    </button>
                  </div>

                  {activeRedactions.length > 0 && (
                    <button
                      type="button"
                      onClick={() => updateActiveDocRedactions(() => [])}
                      className="min-h-[40px] px-3 rounded-[10px] font-sans text-[13px] font-medium text-[var(--ink-secondary)] hover:text-[var(--sem-red)] hover:bg-[var(--sem-red-tint)]/60 transition-colors"
                    >
                      Hapus Semua Sensor ({activeRedactions.length})
                    </button>
                  )}
                </div>

                {/* Interactive Redaction Canvas */}
                <RedactionCanvas
                  key={activeDoc.id}
                  imageUrl={activeDoc.previewUrl}
                  imageAlt={`Pratinjau ${activeDoc.file.name}`}
                  redactions={activeRedactions}
                  activeStyle={redactionStyle}
                  contextMode={contextMode}
                  recipientName={recipientName}
                  purpose={purpose}
                  onAddBox={(box) =>
                    updateActiveDocRedactions((prev) => [...prev, box])
                  }
                  onMoveBox={(id, x, y) =>
                    updateActiveDocRedactions((prev) =>
                      prev.map((b) => (b.id === id ? { ...b, x, y } : b)),
                    )
                  }
                  onRemoveBox={(id) =>
                    updateActiveDocRedactions((prev) =>
                      prev.filter((b) => b.id !== id),
                    )
                  }
                />

                {/* Real EXIF Inspection Strip */}
                <div className="bg-[var(--bg-paper)] border border-[var(--border-hairline)] rounded-[12px] px-4 py-3 flex flex-col gap-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-sans text-[13px] font-semibold text-[var(--ink-primary)]">
                      Inspeksi Berkas ({activeDoc.inspect.width} x{" "}
                      {activeDoc.inspect.height} px ·{" "}
                      {formatFileSize(activeDoc.inspect.size_bytes)})
                    </span>
                  </div>

                  {activeDoc.inspect.findings.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {activeDoc.inspect.findings.map((f, idx) => (
                        <span
                          key={`${f.category}-${idx}`}
                          className="px-2.5 py-1 rounded-[6px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] font-sans text-[12px] text-[var(--ink-secondary)]"
                        >
                          <strong className="font-semibold text-[var(--ink-primary)]">
                            {f.category}:
                          </strong>{" "}
                          {f.value}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Multi-Doc PDF Merge Strip (Figma 19:552 bottom bar) */}
              {mode === "protected_export" && (
                <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[16px] px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-sans text-[13px] font-semibold text-[var(--ink-primary)]">
                      Gabung ke 1 PDF ({docs.length}/{MAX_EXPORT_FILES}):
                    </span>
                    {docs.map((d, idx) => {
                      const isCurrent = idx === activeDocIndex;
                      return (
                        <div
                          key={d.id}
                          className={`inline-flex items-center gap-1.5 min-h-[36px] pl-3 pr-2 rounded-[8px] border text-[13px] ${
                            isCurrent
                              ? "bg-[var(--sem-blue-tint)] border-[var(--sem-blue)] text-[var(--sem-blue)] font-semibold"
                              : "bg-[var(--bg-paper)] border-[var(--border-hairline)] text-[var(--ink-secondary)]"
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => setActiveDocIndex(idx)}
                            className="max-w-[150px] truncate text-left"
                          >
                            {idx + 1}. {d.file.name}
                          </button>
                          {docs.length > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                setPendingConfirm({
                                  kind: "remove_doc",
                                  id: d.id,
                                  filename: d.file.name,
                                })
                              }
                              aria-label={`Hapus ${d.file.name}`}
                              className="p-0.5 rounded hover:bg-black/10"
                            >
                              <X className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  <Button
                    variant="secondary"
                    disabled={docs.length >= MAX_EXPORT_FILES || isInspecting}
                    onClick={() => addMoreInputRef.current?.click()}
                    className="px-3.5 text-[13px]"
                  >
                    <Plus className="w-4 h-4" aria-hidden="true" />
                    <span>Tambah Dokumen</span>
                  </Button>
                </div>
              )}
            </div>

            {/* Right Column: Configuration Panel */}
            <form
              onSubmit={(e) => void handleSubmit(e)}
              noValidate
              className="lg:col-span-4 bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[16px] p-5 flex flex-col gap-4"
            >
              {/* Mode Switcher */}
              <div
                role="tablist"
                aria-label="Mode distribusi dokumen"
                className="bg-[var(--bg-muted)] p-1 rounded-[10px] grid grid-cols-2 gap-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === "controlled_link"}
                  onClick={() => {
                    setMode("controlled_link");
                    setErrorMessage(null);
                  }}
                  className={`min-h-[42px] rounded-[8px] font-sans text-[13px] inline-flex items-center justify-center gap-2 transition-colors ${
                    mode === "controlled_link"
                      ? "bg-[var(--bg-surface)] text-[var(--ink-primary)] font-semibold shadow-sm"
                      : "text-[var(--ink-secondary)] font-medium hover:text-[var(--ink-primary)]"
                  }`}
                >
                  <span
                    className={`w-2 h-2 rounded-full ${
                      mode === "controlled_link"
                        ? "bg-[var(--sem-blue)]"
                        : "bg-[var(--ink-muted)]/60"
                    }`}
                    aria-hidden="true"
                  />
                  <span>Controlled Link</span>
                </button>

                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === "protected_export"}
                  onClick={() => {
                    setMode("protected_export");
                    setErrorMessage(null);
                  }}
                  className={`min-h-[42px] rounded-[8px] font-sans text-[13px] inline-flex items-center justify-center gap-2 transition-colors ${
                    mode === "protected_export"
                      ? "bg-[var(--bg-surface)] text-[var(--ink-primary)] font-semibold shadow-sm"
                      : "text-[var(--ink-secondary)] font-medium hover:text-[var(--ink-primary)]"
                  }`}
                >
                  <span
                    className={`w-2 h-2 rounded-full ${
                      mode === "protected_export"
                        ? "bg-[var(--sem-green)]"
                        : "bg-[var(--ink-muted)]/60"
                    }`}
                    aria-hidden="true"
                  />
                  <span>Protected Export</span>
                </button>
              </div>

              {/* Gaya Tanda Air */}
              <div className="flex flex-col gap-2">
                <span className="font-sans text-[13px] font-semibold text-[var(--ink-primary)]">
                  Gaya Tanda Air
                </span>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    aria-pressed={contextMode === "formal"}
                    onClick={() => setContextMode("formal")}
                    className={`min-h-[68px] p-3 rounded-[10px] border text-left flex flex-col justify-center gap-0.5 transition-colors ${
                      contextMode === "formal"
                        ? "bg-[var(--sem-blue-tint)] border-[var(--sem-blue)]"
                        : "bg-[var(--bg-paper)] border-[var(--border-hairline)] hover:border-[#cbd5e1]"
                    }`}
                  >
                    <span
                      className={`font-sans text-[13px] font-semibold ${
                        contextMode === "formal"
                          ? "text-[var(--sem-blue)]"
                          : "text-[var(--ink-primary)]"
                      }`}
                    >
                      Ramah Verifikasi
                    </span>
                    <span className="font-sans text-[11px] leading-[15px] text-[var(--ink-secondary)]">
                      NIK &amp; Nama tetap terbaca
                    </span>
                  </button>

                  <button
                    type="button"
                    aria-pressed={contextMode === "full_protection"}
                    onClick={() => setContextMode("full_protection")}
                    className={`min-h-[68px] p-3 rounded-[10px] border text-left flex flex-col justify-center gap-0.5 transition-colors ${
                      contextMode === "full_protection"
                        ? "bg-[var(--sem-blue-tint)] border-[var(--sem-blue)]"
                        : "bg-[var(--bg-paper)] border-[var(--border-hairline)] hover:border-[#cbd5e1]"
                    }`}
                  >
                    <span
                      className={`font-sans text-[13px] font-semibold ${
                        contextMode === "full_protection"
                          ? "text-[var(--sem-blue)]"
                          : "text-[var(--ink-primary)]"
                      }`}
                    >
                      Proteksi Penuh
                    </span>
                    <span className="font-sans text-[11px] leading-[15px] text-[var(--ink-secondary)]">
                      Tanda air penuh menyilang
                    </span>
                  </button>
                </div>
              </div>

              {/* Recipient & Purpose */}
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="studio-recipient"
                  className="font-sans text-[13px] font-semibold text-[var(--ink-primary)]"
                >
                  {mode === "protected_export"
                    ? "Nama Penerima / Formulir"
                    : "Nama Penerima"}
                </label>
                <input
                  id="studio-recipient"
                  type="text"
                  value={recipientName}
                  onChange={(e) => setRecipientName(e.target.value)}
                  placeholder="Contoh: HRD PT Nusantara"
                  className="min-h-[44px] w-full rounded-[10px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] px-3.5 text-[14px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]/70 focus:border-[var(--sem-blue)] focus:border-2 focus:outline-none"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="studio-purpose"
                  className="font-sans text-[13px] font-semibold text-[var(--ink-primary)]"
                >
                  Keperluan Pengiriman
                </label>
                <input
                  id="studio-purpose"
                  type="text"
                  value={purpose}
                  onChange={(e) => setPurpose(e.target.value)}
                  placeholder="Contoh: Lamaran Kerja"
                  className="min-h-[44px] w-full rounded-[10px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] px-3.5 text-[14px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]/70 focus:border-[var(--sem-blue)] focus:border-2 focus:outline-none"
                />
              </div>

              {mode === "controlled_link" ? (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="flex flex-col gap-1.5">
                      <label
                        htmlFor="studio-max-views"
                        className="font-sans text-[13px] font-semibold text-[var(--ink-primary)]"
                      >
                        Batas Kuota Buka
                      </label>
                      <select
                        id="studio-max-views"
                        value={maxViews}
                        onChange={(e) => setMaxViews(e.target.value)}
                        className="min-h-[44px] w-full rounded-[10px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] px-3 text-[14px] text-[var(--ink-primary)]"
                      >
                        <option value="1">1 kali buka</option>
                        <option value="2">2 kali buka</option>
                        <option value="3">3 kali buka</option>
                        <option value="5">5 kali buka</option>
                        <option value="10">10 kali buka</option>
                      </select>
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <label
                        htmlFor="studio-expires"
                        className="font-sans text-[13px] font-semibold text-[var(--ink-primary)]"
                      >
                        Masa Berlaku
                      </label>
                      <select
                        id="studio-expires"
                        value={expiresInHours}
                        onChange={(e) => setExpiresInHours(e.target.value)}
                        className="min-h-[44px] w-full rounded-[10px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] px-3 text-[14px] text-[var(--ink-primary)]"
                      >
                        <option value="1">1 Jam</option>
                        <option value="6">6 Jam</option>
                        <option value="24">24 Jam</option>
                        <option value="72">3 Hari</option>
                        <option value="168">7 Hari</option>
                      </select>
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="studio-pin"
                      className="font-sans text-[13px] font-semibold text-[var(--ink-primary)]"
                    >
                      PIN Akses (Opsional)
                    </label>
                    <input
                      id="studio-pin"
                      type="text"
                      inputMode="numeric"
                      maxLength={8}
                      value={pin}
                      onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
                      placeholder="4 sampai 8 digit angka"
                      className="min-h-[44px] w-full rounded-[10px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] px-3.5 font-mono text-[14px] text-[var(--ink-primary)] placeholder:font-sans placeholder:text-[var(--ink-muted)]/70 focus:border-[var(--sem-blue)] focus:border-2 focus:outline-none"
                    />
                  </div>

                  {errorMessage && (
                    <div
                      role="alert"
                      className="bg-[var(--sem-red-tint)] border border-[var(--sem-red)]/30 rounded-[10px] px-3.5 py-2.5 flex items-start gap-2 text-[13px] text-[var(--sem-red)]"
                    >
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                      <span>{errorMessage}</span>
                    </div>
                  )}

                  <Button type="submit" variant="primary" className="w-full mt-1">
                    Buat Tautan
                  </Button>
                </>
              ) : (
                <>
                  <div className="flex flex-col gap-2">
                    <span className="font-sans text-[13px] font-semibold text-[var(--ink-primary)]">
                      Format File Keluaran
                    </span>
                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        disabled={docs.length > 1}
                        aria-pressed={outputFormat === "image_jpeg" && docs.length === 1}
                        onClick={() => setOutputFormat("image_jpeg")}
                        className={`min-h-[44px] rounded-[10px] border font-sans text-[13px] font-semibold transition-colors ${
                          outputFormat === "image_jpeg" && docs.length === 1
                            ? "bg-[var(--sem-green-tint)] border-[var(--sem-green)] text-[var(--sem-green)]"
                            : "bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--ink-secondary)]"
                        } disabled:opacity-50`}
                      >
                        JPG
                      </button>
                      <button
                        type="button"
                        aria-pressed={outputFormat !== "image_jpeg" || docs.length > 1}
                        onClick={() =>
                          setOutputFormat(docs.length > 1 ? "pdf_merged" : "pdf_single")
                        }
                        className={`min-h-[44px] rounded-[10px] border font-sans text-[13px] font-semibold transition-colors ${
                          outputFormat !== "image_jpeg" || docs.length > 1
                            ? "bg-[var(--sem-green-tint)] border-[var(--sem-green)] text-[var(--sem-green)]"
                            : "bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--ink-secondary)]"
                        }`}
                      >
                        {docs.length > 1 ? `PDF (${docs.length} Dok)` : "PDF"}
                      </button>
                    </div>
                  </div>

                  {errorMessage && (
                    <div
                      role="alert"
                      className="bg-[var(--sem-red-tint)] border border-[var(--sem-red)]/30 rounded-[10px] px-3.5 py-2.5 flex items-start gap-2 text-[13px] text-[var(--sem-red)]"
                    >
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                      <span>{errorMessage}</span>
                    </div>
                  )}

                  <Button type="submit" variant="navy" className="w-full mt-1">
                    {outputFormat === "image_jpeg" && docs.length === 1
                      ? "Unduh JPG"
                      : "Unduh PDF"}
                  </Button>
                </>
              )}
            </form>
          </div>
        )}
      </main>

      {/* Controlled Link Created Modal */}
      {linkResult && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="link-created-title"
          className="fixed inset-0 z-50 bg-[#13233a]/50 flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setLinkResult(null);
          }}
        >
          <div
            data-lenis-prevent
            className="w-full max-w-[480px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[20px] shadow-[var(--shadow-popover)] p-6 flex flex-col gap-5 max-h-[90dvh] overflow-y-auto"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="inline-block px-2.5 py-0.5 rounded-[6px] bg-[var(--sem-green-tint)] text-[var(--sem-green)] font-sans text-[12px] font-semibold">
                  Tautan Terkendali Aktif
                </span>
                <h2
                  id="link-created-title"
                  className="font-serif text-[24px] leading-[30px] text-[var(--ink-primary)] mt-1.5"
                >
                  Siap dibagikan ke penerima
                </h2>
              </div>
              <button
                type="button"
                aria-label="Tutup dialog"
                onClick={() => setLinkResult(null)}
                className="min-h-[44px] min-w-[44px] rounded-[10px] inline-flex items-center justify-center text-[var(--ink-secondary)] hover:bg-[var(--bg-muted)]"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="flex flex-col items-center gap-3 bg-[var(--bg-paper)] border border-[var(--border-hairline)] rounded-[14px] p-4">
              <img
                src={linkResult.qr_code_data_url}
                alt={`Kode QR untuk tautan ${linkResult.tracking_id}`}
                width={200}
                height={200}
                className="w-[200px] h-[200px] block rounded-[8px] bg-white p-2 border border-[var(--border-hairline)]"
              />
              <span className="font-mono text-[13px] font-semibold text-[var(--sem-purple)] bg-[var(--sem-purple-tint)] px-3 py-1 rounded-[6px]">
                Tracking ID: {linkResult.tracking_id}
              </span>
            </div>

            <div className="flex flex-col gap-2">
              <span className="font-sans text-[12px] font-semibold text-[var(--ink-muted)]">
                Tautan Berbagi
              </span>
              <div className="flex items-center gap-2 bg-[var(--bg-paper)] border border-[var(--border-hairline)] rounded-[10px] pl-3 pr-1.5 py-1.5">
                <span className="font-mono text-[12px] text-[var(--ink-primary)] truncate flex-1">
                  {linkResult.share_url}
                </span>
                <Button
                  variant="secondary"
                  onClick={() => void handleCopy("share_url", linkResult.share_url)}
                  className="px-3 text-[13px]"
                >
                  {copiedField === "share_url" ? (
                    <>
                      <Check className="w-4 h-4 text-[var(--sem-green)]" aria-hidden="true" />
                      <span>Tersalin</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4" aria-hidden="true" />
                      <span>Salin Tautan</span>
                    </>
                  )}
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 text-[13px]">
              <div className="bg-[var(--bg-paper)] border border-[var(--border-hairline)] rounded-[10px] p-3">
                <p className="text-[var(--ink-muted)] text-[12px]">Batas Kuota</p>
                <p className="font-semibold text-[var(--ink-primary)] mt-0.5">
                  {linkResult.max_views} kali buka
                </p>
              </div>
              <div className="bg-[var(--bg-paper)] border border-[var(--border-hairline)] rounded-[10px] p-3">
                <p className="text-[var(--ink-muted)] text-[12px]">Proteksi PIN</p>
                <p className="font-semibold text-[var(--ink-primary)] mt-0.5">
                  {linkResult.requires_pin ? "Aktif (Wajib PIN)" : "Tanpa PIN"}
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 pt-1">
              <a
                href={linkResult.qr_code_data_url}
                download={`qr-${linkResult.tracking_id.toLowerCase()}.png`}
                className="min-h-[44px] px-4 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--ink-primary)] font-sans text-[14px] font-semibold inline-flex items-center justify-center gap-2 hover:bg-[var(--bg-muted)]"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                <span>Unduh QR</span>
              </a>
              <ButtonLink to="/dashboard" variant="primary" className="flex-1">
                Lihat di Dashboard
              </ButtonLink>
              <Link
                to="/studio"
                onClick={(e) => {
                  e.preventDefault();
                  setLinkResult(null);
                }}
                className="sr-only"
              >
                Tutup
              </Link>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={pendingConfirm !== null}
        title={
          pendingConfirm?.kind === "reset_studio"
            ? "Ganti dokumen saat ini?"
            : pendingConfirm?.kind === "remove_doc"
              ? "Hapus dokumen dari daftar?"
              : ""
        }
        description={
          pendingConfirm?.kind === "reset_studio"
            ? "Dokumen, area sensor, dan isian formulir yang sedang dibuka akan dihapus dari kanvas."
            : pendingConfirm?.kind === "remove_doc"
              ? `Berkas ${pendingConfirm.filename} akan dihapus dari daftar PDF gabungan.`
              : ""
        }
        confirmLabel={
          pendingConfirm?.kind === "reset_studio" ? "Ya, Ganti" : "Ya, Hapus"
        }
        tone="danger"
        onConfirm={() => {
          if (!pendingConfirm) return;
          if (pendingConfirm.kind === "reset_studio") {
            resetStudioWorkspace();
          } else if (pendingConfirm.kind === "remove_doc") {
            handleRemoveDoc(pendingConfirm.id);
          }
          setPendingConfirm(null);
        }}
        onCancel={() => setPendingConfirm(null)}
      />
    </div>
  );
}

