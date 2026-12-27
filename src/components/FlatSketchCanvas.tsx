import { useMemo, useState } from 'react';
import { Download, Grid3X3, ImagePlus, Layers, Maximize2, Minus, Plus } from 'lucide-react';
import {
  buildGarmentCad,
  GARMENT_STYLES,
  serializeGarmentToSvgString,
  type GarmentFinish,
  type GarmentFit,
  type GarmentStyleId,
  type SvgPrimitive,
} from '../core/garmentTemplates';
import type { TechPackDocument, UnitSystem } from '../core/schemas';
import { PhotoToFlatPanel } from './PhotoToFlatPanel';

interface FlatSketchCanvasProps {
  techPack: TechPackDocument;
  units: UnitSystem;
  showGrid: boolean;
  onToggleGrid: () => void;
  onOpenTechPack: () => void;
  onAuditEvent: (
    event: string,
    code: string,
    severity: 'info' | 'warning' | 'blocked' | 'critical',
    summary: string
  ) => void;
  onRequestExport: (label: string, impact: string, onConfirm: () => void) => void;
}

function fmtMeasure(cm: number, units: UnitSystem): string {
  if (units === 'in') {
    return `${(cm / 2.54).toFixed(2)} in`;
  }
  return `${cm.toFixed(1)} cm`;
}

function renderPrimitive(p: SvgPrimitive, idx: number) {
  if (p.kind === 'path') {
    return (
      <path
        key={idx}
        d={p.d}
        fill={p.fill ?? 'none'}
        stroke={p.stroke}
        strokeWidth={p.strokeWidth}
        strokeDasharray={p.strokeDasharray}
        strokeLinecap={p.strokeLinecap ?? 'round'}
        strokeLinejoin={p.strokeLinejoin ?? 'round'}
        opacity={p.opacity}
      />
    );
  }
  if (p.kind === 'line') {
    return (
      <line
        key={idx}
        x1={p.x1}
        y1={p.y1}
        x2={p.x2}
        y2={p.y2}
        stroke={p.stroke}
        strokeWidth={p.strokeWidth}
        strokeDasharray={p.strokeDasharray}
        opacity={p.opacity}
      />
    );
  }
  if (p.kind === 'rect') {
    return (
      <rect
        key={idx}
        x={p.x}
        y={p.y}
        width={p.width}
        height={p.height}
        rx={p.rx}
        fill={p.fill ?? 'none'}
        stroke={p.stroke}
        strokeWidth={p.strokeWidth}
        strokeDasharray={p.strokeDasharray}
        transform={p.transform}
      />
    );
  }
  if (p.kind === 'circle') {
    return (
      <circle
        key={idx}
        cx={p.cx}
        cy={p.cy}
        r={p.r}
        fill={p.fill ?? 'none'}
        stroke={p.stroke}
        strokeWidth={p.strokeWidth}
      />
    );
  }
  return (
    <text
      key={idx}
      x={p.x}
      y={p.y}
      fill={p.fill}
      fontSize={p.fontSize ?? 9}
      textAnchor={p.textAnchor ?? 'start'}
      fontWeight={p.fontWeight}
      fontFamily="var(--font-mono)"
    >
      {p.text}
    </text>
  );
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

function exportSvgStringToPng(svgString: string, fileName: string, width: number, height: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const svgBlob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Canvas unavailable.');
        ctx.fillStyle = '#FBF9F5';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        canvas.toBlob((blob) => {
          URL.revokeObjectURL(url);
          if (!blob) {
            reject(new Error('PNG conversion failed.'));
            return;
          }
          downloadBlob(blob, fileName);
          resolve();
        }, 'image/png');
      } catch (err) {
        URL.revokeObjectURL(url);
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('SVG rasterization failed.'));
    };
    img.src = url;
  });
}

