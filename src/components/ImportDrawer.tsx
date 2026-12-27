import { useEffect, useRef, useState } from 'react';
import { Upload, X } from 'lucide-react';
import { DEFAULT_RESOURCE_LIMITS } from '../core/schemas';

interface ImportDrawerProps {
  open: boolean;
  onClose: () => void;
  onFilesSelected: (files: FileList) => Promise<void>;
}

export function ImportDrawer({ open, onClose, onFilesSelected }: ImportDrawerProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const processFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setBusy(true);
    try {
      await onFilesSelected(files);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-drawer-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55"
    >
      <div className="w-full max-w-lg border border-[var(--border-strong)] bg-[var(--surface-panel)] text-[var(--ink-primary)] p-6 space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="import-drawer-title" className="text-lg font-display font-semibold">
              Zero-Trust Local File Intake
            </h2>
            <p className="text-xs text-[var(--ink-secondary)] mt-1 leading-relaxed">
              Every file stays strictly on this device and passes path canonicalization, magic-byte inspection, SHA-256 hashing, and resource caps before entering the studio.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close import dialog"
            className="p-1.5 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            void processFiles(e.dataTransfer.files);
          }}
          className={`p-8 border border-dashed text-center space-y-3 studio-transition ${
            dragging
              ? 'border-[var(--ink-primary)] bg-[var(--surface-hover)]'
              : 'border-[var(--border-strong)] bg-[var(--surface-elevated)]/40'
          }`}
        >
          <Upload className="w-5 h-5 mx-auto text-[var(--ink-secondary)]" aria-hidden="true" />
          <p className="text-sm text-[var(--ink-primary)] font-medium">
            {busy ? 'Inspecting file headers…' : 'Drop design files or choose from disk'}
          </p>
          <p className="text-xs text-[var(--ink-muted)]">
            PNG · JPEG · WebP · SVG · PSD · AI · PDF · DOCX · XLSX · PPTX · ZIP · JSON
          </p>
          <div>
            <input
              ref={inputRef}
              type="file"
              multiple
              className="sr-only"
              onChange={(e) => void processFiles(e.target.files)}
            />
            <button
              type="button"
              disabled={busy}
              onClick={() => inputRef.current?.click()}
              className="px-4 py-2 text-xs font-medium bg-[var(--accent-primary)] text-[var(--accent-primary-ink)] hover:bg-[var(--accent-primary-hover)] disabled:opacity-60 studio-transition cursor-pointer"
            >
              Browse local files
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono-tabular text-[var(--ink-muted)]">
          <span>Max size: {Math.round(DEFAULT_RESOURCE_LIMITS.maxFileBytes / (1024 * 1024))} MiB</span>
          <span>Ratio cap: {DEFAULT_RESOURCE_LIMITS.maxDecompressionRatio}:1</span>
          <span>Timeout: {DEFAULT_RESOURCE_LIMITS.maxWorkerTimeoutMs / 1000}s</span>
        </div>
      </div>
    </div>
  );
}
