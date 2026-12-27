import { useEffect, useRef, useState } from 'react';
import { Download, FileSearch, Play, RotateCcw, Upload } from 'lucide-react';
import {
  DEFAULT_RASTER_PARAMS,
  createSampleGarmentBitmap,
  type RasterEditParams,
  type RgbaBuffer,
} from '../core/rasterEngine';
import { runMediaWorkerTask } from '../core/workerClient';
import { inspectUploadedFile } from '../core/securityGate';

interface MediaStudioViewProps {
  onAuditEvent: (event: string, code: string, severity: 'info' | 'warning' | 'blocked', summary: string) => void;
  onRequestExport: (label: string, impact: string, onConfirm: () => void) => void;
}

interface WorkerTestOutcome {
  name: string;
  passed: boolean;
  detail: string;
}

export function MediaStudioView({ onAuditEvent, onRequestExport }: MediaStudioViewProps) {
  const sourceRef = useRef<RgbaBuffer | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rasterFileRef = useRef<HTMLInputElement | null>(null);
  const headerFileRef = useRef<HTMLInputElement | null>(null);

  const [sourceName, setSourceName] = useState<string>('MS-2601 Sample Swatch Bitmap');
  const [params, setParams] = useState<RasterEditParams>(DEFAULT_RASTER_PARAMS);
  const [processing, setProcessing] = useState(false);
  const [workerMs, setWorkerMs] = useState<number | null>(null);
  const [outDims, setOutDims] = useState<{ width: number; height: number }>({ width: 320, height: 320 });
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [checkerBg, setCheckerBg] = useState(true);

  // Vector trace state
  const [traceThreshold, setTraceThreshold] = useState(140);
  const [traceResult, setTraceResult] = useState<{
    svg: string;
    blobUrl: string;
    segmentCount: number;
    truncated: boolean;
    durationMs: number;
  } | null>(null);

  // Header inspector state
  const [headerReport, setHeaderReport] = useState<{
    fileName: string;
    kind: string;
    durationMs: number;
    data: Record<string, unknown>;
  } | null>(null);

  // Stage 2 worker self-tests
  const [workerTests, setWorkerTests] = useState<WorkerTestOutcome[] | null>(null);
  const [testingWorker, setTestingWorker] = useState(false);

  // Clean up blob URLs on change/unmount
  useEffect(() => {
    return () => {
      if (traceResult?.blobUrl) URL.revokeObjectURL(traceResult.blobUrl);
    };
  }, [traceResult]);

  // Initialize built-in local sample garment swatch bitmap (zero network egress)
  useEffect(() => {
    const sample = createSampleGarmentBitmap(320, 320);
    sourceRef.current = sample;
    setOutDims({ width: sample.width, height: sample.height });
    void processInWorker(sample, DEFAULT_RASTER_PARAMS);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const drawRgba = (width: number, height: number, bytes: ArrayBuffer) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const imageData = new ImageData(new Uint8ClampedArray(bytes), width, height);
    ctx.putImageData(imageData, 0, 0);
  };

  const processInWorker = async (src: RgbaBuffer, nextParams: RasterEditParams) => {
    setProcessing(true);
    setErrorMsg(null);
    const bufferCopy = src.data.buffer.slice(src.data.byteOffset, src.data.byteOffset + src.data.byteLength);
    const res = await runMediaWorkerTask({
      requestId: `edit_${Date.now()}`,
      action: 'EDIT_RASTER',
      width: src.width,
      height: src.height,
      buffer: bufferCopy as ArrayBuffer,
      params: nextParams,
    });
    setProcessing(false);
    if (!res.ok) {
      setErrorMsg(`${res.errorCode}: ${res.message}`);
      onAuditEvent('WORKER_EDIT_FAILED', res.errorCode, 'blocked', res.message);
      return;
    }
    if (res.action === 'EDIT_RASTER') {
      setOutDims({ width: res.width, height: res.height });
      setWorkerMs(res.durationMs);
      drawRgba(res.width, res.height, res.buffer);
    }
  };

  const updateParam = <K extends keyof RasterEditParams>(key: K, value: RasterEditParams[K]) => {
    const next = { ...params, [key]: value };
    setParams(next);
    if (sourceRef.current) {
      void processInWorker(sourceRef.current, next);
    }
  };

  const handleLoadRasterFile = async (file: File | undefined) => {
    if (!file) return;
    setErrorMsg(null);
    const rawBytes = new Uint8Array(await file.arrayBuffer());
    const check = await inspectUploadedFile({
      id: `media_${Date.now()}`,
      rawName: file.name,
      bytes: rawBytes,
      reportedMime: file.type,
    });
    if (check.status !== 'accepted' || check.asset.capability !== 'editable' || !check.asset.detectedMime.startsWith('image/')) {
      const reason =
        check.status === 'accepted'
          ? `Format "${check.asset.magicSignature}" is ${check.asset.capability}; use Header Inspector for PSD/AI/PDF/ZIP.`
          : `${check.record.errorCode}: ${check.record.reason}`;
      setErrorMsg(reason);
      onAuditEvent('MEDIA_LOAD_REJECTED', 'ERR_FORMAT_BOUNDARY', 'warning', reason);
      return;
    }
    if (check.asset.detectedMime === 'image/svg+xml') {
      setErrorMsg('SVG loaded through security gate. Rasterize PNG/JPEG/WebP here or inspect SVG in Formats.');
      return;
    }

    const blobUrl = URL.createObjectURL(new Blob([rawBytes], { type: check.asset.detectedMime }));
    try {
      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('Image decode failed safely.'));
        img.src = blobUrl;
      });
      // Bound interactive canvas working resolution to max 1024px edge for responsive worker edits
      const maxEdge = 1024;
      const scale = Math.min(1, maxEdge / Math.max(img.naturalWidth, img.naturalHeight));
      const w = Math.max(1, Math.round(img.naturalWidth * scale));
      const h = Math.max(1, Math.round(img.naturalHeight * scale));
      const tmp = document.createElement('canvas');
      tmp.width = w;
      tmp.height = h;
      const ctx = tmp.getContext('2d');
      if (!ctx) throw new Error('Canvas context unavailable.');
      ctx.drawImage(img, 0, 0, w, h);
      const imageData = ctx.getImageData(0, 0, w, h);
      const loaded: RgbaBuffer = { width: w, height: h, data: imageData.data };
      sourceRef.current = loaded;
      setSourceName(`${check.asset.displayName} (${w}×${h})`);
      setParams(DEFAULT_RASTER_PARAMS);
      setTraceResult(null);
      await processInWorker(loaded, DEFAULT_RASTER_PARAMS);
      onAuditEvent('MEDIA_LOADED', 'OK', 'info', `Loaded ${check.asset.canonicalPath} into sandboxed worker (${w}x${h}).`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to decode raster image.');
    } finally {
      URL.revokeObjectURL(blobUrl);
    }
  };

  const handleTraceSvg = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const bufferCopy = img.data.buffer.slice(img.data.byteOffset, img.data.byteOffset + img.data.byteLength);
    setProcessing(true);
    setErrorMsg(null);
    const res = await runMediaWorkerTask({
      requestId: `trace_${Date.now()}`,
      action: 'TRACE_SVG',
      width: img.width,
      height: img.height,
      buffer: bufferCopy as ArrayBuffer,
      options: { threshold: traceThreshold, maxGridSize: 112, maxSegments: 4000, inkColor: '#1C1917' },
    });
    setProcessing(false);
    if (!res.ok) {
      setErrorMsg(`${res.errorCode}: ${res.message}`);
      return;
    }
    if (res.action === 'TRACE_SVG') {
      if (traceResult?.blobUrl) URL.revokeObjectURL(traceResult.blobUrl);
      const blobUrl = URL.createObjectURL(new Blob([res.svg], { type: 'image/svg+xml' }));
      setTraceResult({
        svg: res.svg,
        blobUrl,
        segmentCount: res.segmentCount,
        truncated: res.truncated,
        durationMs: res.durationMs,
      });
      onAuditEvent(
        'VECTOR_TRACED',
        'OK',
        'info',
        `Traced monochrome SVG (${res.segmentCount} segments in ${res.durationMs}ms).`
      );
    }
  };

  const handleInspectHeader = async (file: File | undefined) => {
    if (!file) return;
    setErrorMsg(null);
    const buf = await file.arrayBuffer();
    const res = await runMediaWorkerTask({
      requestId: `hdr_${Date.now()}`,
      action: 'INSPECT_HEADER',
      fileName: file.name,
      buffer: buf,
    });
    if (!res.ok) {
      setErrorMsg(`${res.errorCode}: ${res.message}`);
      return;
    }
    if (res.action === 'INSPECT_HEADER') {
      setHeaderReport({
        fileName: file.name,
        kind: res.kind,
        durationMs: res.durationMs,
        data: (res.report ?? {}) as Record<string, unknown>,
      });
      onAuditEvent(
        'HEADER_INSPECTED',
        res.kind.toUpperCase(),
        'info',
        `Inspected ${file.name} header inside sandboxed worker (${res.durationMs}ms).`
      );
    }
  };

  const handleExportRaster = (mime: 'image/png' | 'image/jpeg' | 'image/webp', ext: string) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    onRequestExport(`Export ${ext.toUpperCase()}`, `Local ${ext.toUpperCase()} download (${outDims.width}×${outDims.height}px)`, () => {
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            setErrorMsg(`Browser could not encode ${ext.toUpperCase()}.`);
            return;
          }
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `mad_studio_export.${ext}`;
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
          onAuditEvent('MEDIA_EXPORTED', ext.toUpperCase(), 'info', `Exported ${outDims.width}x${outDims.height} ${ext.toUpperCase()} locally.`);
        },
        mime,
        mime === 'image/png' ? undefined : 0.92
      );
    });
  };

  const handleExportSvg = () => {
    if (!traceResult) return;
    onRequestExport('Export traced SVG', `Script-free monochrome SVG (${traceResult.segmentCount} segments)`, () => {
      const a = document.createElement('a');
      a.href = traceResult.blobUrl;
      a.download = 'mad_studio_trace.svg';
      document.body.appendChild(a);
      a.click();
      a.remove();
      onAuditEvent('SVG_EXPORTED', 'OK', 'info', `Exported traced SVG (${traceResult.segmentCount} segments).`);
    });
  };

  const handleRunWorkerTests = async () => {
    setTestingWorker(true);
    const results: WorkerTestOutcome[] = [];

    // 1. Timeout kill test (worker spins 2000ms, aborted hard at 120ms)
    const hangRes = await runMediaWorkerTask(
      { requestId: `hang_${Date.now()}`, action: 'SELF_TEST_HANG', durationMs: 2000 },
      120
    );
    results.push({
      name: 'Hard worker.terminate() timeout abort',
      passed: !hangRes.ok && hangRes.errorCode === 'ERR_WORKER_TIMEOUT',
      detail: !hangRes.ok ? `${hangRes.errorCode} (${hangRes.message})` : 'Did not abort',
    });

    // 2. Oversized PNG IHDR rejection inside worker
    const fakePng = new Uint8Array(24);
    fakePng.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52], 0);
    // width = 25000, height = 25000
    fakePng.set([0x00, 0x00, 0x61, 0xa8, 0x00, 0x00, 0x61, 0xa8], 16);
    const pngRes = await runMediaWorkerTask({
      requestId: `png_bomb_${Date.now()}`,
      action: 'INSPECT_HEADER',
      fileName: 'bomb.png',
      buffer: fakePng.buffer,
    });
    const pngRep = pngRes.ok && pngRes.action === 'INSPECT_HEADER' ? (pngRes.report as { ok?: boolean; errorCode?: string }) : null;
    results.push({
      name: 'Oversized PNG IHDR bomb blocked (25k×25k)',
      passed: Boolean(pngRep && pngRep.ok === false && pngRep.errorCode === 'ERR_DIMENSIONS_EXCEEDED'),
      detail: pngRep?.errorCode ?? 'Unexpected result',
    });

    // 3. Valid PSD header inspected strictly preview_only
    const fakePsd = new Uint8Array(30);
    fakePsd.set([0x38, 0x42, 0x50, 0x53, 0x00, 0x01], 0); // 8BPS v1
    fakePsd.set([0x00, 0x04], 12); // 4 channels
    fakePsd.set([0x00, 0x00, 0x04, 0x00], 14); // h 1024
    fakePsd.set([0x00, 0x00, 0x03, 0x00], 18); // w 768
    fakePsd.set([0x00, 0x08, 0x00, 0x03], 22); // 8-bit RGB
    const psdRes = await runMediaWorkerTask({
      requestId: `psd_ok_${Date.now()}`,
      action: 'INSPECT_HEADER',
      fileName: 'overshirt.psd',
      buffer: fakePsd.buffer,
    });
    const psdRep = psdRes.ok && psdRes.action === 'INSPECT_HEADER' ? (psdRes.report as { ok?: boolean; tier?: string; width?: number }) : null;
    results.push({
      name: 'PSD 8BPS read-only header (preview_only)',
      passed: Boolean(psdRep && psdRep.ok === true && psdRep.tier === 'preview_only' && psdRep.width === 768),
      detail: psdRep?.ok ? `tier=${psdRep.tier} ${psdRep.width}px` : 'Failed',
    });

    setWorkerTests(results);
    setTestingWorker(false);
    onAuditEvent(
      'STAGE2_WORKER_SELFTEST',
      results.every((r) => r.passed) ? 'PASSED' : 'CHECK_FAILED',
      results.every((r) => r.passed) ? 'info' : 'warning',
      `Worker self-tests: ${results.filter((r) => r.passed).length}/${results.length} passed.`
    );
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 pb-4 border-b border-[var(--border-hairline)]">
        <div>
          <p className="text-xs font-mono-tabular text-[var(--ink-muted)] mb-1">
            Stage 2 · Sandboxed Web Worker · Zero Egress
          </p>
          <h1 className="text-2xl font-display font-semibold tracking-tight text-[var(--ink-primary)]">
            Media, Vector &amp; Header Lab
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={rasterFileRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="sr-only"
            onChange={(e) => {
              void handleLoadRasterFile(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => rasterFileRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[var(--accent-primary)] text-[var(--accent-primary-ink)] hover:bg-[var(--accent-primary-hover)] studio-transition whitespace-nowrap cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" aria-hidden="true" />
            Load PNG/JPG/WebP
          </button>
          <button
            type="button"
            onClick={() => {
              const s = createSampleGarmentBitmap(320, 320);
              sourceRef.current = s;
              setSourceName('MS-2601 Sample Swatch Bitmap');
              setParams(DEFAULT_RASTER_PARAMS);
              setTraceResult(null);
              void processInWorker(s, DEFAULT_RASTER_PARAMS);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs border border-[var(--border-strong)] text-[var(--ink-primary)] hover:bg-[var(--surface-hover)] studio-transition whitespace-nowrap cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            Reset sample
          </button>
        </div>
      </div>

      {errorMsg && (
        <div role="alert" className="px-4 py-2.5 text-xs border border-[var(--signal-blocked)] bg-[var(--signal-blocked-bg)] text-[var(--signal-blocked)]">
          {errorMsg}
        </div>
      )}

      {/* Main Split: Drafting Preview + Controls */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-7 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ink-muted)] font-mono-tabular">
            <span>{sourceName}</span>
            <span>
              {outDims.width}×{outDims.height}px
              {workerMs !== null ? ` · worker ${workerMs}ms` : ''}
              {processing ? ' · processing…' : ''}
            </span>
          </div>

          <div
            className={`relative border border-[var(--border-hairline)] min-h-[340px] flex items-center justify-center p-6 overflow-hidden ${
              checkerBg ? 'drafting-grid' : 'bg-[var(--surface-canvas)]'
            }`}
          >
            <canvas
              ref={canvasRef}
              aria-label="Sandboxed raster preview canvas"
              className="max-w-full max-h-[360px] h-auto border border-black/10"
            />
          </div>

          {/* Export Format Row */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--border-hairline)]">
            <label className="inline-flex items-center gap-2 text-xs text-[var(--ink-secondary)] cursor-pointer">
              <input
                type="checkbox"
                checked={checkerBg}
                onChange={(e) => setCheckerBg(e.target.checked)}
                className="accent-[var(--ink-primary)]"
              />
              Show drafting grid behind transparency
            </label>
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  ['image/png', 'png'],
                  ['image/jpeg', 'jpg'],
                  ['image/webp', 'webp'],
                ] as const
              ).map(([mime, ext]) => (
                <button
                  key={ext}
                  type="button"
                  onClick={() => handleExportRaster(mime, ext)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-mono-tabular border border-[var(--border-hairline)] text-[var(--ink-primary)] hover:bg-[var(--surface-hover)] cursor-pointer"
                >
                  <Download className="w-3 h-3" aria-hidden="true" />
                  {ext.toUpperCase()}
                </button>
              ))}
            </div>
          </div>

          {/* Traced SVG Safe Preview */}
          {traceResult && (
            <div className="p-4 border border-[var(--border-hairline)] bg-[var(--surface-panel)] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs">
                  <span className="font-medium text-[var(--ink-primary)]">Traced Monochrome SVG</span>
                  <span className="text-[var(--ink-muted)] font-mono-tabular ml-2">
                    {traceResult.segmentCount} segments · {traceResult.durationMs}ms
                    {traceResult.truncated ? ' · node cap reached' : ''}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleExportSvg}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs bg-[var(--accent-primary)] text-[var(--accent-primary-ink)] cursor-pointer"
                >
                  <Download className="w-3 h-3" aria-hidden="true" />
                  Download SVG
                </button>
              </div>
              <div className="bg-[var(--surface-canvas)] border border-[var(--border-hairline)] p-4 flex items-center justify-center">
                {/* Rendered strictly via blob URL img — never dangerouslySetInnerHTML */}
                <img
                  src={traceResult.blobUrl}
                  alt="Traced monochrome garment vector preview"
                  referrerPolicy="no-referrer"
                  className="max-h-[220px] w-auto"
                />
              </div>
            </div>
          )}
        </div>

        {/* Controls Rail */}
        <div className="xl:col-span-5 space-y-6 border border-[var(--border-hairline)] bg-[var(--surface-panel)] p-5">
          <div className="space-y-4">
            <h2 className="text-sm font-display font-semibold text-[var(--ink-primary)]">
              Raster Adjustments
            </h2>

            <label className="block space-y-1 text-xs">
              <span className="flex justify-between text-[var(--ink-secondary)]">
                <span>Background removal threshold</span>
                <span className="font-mono-tabular text-[var(--ink-primary)]">{params.bgRemoveThreshold}%</span>
              </span>
              <input
                type="range"
                min={0}
                max={80}
                value={params.bgRemoveThreshold}
                onChange={(e) => updateParam('bgRemoveThreshold', Number(e.target.value))}
                className="w-full accent-[var(--ink-primary)]"
              />
            </label>

            <label className="block space-y-1 text-xs">
              <span className="flex justify-between text-[var(--ink-secondary)]">
                <span>Exposure</span>
                <span className="font-mono-tabular text-[var(--ink-primary)]">{params.exposure}</span>
              </span>
              <input
                type="range"
                min={-60}
                max={60}
                value={params.exposure}
                onChange={(e) => updateParam('exposure', Number(e.target.value))}
                className="w-full accent-[var(--ink-primary)]"
              />
            </label>

            <label className="block space-y-1 text-xs">
              <span className="flex justify-between text-[var(--ink-secondary)]">
                <span>Contrast</span>
                <span className="font-mono-tabular text-[var(--ink-primary)]">{params.contrast}</span>
              </span>
              <input
                type="range"
                min={-60}
                max={60}
                value={params.contrast}
                onChange={(e) => updateParam('contrast', Number(e.target.value))}
                className="w-full accent-[var(--ink-primary)]"
              />
            </label>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <label className="inline-flex items-center gap-2 text-xs text-[var(--ink-primary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={params.monochrome}
                  onChange={(e) => updateParam('monochrome', e.target.checked)}
                  className="accent-[var(--ink-primary)]"
                />
                Monochrome desaturate
              </label>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-2 border-t border-[var(--border-hairline)]">
              <label className="space-y-1 text-xs text-[var(--ink-muted)]">
                <span>Crop preset</span>
                <select
                  value={params.cropPreset}
                  onChange={(e) => updateParam('cropPreset', e.target.value as RasterEditParams['cropPreset'])}
                  className="w-full px-2.5 py-1.5 text-xs border border-[var(--border-hairline)] bg-[var(--surface-elevated)] text-[var(--ink-primary)]"
                >
                  <option value="original">Original</option>
                  <option value="square">1:1 Swatch</option>
                  <option value="portrait_3_4">3:4 Garment</option>
                  <option value="landscape_16_9">16:9 Detail</option>
                </select>
              </label>

              <label className="space-y-1 text-xs text-[var(--ink-muted)]">
                <span>Resize scale</span>
                <select
                  value={params.scalePercent}
                  onChange={(e) => updateParam('scalePercent', Number(e.target.value))}
                  className="w-full px-2.5 py-1.5 text-xs border border-[var(--border-hairline)] bg-[var(--surface-elevated)] text-[var(--ink-primary)] font-mono-tabular"
                >
                  <option value={50}>50%</option>
                  <option value={75}>75%</option>
                  <option value={100}>100%</option>
                  <option value={125}>125%</option>
                  <option value={150}>150%</option>
                </select>
              </label>
            </div>
          </div>

          {/* Raster -> SVG Tracer */}
          <div className="pt-4 border-t border-[var(--border-hairline)] space-y-3">
            <h2 className="text-sm font-display font-semibold text-[var(--ink-primary)]">
              Raster → Vector Trace (SVG)
            </h2>
            <label className="block space-y-1 text-xs">
              <span className="flex justify-between text-[var(--ink-secondary)]">
                <span>Luminance threshold</span>
                <span className="font-mono-tabular text-[var(--ink-primary)]">{traceThreshold}</span>
              </span>
              <input
                type="range"
                min={32}
                max={220}
                value={traceThreshold}
                onChange={(e) => setTraceThreshold(Number(e.target.value))}
                className="w-full accent-[var(--ink-primary)]"
              />
            </label>
            <button
              type="button"
              disabled={processing}
              onClick={() => void handleTraceSvg()}
              className="w-full px-4 py-2 text-xs font-medium bg-[var(--accent-primary)] text-[var(--accent-primary-ink)] hover:bg-[var(--accent-primary-hover)] disabled:opacity-60 studio-transition cursor-pointer"
            >
              Trace monochrome SVG
            </button>
          </div>

          {/* PSD / AI / ZIP Header Inspector */}
          <div className="pt-4 border-t border-[var(--border-hairline)] space-y-3">
            <h2 className="text-sm font-display font-semibold text-[var(--ink-primary)]">
              PSD / AI / PDF / ZIP Header Inspector
            </h2>
            <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
              Reads binary headers inside the isolated worker without decompressing streams or executing proprietary Adobe/PostScript constructs.
            </p>
            <input
              ref={headerFileRef}
              type="file"
              accept=".psd,.ai,.pdf,.zip,.docx,.xlsx,.pptx,.png,.jpg,.jpeg"
              className="sr-only"
              onChange={(e) => {
                void handleInspectHeader(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => headerFileRef.current?.click()}
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs border border-[var(--border-strong)] text-[var(--ink-primary)] hover:bg-[var(--surface-hover)] cursor-pointer"
            >
              <FileSearch className="w-3.5 h-3.5" aria-hidden="true" />
              Inspect binary header
            </button>
            {headerReport && (
              <div className="p-3 border border-[var(--border-hairline)] bg-[var(--surface-elevated)] text-[11px] font-mono-tabular space-y-1 text-[var(--ink-secondary)] overflow-x-auto">
                <div className="text-[var(--ink-primary)] font-medium">
                  {headerReport.fileName} · {headerReport.kind} · {headerReport.durationMs}ms
                </div>
                {Object.entries(headerReport.data).map(([k, v]) => (
                  <div key={k} className="break-words">
                    <span className="text-[var(--ink-muted)]">{k}:</span>{' '}
                    <span className="text-[var(--ink-primary)]">
                      {typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean'
                        ? String(v)
                        : JSON.stringify(v).slice(0, 180)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Stage 2 Live Worker Safety Self-Tests */}
          <div className="pt-4 border-t border-[var(--border-hairline)] space-y-3">
            <button
              type="button"
              disabled={testingWorker}
              onClick={() => void handleRunWorkerTests()}
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs border border-[var(--border-strong)] text-[var(--ink-primary)] hover:bg-[var(--surface-hover)] disabled:opacity-60 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
              {testingWorker ? 'Running worker safety tests…' : 'Run Stage 2 worker tests'}
            </button>
            {workerTests && (
              <ul className="space-y-1.5 text-[11px] font-mono-tabular">
                {workerTests.map((t) => (
                  <li key={t.name} className="flex flex-col border-t border-[var(--border-hairline)] pt-1.5">
                    <span className={t.passed ? 'text-[var(--signal-safe)]' : 'text-[var(--signal-blocked)]'}>
                      {t.passed ? 'PASS' : 'FAIL'} · {t.name}
                    </span>
                    <span className="text-[var(--ink-muted)]">{t.detail}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
