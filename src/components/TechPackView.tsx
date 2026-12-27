import { useRef, useState } from 'react';
import { Download, FileImage, Upload } from 'lucide-react';
import type { MeasurementRow, TechPackDocument, UnitSystem } from '../core/schemas';

export type TechPackExportFormat = 'pdf' | 'xlsx' | 'docx' | 'pptx' | 'csv' | 'json';

interface TechPackViewProps {
  techPack: TechPackDocument;
  units: UnitSystem;
  onToggleUnits: () => void;
  onUpdateMeasurement: (
    rowId: string,
    field: keyof Pick<MeasurementRow, 'xs' | 's' | 'm' | 'l' | 'xl'>,
    cmValue: number
  ) => void;
  onUpdateFabricNote: (nextFabric: string) => void;
  onRequestExportFormat: (format: TechPackExportFormat) => void;
  onImportTechPackFile: (file: File) => Promise<void>;
  onConvertImageToPdf: (file: File) => Promise<void>;
}

function toDisplay(cm: number, units: UnitSystem): string {
  return units === 'in' ? (cm / 2.54).toFixed(2) : cm.toFixed(1);
}

const EXPORT_BUTTONS: ReadonlyArray<{ format: TechPackExportFormat; label: string }> = [
  { format: 'pdf', label: 'PDF' },
  { format: 'xlsx', label: 'XLSX' },
  { format: 'docx', label: 'DOCX' },
  { format: 'pptx', label: 'PPTX' },
  { format: 'csv', label: 'CSV' },
  { format: 'json', label: 'JSON' },
];