export function FlatSketchCanvas({
  techPack,
  units,
  showGrid,
  onToggleGrid,
  onOpenTechPack,
  onAuditEvent,
  onRequestExport,
}: FlatSketchCanvasProps) {
  const [studioMode, setStudioMode] = useState<'cad' | 'photo'>('cad');
  const [styleId, setStyleId] = useState<GarmentStyleId>('overshirt');
  const [fit, setFit] = useState<GarmentFit>('regular');
  const [finish, setFinish] = useState<GarmentFinish>('shaded_studio');
  const [showPockets, setShowPockets] = useState(true);
  const [showTopstitch, setShowTopstitch] = useState(true);
  const [showGuides, setShowGuides] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [viewMode, setViewMode] = useState<'both' | 'front' | 'back'>('both');
  const [selectedCalloutId, setSelectedCalloutId] = useState<string>('neck');

  const cad = useMemo(
    () =>
      buildGarmentCad({
        styleId,
        fit,
        finish,
        showPockets,
        showTopstitch,
        showGuides,
        units,
      }),
    [styleId, fit, finish, showPockets, showTopstitch, showGuides, units]
  );

  const activeCallout = cad.callouts.find((c) => c.id === selectedCalloutId) ?? cad.callouts[0];

  const handleZoomOut = () => setZoom((z) => Math.max(0.75, Math.round((z - 0.15) * 100) / 100));
  const handleZoomIn = () => setZoom((z) => Math.min(1.5, Math.round((z + 0.15) * 100) / 100));
  const handleReset = () => setZoom(1);

  const handleExportCadSvg = () => {
    const svg = serializeGarmentToSvgString(
      { styleId, fit, finish, showPockets, showTopstitch, showGuides, units },
      viewMode,
      cad.meta.defaultCode
    );
    const outFile = `${cad.meta.defaultCode.toLowerCase()}_${styleId}_${viewMode}_flat.svg`;
    onRequestExport(`Export ${cad.meta.shortName} technical SVG`, outFile, () => {
      downloadBlob(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), outFile);
      onAuditEvent('CAD_FLAT_EXPORTED', 'SVG', 'info', `Exported ${outFile} locally (layered factory SVG).`);
    });
  };

  const handleExportCadPng = () => {
    const svg = serializeGarmentToSvgString(
      { styleId, fit, finish, showPockets, showTopstitch, showGuides, units },
      viewMode,
      cad.meta.defaultCode
    );
    const outFile = `${cad.meta.defaultCode.toLowerCase()}_${styleId}_${viewMode}_flat.png`;
    const w = viewMode === 'both' ? 1800 : 960;
    const h = 1080;
    onRequestExport(`Export ${cad.meta.shortName} high-res PNG`, outFile, () => {
      void exportSvgStringToPng(svg, outFile, w, h).then(() => {
        onAuditEvent('CAD_FLAT_EXPORTED', 'PNG', 'info', `Exported ${outFile} (${w}×${h}) locally.`);
      });
    });
  };

  return (
    <section aria-label="Garment flat-sketch drafting canvas" className="flex flex-col h-full min-h-[580px] gap-4">
      {/* Studio Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--border-hairline)]">
        <div
          role="tablist"
          aria-label="Flat drawing mode"
          className="flex items-center border border-[var(--border-hairline)] bg-[var(--surface-panel)] p-0.5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={studioMode === 'cad'}
            onClick={() => setStudioMode('cad')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs whitespace-nowrap shrink-0 studio-transition cursor-pointer ${
              studioMode === 'cad'
                ? 'bg-[var(--surface-elevated)] text-[var(--ink-primary)] font-medium'
                : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
            }`}
          >
            <Layers className="w-3.5 h-3.5" aria-hidden="true" />
            CAD Library (8 Styles)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={studioMode === 'photo'}
            onClick={() => setStudioMode('photo')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs whitespace-nowrap shrink-0 studio-transition cursor-pointer ${
              studioMode === 'photo'
                ? 'bg-[var(--surface-elevated)] text-[var(--ink-primary)] font-medium'
                : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
            }`}
          >
            <ImagePlus className="w-3.5 h-3.5" aria-hidden="true" />
            Photo → Flat Drawing
          </button>
        </div>

        <button
          type="button"
          onClick={onToggleGrid}
          aria-pressed={showGrid}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs border whitespace-nowrap shrink-0 studio-transition cursor-pointer ${
            showGrid
              ? 'border-[var(--border-strong)] bg-[var(--surface-elevated)] text-[var(--ink-primary)]'
              : 'border-[var(--border-hairline)] bg-transparent text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
          }`}
        >
          <Grid3X3 className="w-3.5 h-3.5" aria-hidden="true" />
          Grid
        </button>
      </div>

      {studioMode === 'photo' ? (
        <PhotoToFlatPanel
          showGrid={showGrid}
          onAuditEvent={onAuditEvent}
          onRequestExport={onRequestExport}
        />
      ) : (
        <>
          {/* Multi-Style Garment Selector Strip */}
          <div className="flex items-center gap-1 overflow-x-auto pb-1">
            {GARMENT_STYLES.map((g) => {
              const active = g.id === styleId;
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => {
                    setStyleId(g.id);
                    setSelectedCalloutId(g.id === 'trouser' ? 'waist' : 'neck');
                  }}
                  className={`px-3 py-1.5 text-xs border whitespace-nowrap shrink-0 studio-transition cursor-pointer ${
                    active
                      ? 'border-[var(--border-strong)] bg-[var(--accent-primary)] text-[var(--accent-primary-ink)] font-medium'
                      : 'border-[var(--border-hairline)] bg-[var(--surface-panel)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-hover)]'
                  }`}
                >
                  {g.shortName}
                </button>
              );
            })}
          </div>

          {/* Parametric CAD Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center border border-[var(--border-hairline)] bg-[var(--surface-panel)] p-0.5">
                {(['slim', 'regular', 'boxy', 'oversized'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setFit(f)}
                    className={`px-2 py-1 capitalize cursor-pointer studio-transition ${
                      fit === f
                        ? 'bg-[var(--surface-elevated)] text-[var(--ink-primary)] font-medium'
                        : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>

              <div className="flex items-center border border-[var(--border-hairline)] bg-[var(--surface-panel)] p-0.5">
                {(
                  [
                    { id: 'shaded_studio', label: 'Shaded' },
                    { id: 'crisp_white', label: 'Crisp' },
                    { id: 'technical_hatch', label: 'Tech' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setFinish(item.id)}
                    className={`px-2 py-1 cursor-pointer studio-transition ${
                      finish === item.id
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
                onClick={() => setShowPockets((v) => !v)}
                aria-pressed={showPockets}
                className={`px-2.5 py-1 border cursor-pointer ${
                  showPockets
                    ? 'border-[var(--border-strong)] bg-[var(--surface-elevated)] text-[var(--ink-primary)]'
                    : 'border-[var(--border-hairline)] text-[var(--ink-muted)]'
                }`}
              >
                Pockets
              </button>
              <button
                type="button"
                onClick={() => setShowTopstitch((v) => !v)}
                aria-pressed={showTopstitch}
                className={`px-2.5 py-1 border cursor-pointer ${
                  showTopstitch
                    ? 'border-[var(--border-strong)] bg-[var(--surface-elevated)] text-[var(--ink-primary)]'
                    : 'border-[var(--border-hairline)] text-[var(--ink-muted)]'
                }`}
              >
                Topstitch
              </button>
              <button
                type="button"
                onClick={() => setShowGuides((v) => !v)}
                aria-pressed={showGuides}
                className={`px-2.5 py-1 border cursor-pointer ${
                  showGuides
                    ? 'border-[var(--border-strong)] bg-[var(--surface-elevated)] text-[var(--ink-primary)]'
                    : 'border-[var(--border-hairline)] text-[var(--ink-muted)]'
                }`}
              >
                Guides
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div
                role="group"
                aria-label="Garment side"
                className="flex items-center border border-[var(--border-hairline)] bg-[var(--surface-panel)] p-0.5"
              >
                {(['both', 'front', 'back'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setViewMode(m)}
                    className={`px-2 py-1 capitalize whitespace-nowrap shrink-0 cursor-pointer ${
                      viewMode === m
                        ? 'bg-[var(--surface-elevated)] text-[var(--ink-primary)] font-medium'
                        : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>

              <div className="flex items-center border border-[var(--border-hairline)] bg-[var(--surface-panel)]">
                <button
                  type="button"
                  onClick={handleZoomOut}
                  aria-label="Zoom out"
                  className="p-1.5 text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="px-1.5 text-[11px] font-mono-tabular text-[var(--ink-primary)] min-w-[40px] text-center">
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={handleZoomIn}
                  aria-label="Zoom in"
                  className="p-1.5 text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleReset}
                  aria-label="Reset zoom"
                  className="p-1.5 border-l border-[var(--border-hairline)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                </button>
              </div>

              <button
                type="button"
                onClick={handleExportCadSvg}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-[var(--border-strong)] text-[var(--ink-primary)] hover:bg-[var(--surface-hover)] cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                SVG
              </button>
              <button
                type="button"
                onClick={handleExportCadPng}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-[var(--border-strong)] text-[var(--ink-primary)] hover:bg-[var(--surface-hover)] cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                PNG
              </button>
            </div>
          </div>

          {/* Off-White Drafting Sheet */}
          <div
            className={`relative flex-1 min-h-[430px] border border-[var(--border-hairline)] overflow-hidden flex items-center justify-center ${
              showGrid ? 'drafting-grid' : 'drafting-plain'
            }`}
          >
            <div className="absolute top-3 left-4 text-[11px] font-mono-tabular text-[var(--canvas-ink-muted)] pointer-events-none">
              {cad.meta.defaultCode} / {cad.meta.name.toUpperCase()} · FIT {fit.toUpperCase()} · {units.toUpperCase()}
            </div>
            <div className="absolute bottom-3 right-4 text-[11px] font-mono-tabular text-[var(--canvas-ink-muted)] pointer-events-none">
              {cad.meta.defaultWeightGsm} GSM · {cad.meta.fabricSuggestion}
            </div>

            <div
              className="w-full h-full flex items-center justify-center p-6 studio-transition"
              style={{ transform: `scale(${zoom})`, transformOrigin: 'center center' }}
            >
              <svg
                viewBox={viewMode === 'front' ? '25 22 330 396' : viewMode === 'back' ? '360 22 330 396' : '15 22 685 396'}
                className="w-full max-w-[820px] h-auto max-h-[470px]"
                role="img"
                aria-label={`Technical flat CAD drawing of ${cad.meta.name}`}
              >
                {(viewMode === 'both' || viewMode === 'front') && (
                  <g>
                    {cad.frontPrimitives.map((p, idx) => renderPrimitive(p, idx))}
                    <text
                      x="190"
                      y="404"
                      textAnchor="middle"
                      fill="var(--canvas-ink-muted)"
                      fontSize="9.5"
                      fontFamily="var(--font-mono)"
                    >
                      FRONT ELEVATION
                    </text>
                  </g>
                )}

                {(viewMode === 'both' || viewMode === 'back') && (
                  <g>
                    {cad.backPrimitives.map((p, idx) => renderPrimitive(p, idx))}
                    <text
                      x="525"
                      y="404"
                      textAnchor="middle"
                      fill="var(--canvas-ink-muted)"
                      fontSize="9.5"
                      fontFamily="var(--font-mono)"
                    >
                      BACK ELEVATION
                    </text>
                  </g>
                )}

                {/* Interactive Callout Pins */}
                {cad.callouts
                  .filter((c) => (viewMode === 'both' ? true : c.side === viewMode))
                  .map((c) => {
                    const active = c.id === activeCallout.id;
                    return (
                      <g
                        key={c.id}
                        role="button"
                        tabIndex={0}
                        aria-label={`${c.code}: ${c.title}`}
                        onClick={() => setSelectedCalloutId(c.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedCalloutId(c.id);
                          }
                        }}
                        className="cursor-pointer outline-none"
                      >
                        <circle
                          cx={c.x}
                          cy={c.y}
                          r={active ? 11 : 9}
                          fill={active ? '#1A1816' : '#FBF9F5'}
                          stroke="#1A1816"
                          strokeWidth="1.35"
                        />
                        <text
                          x={c.x}
                          y={c.y + 3.2}
                          textAnchor="middle"
                          fill={active ? '#FBF9F5' : '#1A1816'}
                          fontSize="8.5"
                          fontWeight="600"
                          fontFamily="var(--font-mono)"
                        >
                          {c.code}
                        </text>
                      </g>
                    );
                  })}
              </svg>
            </div>
          </div>

          {/* Selected Callout Strip */}
          <div className="pt-3 border-t border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs text-[var(--ink-muted)] mb-0.5">
                <span className="font-mono-tabular text-[var(--ink-primary)]">
                  {cad.meta.shortName} · Callout {activeCallout.code}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular text-[var(--ink-primary)]">
                  {fmtMeasure(activeCallout.measurementCm, units)}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular text-[var(--ink-muted)]">
                  {techPack.styleCode}
                </span>
              </div>
              <p className="text-sm font-medium text-[var(--ink-primary)]">{activeCallout.title}</p>
              <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">{activeCallout.note}</p>
            </div>
            <button
              type="button"
              onClick={onOpenTechPack}
              className="px-3.5 py-2 text-xs font-medium border border-[var(--border-strong)] text-[var(--ink-primary)] hover:bg-[var(--surface-hover)] studio-transition whitespace-nowrap shrink-0 cursor-pointer"
            >
              Open spec sheet
            </button>
          </div>
        </>
      )}
    </section>
  );
}
