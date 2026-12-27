import { useCallback, useEffect, useRef, useState } from 'react';
import { Download, RotateCcw, Sparkles, Upload } from 'lucide-react';
import {
  DEFAULT_PHOTO_FLAT_OPTIONS,
  type FlatSymmetryMode,
  type PhotoToFlatOptions,
} from '../core/flatSketchTrace';
import { createSampleGarmentBitmap, type RgbaBuffer } from '../core/rasterEngine';
import { inspectUploadedFile } from '../core/securityGate';
import { runMediaWorkerTask } from '../core/workerClient';

interface PhotoToFlatPanelProps {
  showGrid: boolean;
  onAuditEvent: (
    event: string,
    code: string,
    severity: 'info' | 'warning' | 'blocked' | 'critical',
    summary: string
  ) => void;
  onRequestExport: (label: string, impact: string, onConfirm: () => void) => void;
}

const MAX_TRACE_EDGE = 520;

function rgbaToPngBlob(buf: RgbaBuffer): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const canvas = document.createElement('canvas');
    canvas.width = buf.width;
    canvas.height = buf.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      reject(new Error('Canvas context unavailable.'));
      return;
    }
    const clamped = new Uint8ClampedArray(buf.data.length);
    clamped.set(buf.data);
    ctx.putImageData(new ImageData(clamped, buf.width, buf.height), 0, 0);
    canvas.toBlob((blob) => {
      if (!blob) reject(new Error('PNG export failed.'));
      else resolve(blob);
    }, 'image/png');
  });
}