export function TechPackView({
  techPack,
  units,
  onToggleUnits,
  onUpdateMeasurement,
  onUpdateFabricNote,
  onRequestExportFormat,
  onImportTechPackFile,
  onConvertImageToPdf,
}: TechPackViewProps) {
  const jsonInputRef = useRef<HTMLInputElement | null>(null);
  const imgPdfInputRef = useRef<HTMLInputElement | null>(null);

  const [editing, setEditing] = useState<{
    rowId: string;
    field: 'xs' | 's' | 'm' | 'l' | 'xl';
    value: string;
  } | null>(null);
  const [editingFabric, setEditingFabric] = useState<string | null>(null);
  const [inputError, setInputError] = useState<string | null>(null);

  const commitEdit = () => {
    if (!editing) return;
    const parsed = Number(editing.value);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > (units === 'in' ? 157 : 400)) {
      setInputError(`Enter a valid finite number (0–${units === 'in' ? '157 in' : '400 cm'}).`);
      return;
    }
    const cmValue = units === 'in' ? parsed * 2.54 : parsed;
    onUpdateMeasurement(editing.rowId, editing.field, Math.round(cmValue * 100) / 100);
    setEditing(null);
    setInputError(null);
  };

  const sizeCols: ReadonlyArray<'xs' | 's' | 'm' | 'l' | 'xl'> = ['xs', 's', 'm', 'l', 'xl'];

  return (
    <div className="space-y-8">
      {/* Editorial Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 pb-4 border-b border-[var(--border-hairline)]">
        <div>
          <p className="text-xs text-[var(--ink-muted)] font-mono-tabular mb-1">
            {techPack.styleCode} · {techPack.season} · {techPack.status}
          </p>
          <h1 className="text-2xl font-display font-semibold tracking-tight text-[var(--ink-primary)]">
            {techPack.title}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onToggleUnits}
            className="px-3.5 py-2 text-xs font-mono-tabular border border-[var(--border-hairline)] bg-[var(--surface-panel)] text-[var(--ink-primary)] hover:bg-[var(--surface-hover)] studio-transition whitespace-nowrap shrink-0 cursor-pointer"
          >
            Units: {units.toUpperCase()}
          </button>

          <input
            ref={jsonInputRef}
            type="file"
            accept=".json,application/json"
            className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void onImportTechPackFile(f);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => jsonInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs border border-[var(--border-strong)] text-[var(--ink-primary)] hover:bg-[var(--surface-hover)] studio-transition whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" aria-hidden="true" />
            Import JSON
          </button>

          <input
            ref={imgPdfInputRef}
            type="file"
            accept="image/jpeg,image/png"
            className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void onConvertImageToPdf(f);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => imgPdfInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs border border-[var(--border-strong)] text-[var(--ink-primary)] hover:bg-[var(--surface-hover)] studio-transition whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileImage className="w-3.5 h-3.5" aria-hidden="true" />
            JPG/PNG → PDF
          </button>
        </div>
      </div>

      {/* Stage 3 Local Export Pipeline Bar */}
      <div className="p-4 border border-[var(--border-hairline)] bg-[var(--surface-panel)] flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-0.5">
          <p className="text-xs font-medium text-[var(--ink-primary)]">
            Export Spec Bundle (Zero-Egress · Macro-Free · Approval-Gated)
          </p>
          <p className="text-[11px] text-[var(--ink-muted)]">
            PDF 1.4, formula-neutralized CSV/XLSX, clean DOCX &amp; 2-slide PPTX generated locally. Importing third-party Office/PDF stays preview-only.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {EXPORT_BUTTONS.map((btn) => (
            <button
              key={btn.format}
              type="button"
              onClick={() => onRequestExportFormat(btn.format)}
              className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-mono-tabular studio-transition whitespace-nowrap shrink-0 cursor-pointer ${
                btn.format === 'pdf'
                  ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-ink)] hover:bg-[var(--accent-primary-hover)]'
                  : 'border border-[var(--border-strong)] text-[var(--ink-primary)] hover:bg-[var(--surface-hover)]'
              }`}
            >
              <Download className="w-3 h-3" aria-hidden="true" />
              {btn.label}
            </button>
          ))}
        </div>
      </div>

      {/* Material & Trim Spec Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 pb-6 border-b border-[var(--border-hairline)]">
        <div>
          <h2 className="text-xs text-[var(--ink-muted)] mb-1.5">Primary Fabric (click to edit)</h2>
          {editingFabric !== null ? (
            <div className="space-y-2">
              <input
                type="text"
                autoFocus
                value={editingFabric}
                onChange={(e) => setEditingFabric(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    onUpdateFabricNote(editingFabric);
                    setEditingFabric(null);
                  }
                  if (e.key === 'Escape') setEditingFabric(null);
                }}
                onBlur={() => {
                  onUpdateFabricNote(editingFabric);
                  setEditingFabric(null);
                }}
                className="w-full px-2.5 py-1.5 text-xs border border-[var(--border-strong)] bg-[var(--surface-elevated)] text-[var(--ink-primary)]"
              />
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setEditingFabric(techPack.primaryFabric)}
              className="text-left text-sm font-medium text-[var(--ink-primary)] hover:underline underline-offset-4 cursor-pointer"
            >
              {techPack.primaryFabric}
            </button>
          )}
          <p className="text-xs font-mono-tabular text-[var(--ink-secondary)] mt-1">
            Weight: {techPack.fabricWeightGsm} gsm
          </p>
        </div>
        <div>
          <h2 className="text-xs text-[var(--ink-muted)] mb-1.5">Colorways</h2>
          <p className="text-sm text-[var(--ink-primary)]">{techPack.colorways.join(' · ')}</p>
        </div>
        <div>
          <h2 className="text-xs text-[var(--ink-muted)] mb-1.5">Trims &amp; Thread</h2>
          <ul className="space-y-1 text-xs text-[var(--ink-secondary)] leading-relaxed">
            {techPack.trims.slice(0, 3).map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </div>
      </div>

      {/* Graded Measurements Table */}
      <section aria-label="Graded garment measurements">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h2 className="text-sm font-display font-semibold text-[var(--ink-primary)]">
            Graded Measurements ({units}) — click any cell to edit atomically
          </h2>
          {inputError && (
            <p role="alert" className="text-xs text-[var(--signal-blocked)]">
              {inputError}
            </p>
          )}
        </div>

        <div className="overflow-x-auto border border-[var(--border-hairline)]">
          <table className="w-full text-left border-collapse min-w-[680px]">
            <thead>
              <tr className="border-b border-[var(--border-hairline)] bg-[var(--surface-panel)] text-xs text-[var(--ink-muted)]">
                <th className="py-2.5 px-3 font-medium w-12">Code</th>
                <th className="py-2.5 px-3 font-medium">Point of Measure</th>
                <th className="py-2.5 px-3 font-medium text-right w-20">Tol ±</th>
                {sizeCols.map((sz) => (
                  <th key={sz} className="py-2.5 px-3 font-medium text-right uppercase w-20">
                    {sz}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="text-xs divide-y divide-[var(--border-hairline)]">
              {techPack.measurements.map((row) => (
                <tr key={row.id} className="h-10 hover:bg-[var(--surface-panel)]/60 studio-transition">
                  <td className="py-2 px-3 font-mono-tabular font-medium text-[var(--ink-primary)]">
                    {row.code}
                  </td>
                  <td className="py-2 px-3 text-[var(--ink-primary)]">{row.pointOfMeasure}</td>
                  <td className="py-2 px-3 font-mono-tabular text-right text-[var(--ink-muted)]">
                    {toDisplay(row.toleranceCm, units)}
                  </td>
                  {sizeCols.map((sz) => {
                    const isEditing = editing?.rowId === row.id && editing?.field === sz;
                    return (
                      <td key={sz} className="py-1 px-2 text-right font-mono-tabular">
                        {isEditing ? (
                          <input
                            type="number"
                            step="0.1"
                            autoFocus
                            value={editing.value}
                            aria-label={`${row.pointOfMeasure} size ${sz.toUpperCase()}`}
                            onChange={(e) => setEditing({ ...editing, value: e.target.value })}
                            onBlur={commitEdit}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') commitEdit();
                              if (e.key === 'Escape') {
                                setEditing(null);
                                setInputError(null);
                              }
                            }}
                            className="w-16 px-1.5 py-1 text-right text-xs font-mono-tabular border border-[var(--border-strong)] bg-[var(--surface-elevated)] text-[var(--ink-primary)]"
                          />
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setEditing({ rowId: row.id, field: sz, value: toDisplay(row[sz], units) });
                              setInputError(null);
                            }}
                            className="px-2 py-1 text-xs font-mono-tabular text-[var(--ink-primary)] hover:bg-[var(--surface-hover)] cursor-pointer"
                          >
                            {toDisplay(row[sz], units)}
                          </button>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Pocket Specifications & Construction Notes */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 pt-2">
        <section aria-label="Pocket specifications">
          <h2 className="text-sm font-display font-semibold text-[var(--ink-primary)] mb-3">
            Pocket Specifications
          </h2>
          <div className="divide-y divide-[var(--border-hairline)] border-t border-b border-[var(--border-hairline)]">
            {techPack.pockets.map((p) => (
              <div key={p.id} className="py-3.5 space-y-1">
                <div className="flex items-baseline justify-between gap-4">
                  <h3 className="text-xs font-medium text-[var(--ink-primary)]">{p.name}</h3>
                  <span className="text-xs font-mono-tabular text-[var(--ink-secondary)] whitespace-nowrap shrink-0">
                    {toDisplay(p.widthCm, units)} × {toDisplay(p.heightCm, units)} {units}
                  </span>
                </div>
                <p className="text-[11px] text-[var(--ink-muted)]">{p.placement}</p>
                <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">{p.construction}</p>
              </div>
            ))}
          </div>
        </section>

        <section aria-label="Construction notes">
          <h2 className="text-sm font-display font-semibold text-[var(--ink-primary)] mb-3">
            Construction Callouts
          </h2>
          <ol className="divide-y divide-[var(--border-hairline)] border-t border-b border-[var(--border-hairline)]">
            {techPack.constructionNotes.map((note, idx) => (
              <li key={note} className="py-3.5 flex gap-3 text-xs leading-relaxed text-[var(--ink-secondary)]">
                <span className="font-mono-tabular text-[var(--ink-muted)] shrink-0">
                  {String(idx + 1).padStart(2, '0')}.
                </span>
                <span>{note}</span>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </div>
  );
}