function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function PhotoToFlatPanel({
  showGrid,
  onAuditEvent,
  onRequestExport,
}: PhotoToFlatPanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [sourceName, setSourceName] = useState<string>('sample_overshirt_flatlay.png');
  const [sourceRgba, setSourceRgba] = useState<RgbaBuffer>(() => createSampleGarmentBitmap(360, 360));
  const [sourceUrl, setSourceUrl] = useState<string | null>(null);
  const [flatSvgUrl, setFlatSvgUrl] = useState<string | null>(null);
  const [flatSvgString, setFlatSvgString] = useState<string>('');
  const [flatPngBuffer, setFlatPngBuffer] = useState<RgbaBuffer | null>(null);
  const [compareMode, setCompareMode] = useState<'split' | 'flat' | 'original'>('split');
  const [opts, setOpts] = useState<PhotoToFlatOptions>(DEFAULT_PHOTO_FLAT_OPTIONS);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [stats, setStats] = useState<{ segments: number; edges: number; ms: number; truncated: boolean }>({
    segments: 0,
    edges: 0,
    ms: 0,
    truncated: false,
  });

  // Render original source preview blob URL safely
  useEffect(() => {
    let active = true;
    let url: string | null = null;
    rgbaToPngBlob(sourceRgba)
      .then((blob) => {
        if (!active) return;
        url = URL.createObjectURL(blob);
        setSourceUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return url;
        });
      })
      .catch(() => {});
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [sourceRgba]);

  // Run Sobel/NMS flat-drawing tracer inside isolated Web Worker on changes
  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      setBusy(true);
      setErrorMsg(null);
      const copy = new Uint8Array(sourceRgba.data.byteLength);
      copy.set(sourceRgba.data);
      const buffer: ArrayBuffer = copy.buffer;

      runMediaWorkerTask({
        requestId: `flat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        action: 'PHOTO_TO_FLAT',
        width: sourceRgba.width,
        height: sourceRgba.height,
        buffer,
        options: opts,
      })
        .then((res) => {
          if (cancelled) return;
          if (!res.ok) {
            setErrorMsg(`${res.errorCode}: ${res.message}`);
            return;
          }
          if (res.action !== 'PHOTO_TO_FLAT') return;
          const svgBlob = new Blob([res.svg], { type: 'image/svg+xml' });
          const nextUrl = URL.createObjectURL(svgBlob);
          setFlatSvgString(res.svg);
          setFlatSvgUrl((prev) => {
            if (prev) URL.revokeObjectURL(prev);
            return nextUrl;
          });
          setFlatPngBuffer({
            width: res.width,
            height: res.height,
            data: new Uint8ClampedArray(res.buffer),
          });
          setStats({
            segments: res.segmentCount,
            edges: res.edgePixelCount,
            ms: res.durationMs,
            truncated: res.truncated,
          });
        })
        .finally(() => {
          if (!cancelled) setBusy(false);
        });
    }, 90);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [sourceRgba, opts]);

  const handleUploadPhoto = useCallback(
    async (file: File) => {
      setErrorMsg(null);
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const check = await inspectUploadedFile({
          id: `flat_up_${Date.now()}`,
          rawName: file.name,
          bytes,
          reportedMime: file.type,
        });
        if (check.status !== 'accepted') {
          setErrorMsg(`${check.record.errorCode}: ${check.record.reason}`);
          onAuditEvent(
            'PHOTO_FLAT_REJECTED',
            check.record.errorCode,
            'blocked',
            `Rejected photo upload "${check.record.originalName}": ${check.record.reason}`
          );
          return;
        }
        const mime = check.asset.detectedMime;
        if (mime !== 'image/png' && mime !== 'image/jpeg' && mime !== 'image/webp') {
          setErrorMsg(`Expected PNG, JPEG, or WebP garment photo (detected ${check.asset.magicSignature}).`);
          return;
        }

        const blobUrl = URL.createObjectURL(new Blob([bytes], { type: mime }));
        try {
          const img = new Image();
          await new Promise<void>((resolve, reject) => {
            img.onload = () => resolve();
            img.onerror = () => reject(new Error('Image failed to decode safely.'));
            img.src = blobUrl;
          });
          const scale = Math.min(1, MAX_TRACE_EDGE / Math.max(img.naturalWidth, img.naturalHeight));
          const tw = Math.max(32, Math.round(img.naturalWidth * scale));
          const th = Math.max(32, Math.round(img.naturalHeight * scale));
          const canvas = document.createElement('canvas');
          canvas.width = tw;
          canvas.height = th;
          const ctx = canvas.getContext('2d');
          if (!ctx) throw new Error('Canvas unavailable.');
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, tw, th);
          ctx.drawImage(img, 0, 0, tw, th);
          const pixels = ctx.getImageData(0, 0, tw, th);
          setSourceName(check.asset.displayName);
          setSourceRgba({ width: tw, height: th, data: new Uint8ClampedArray(pixels.data) });
          onAuditEvent(
            'PHOTO_FLAT_LOADED',
            'OK',
            'info',
            `Loaded garment photo "${check.asset.displayName}" (${tw}×${th}) for offline flat-drawing trace.`
          );
        } finally {
          URL.revokeObjectURL(blobUrl);
        }
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to process uploaded image.');
      }
    },
    [onAuditEvent]
  );

  const handleLoadSample = () => {
    setSourceName('sample_overshirt_flatlay.png');
    setSourceRgba(createSampleGarmentBitmap(360, 360));
    setOpts(DEFAULT_PHOTO_FLAT_OPTIONS);
  };

  const baseName = sourceName.replace(/\.[^.]+$/, '') || 'garment';

  const handleExportSvg = () => {
    if (!flatSvgString) return;
    const outFile = `${baseName}_flat_drawing.svg`;
    onRequestExport('Export traced flat-drawing SVG', outFile, () => {
      downloadBlob(new Blob([flatSvgString], { type: 'image/svg+xml' }), outFile);
      onAuditEvent('PHOTO_FLAT_EXPORTED', 'SVG', 'info', `Exported ${outFile} locally (zero egress).`);
    });
  };

  const handleExportPng = () => {
    if (!flatPngBuffer) return;
    const outFile = `${baseName}_flat_drawing.png`;
    onRequestExport('Export traced flat-drawing PNG', outFile, () => {
      rgbaToPngBlob(flatPngBuffer)
        .then((blob) => {
          downloadBlob(blob, outFile);
          onAuditEvent('PHOTO_FLAT_EXPORTED', 'PNG', 'info', `Exported ${outFile} locally (zero egress).`);
        })
        .catch(() => setErrorMsg('PNG export failed.'));
    });
  };

  return (
    <div className="flex flex-col gap-4 flex-1">
      {/* Action Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--border-hairline)]">
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleUploadPhoto(f);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[var(--accent-primary)] text-[var(--accent-primary-ink)] hover:bg-[var(--accent-primary-hover)] studio-transition whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" aria-hidden="true" />
            Upload Garment Photo
          </button>
          <button
            type="button"
            onClick={handleLoadSample}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs border border-[var(--border-hairline)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-hover)] studio-transition whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            Sample Photo
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Comparison view"
            className="flex items-center border border-[var(--border-hairline)] bg-[var(--surface-panel)] p-0.5"
          >
            {(
              [
                { id: 'split', label: 'Side-by-Side' },
                { id: 'flat', label: 'Flat Only' },
                { id: 'original', label: 'Photo' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setCompareMode(item.id)}
                className={`px-2.5 py-1 text-xs whitespace-nowrap shrink-0 studio-transition cursor-pointer ${
                  compareMode === item.id
                    ? 'bg-[var(--surface-elevated)] text-[var(--ink-primary)] font-medium'
                    : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleExportSvg}
            disabled={!flatSvgString}
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs border border-[var(--border-strong)] text-[var(--ink-primary)] hover:bg-[var(--surface-hover)] disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            SVG
          </button>
          <button
            type="button"
            onClick={handleExportPng}
            disabled={!flatPngBuffer}
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs border border-[var(--border-strong)] text-[var(--ink-primary)] hover:bg-[var(--surface-hover)] disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            PNG
          </button>
        </div>
      </div>

      {errorMsg && (
        <div role="alert" className="px-3.5 py-2 text-xs border border-[var(--signal-blocked)] bg-[var(--signal-blocked-bg)] text-[var(--signal-blocked)]">
          {errorMsg}
        </div>
      )}

      {/* Workspace Grid: Drafting Preview + Controls */}
      <div className="grid grid-cols-1 xl:grid-cols-[1fr_270px] gap-4 flex-1 min-h-[420px]">
        <div
          className={`relative border border-[var(--border-hairline)] overflow-hidden p-4 flex items-center justify-center ${
            showGrid ? 'drafting-grid' : 'drafting-plain'
          }`}
        >
          <div className="w-full h-full grid gap-4 items-center" style={{ gridTemplateColumns: compareMode === 'split' ? 'repeat(auto-fit, minmax(220px, 1fr))' : '1fr' }}>
            {(compareMode === 'split' || compareMode === 'original') && (
              <figure className="flex flex-col items-center gap-2">
                <div className="w-full max-w-[380px] aspect-square border border-[var(--border-hairline)] bg-[#F7F5F0] flex items-center justify-center overflow-hidden">
                  {sourceUrl && (
                    <img
                      src={sourceUrl}
                      alt={`Original garment photo: ${sourceName}`}
                      className="w-full h-full object-contain"
                    />
                  )}
                </div>
                <figcaption className="text-[11px] font-mono-tabular text-[var(--canvas-ink-muted)] truncate max-w-full">
                  SOURCE · {sourceName} ({sourceRgba.width}×{sourceRgba.height})
                </figcaption>
              </figure>
            )}

            {(compareMode === 'split' || compareMode === 'flat') && (
              <figure className="flex flex-col items-center gap-2">
                <div className="w-full max-w-[380px] aspect-square border border-[var(--border-hairline)] bg-[#FBF9F5] flex items-center justify-center overflow-hidden">
                  {flatSvgUrl && (
                    <img
                      src={flatSvgUrl}
                      alt="Generated technical flat line drawing from garment photo"
                      className="w-full h-full object-contain"
                    />
                  )}
                </div>
                <figcaption className="text-[11px] font-mono-tabular text-[var(--canvas-ink-muted)]">
                  {busy
                    ? 'TRACING IN SANDBOXED WORKER…'
                    : `FLAT VECTOR · ${stats.segments.toLocaleString()} strokes · ${stats.ms} ms${stats.truncated ? ' (capped)' : ''}`}
                </figcaption>
              </figure>
            )}
          </div>
        </div>

        {/* Trace Parameters Panel */}
        <aside className="border border-[var(--border-hairline)] bg-[var(--surface-panel)] p-4 flex flex-col justify-between gap-4">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-medium text-[var(--ink-primary)]">Offline Line-Art Tracer</h3>
              <button
                type="button"
                onClick={() => setOpts(DEFAULT_PHOTO_FLAT_OPTIONS)}
                title="Reset tracer defaults"
                className="p-1 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            <label className="block space-y-1">
              <div className="flex justify-between text-[11px]">
                <span className="text-[var(--ink-secondary)]">Edge sensitivity</span>
                <span className="font-mono-tabular text-[var(--ink-primary)]">{opts.threshold}</span>
              </div>
              <input
                type="range"
                min={10}
                max={85}
                value={opts.threshold}
                onChange={(e) => setOpts((o) => ({ ...o, threshold: Number(e.target.value) }))}
                className="w-full accent-[var(--ink-primary)]"
              />
            </label>

            <label className="block space-y-1">
              <div className="flex justify-between text-[11px]">
                <span className="text-[var(--ink-secondary)]">Fabric smoothing</span>
                <span className="font-mono-tabular text-[var(--ink-primary)]">{opts.smoothingPasses}×</span>
              </div>
              <input
                type="range"
                min={0}
                max={3}
                step={1}
                value={opts.smoothingPasses}
                onChange={(e) => setOpts((o) => ({ ...o, smoothingPasses: Number(e.target.value) }))}
                className="w-full accent-[var(--ink-primary)]"
              />
            </label>

            <label className="block space-y-1">
              <div className="flex justify-between text-[11px]">
                <span className="text-[var(--ink-secondary)]">Background cutout</span>
                <span className="font-mono-tabular text-[var(--ink-primary)]">{opts.bgCutoff}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={opts.bgCutoff}
                onChange={(e) => setOpts((o) => ({ ...o, bgCutoff: Number(e.target.value) }))}
                className="w-full accent-[var(--ink-primary)]"
              />
            </label>

            <label className="block space-y-1">
              <div className="flex justify-between text-[11px]">
                <span className="text-[var(--ink-secondary)]">Line weight</span>
                <span className="font-mono-tabular text-[var(--ink-primary)]">{opts.lineWeight.toFixed(2)} px</span>
              </div>
              <input
                type="range"
                min={0.7}
                max={2.6}
                step={0.05}
                value={opts.lineWeight}
                onChange={(e) => setOpts((o) => ({ ...o, lineWeight: Number(e.target.value) }))}
                className="w-full accent-[var(--ink-primary)]"
              />
            </label>

            <label className="block space-y-1">
              <div className="flex justify-between text-[11px]">
                <span className="text-[var(--ink-secondary)]">Speckle cleanup</span>
                <span className="font-mono-tabular text-[var(--ink-primary)]">{opts.speckleFilter}</span>
              </div>
              <input
                type="range"
                min={0}
                max={8}
                step={1}
                value={opts.speckleFilter}
                onChange={(e) => setOpts((o) => ({ ...o, speckleFilter: Number(e.target.value) }))}
                className="w-full accent-[var(--ink-primary)]"
              />
            </label>

            <div className="space-y-1.5">
              <span className="block text-[11px] text-[var(--ink-secondary)]">Flat-lay symmetry mirror</span>
              <div className="grid grid-cols-3 gap-1">
                {(
                  [
                    { id: 'none', label: 'Off' },
                    { id: 'left_to_right', label: 'L → R' },
                    { id: 'right_to_left', label: 'R → L' },
                  ] as ReadonlyArray<{ id: FlatSymmetryMode; label: string }>
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setOpts((o) => ({ ...o, symmetry: m.id }))}
                    className={`py-1.5 text-[11px] border cursor-pointer studio-transition ${
                      opts.symmetry === m.id
                        ? 'border-[var(--border-strong)] bg-[var(--surface-elevated)] text-[var(--ink-primary)] font-medium'
                        : 'border-[var(--border-hairline)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={() => setOpts((o) => ({ ...o, invert: !o.invert }))}
              className={`w-full py-2 text-xs border cursor-pointer studio-transition ${
                opts.invert
                  ? 'border-[var(--border-strong)] bg-[var(--surface-elevated)] text-[var(--ink-primary)]'
                  : 'border-[var(--border-hairline)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
              }`}
            >
              {opts.invert ? 'Ink: White on Charcoal' : 'Ink: Black on Paper'}
            </button>
          </div>

          <p className="text-[11px] leading-relaxed text-[var(--ink-muted)] pt-3 border-t border-[var(--border-hairline)]">
            100% local edge extraction runs inside an isolated Web Worker with zero cloud upload. Best results: flat-lay garment shot on plain light wall.
          </p>
        </aside>
      </div>
    </div>
  );
}
