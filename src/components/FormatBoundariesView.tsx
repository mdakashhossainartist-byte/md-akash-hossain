import type { AssetRecord } from '../core/schemas';

interface FormatBoundariesViewProps {
  assets: AssetRecord[];
  onOpenImport: () => void;
}

interface BoundaryRow {
  format: string;
  magic: string;
  boundary: 'Editable' | 'Preview-Only' | 'Unsupported' | 'Quarantined';
  stage: string;
  guarantee: string;
}

const FORMAT_MATRIX: ReadonlyArray<BoundaryRow> = [
  {
    format: 'Raster (PNG, JPEG, WebP)',
    magic: '89 50 4E 47 / FF D8 FF / RIFF',
    boundary: 'Editable',
    stage: 'Gate ready · Worker edits in Stage 2',
    guarantee: 'Dimension cap 16,384 px / 100 MP. EXIF/XMP text neutralized as inert data_plane records.',
  },
  {
    format: 'Vector (Static SVG)',
    magic: 'SVG / XML header',
    boundary: 'Editable',
    stage: 'Gate ready · Tracing in Stage 2',
    guarantee: 'Inline scripts, event handlers, foreignObject, and XML ENTITY/DOCTYPE trigger immediate quarantine.',
  },
  {
    format: 'Adobe Photoshop (PSD)',
    magic: '8BPS',
    boundary: 'Preview-Only',
    stage: 'Boundary live · Header engine in Stage 2',
    guarantee: 'Flattened thumbnail/metadata only. Multi-layer blend modes, smart objects & live effects are Unsupported.',
  },
  {
    format: 'Adobe Illustrator (PDF-compatible AI)',
    magic: '%PDF- (.ai)',
    boundary: 'Preview-Only',
    stage: 'Boundary live · Inspection in Stage 2',
    guarantee: 'Static PDF stream preview/metadata only. Proprietary Illustrator live effects are Unsupported.',
  },
  {
    format: 'PostScript AI / EPS & Legacy OLE Office',
    magic: '%!PS-Adobe / D0 CF 11 E0',
    boundary: 'Unsupported',
    stage: 'Enforced in Stage 1 (ERR_UNSUPPORTED_CONSTRUCT)',
    guarantee: 'PostScript interpreter permanently disabled; legacy .doc/.xls/.ppt and encrypted/DRM files rejected cleanly.',
  },
  {
    format: 'Documents (Static PDF)',
    magic: '%PDF-',
    boundary: 'Preview-Only',
    stage: 'Boundary live · Export in Stage 3',
    guarantee: 'Embedded JS/actions and external URI fetches ignored fail-closed. Clean typed export in Stage 3.',
  },
  {
    format: 'OOXML (DOCX, XLSX, PPTX)',
    magic: 'PK 03 04 (OOXML)',
    boundary: 'Preview-Only',
    stage: 'Boundary live · Schema parser in Stage 3',
    guarantee: 'Zip-slip canonicalization, <= 100:1 ratio cap, external links inert, formula prefixes neutralized.',
  },
  {
    format: 'Macro Office (DOCM, XLSM, PPTM / vbaProject.bin)',
    magic: 'PK 03 04 (VBA)',
    boundary: 'Quarantined',
    stage: 'Blocked fail-closed (ERR_MACRO_PAYLOAD_BLOCKED)',
    guarantee: 'All macro-enabled Office containers and embedded VBA streams isolated before parsing.',
  },
  {
    format: 'Archives (ZIP)',
    magic: 'PK 03 04',
    boundary: 'Preview-Only',
    stage: 'Bomb guard live · Unpack sandbox in Stage 2',
    guarantee: 'Max 500 entries, max depth 8, symlinks blocked, 256 MiB uncompressed ceiling.',
  },
  {
    format: 'Executables & Scripts (EXE, ELF, Mach-O, #!)',
    magic: 'MZ / 7F 45 4C 46 / #!',
    boundary: 'Quarantined',
    stage: 'Blocked fail-closed (ERR_DISGUISED_EXECUTABLE)',
    guarantee: 'Rejected regardless of renamed extension or browser-reported MIME type.',
  },
];

export function FormatBoundariesView({ assets, onOpenImport }: FormatBoundariesViewProps) {
  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4 pb-4 border-b border-[var(--border-hairline)]">
        <div>
          <h1 className="text-2xl font-display font-semibold tracking-tight text-[var(--ink-primary)]">
            Format Boundaries
          </h1>
          <p className="text-sm text-[var(--ink-secondary)] mt-1 max-w-2xl leading-relaxed">
            Explicit honesty between editable pipelines, preview-only containers, and fail-closed quarantine rules. Stage 1 arms intake validation; media and office workers land in Stages 2 and 3.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenImport}
          className="px-4 py-2 text-xs font-medium bg-[var(--accent-primary)] text-[var(--accent-primary-ink)] hover:bg-[var(--accent-primary-hover)] studio-transition whitespace-nowrap shrink-0 cursor-pointer"
        >
          Inspect local file
        </button>
      </div>

      {/* Capability Boundary Matrix */}
      <div className="overflow-x-auto border border-[var(--border-hairline)]">
        <table className="w-full text-left border-collapse min-w-[700px]">
          <thead>
            <tr className="border-b border-[var(--border-hairline)] bg-[var(--surface-panel)] text-xs text-[var(--ink-muted)]">
              <th className="py-2.5 px-4 font-medium">Format Family</th>
              <th className="py-2.5 px-4 font-medium">Magic Signature</th>
              <th className="py-2.5 px-4 font-medium">Boundary</th>
              <th className="py-2.5 px-4 font-medium">Status</th>
              <th className="py-2.5 px-4 font-medium">Enforced Safeguard</th>
            </tr>
          </thead>
          <tbody className="text-xs divide-y divide-[var(--border-hairline)]">
            {FORMAT_MATRIX.map((row) => {
              const colorClass =
                row.boundary === 'Editable'
                  ? 'text-[var(--signal-safe)]'
                  : row.boundary === 'Preview-Only'
                    ? 'text-[var(--signal-caution)]'
                    : row.boundary === 'Unsupported'
                      ? 'text-[var(--ink-secondary)]'
                      : 'text-[var(--signal-blocked)]';
              return (
                <tr key={row.format} className="hover:bg-[var(--surface-panel)]/60 studio-transition">
                  <td className="py-3 px-4 text-[var(--ink-primary)] font-medium whitespace-nowrap">
                    {row.format}
                  </td>
                  <td className="py-3 px-4 font-mono-tabular text-[var(--ink-secondary)] whitespace-nowrap">
                    {row.magic}
                  </td>
                  <td className={`py-3 px-4 font-medium whitespace-nowrap ${colorClass}`}>
                    {row.boundary}
                  </td>
                  <td className="py-3 px-4 text-[var(--ink-secondary)] whitespace-nowrap">
                    {row.stage}
                  </td>
                  <td className="py-3 px-4 text-[var(--ink-secondary)] leading-relaxed max-w-md">
                    {row.guarantee}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Accepted Intake Queue */}
      <section aria-label="Accepted local assets">
        <h2 className="text-sm font-display font-semibold text-[var(--ink-primary)] mb-3">
          Validated Local Assets ({assets.length})
        </h2>
        {assets.length === 0 ? (
          <div className="p-6 border border-[var(--border-hairline)] bg-[var(--surface-panel)] text-sm text-[var(--ink-secondary)]">
            No local files imported yet. Drop any image, SVG, PSD, AI, PDF, or Office file via <span className="text-[var(--ink-primary)] font-medium">Import File</span> or run the Stage 1 self-test fixtures in Security.
          </div>
        ) : (
          <div className="overflow-x-auto border border-[var(--border-hairline)]">
            <table className="w-full text-left border-collapse min-w-[680px]">
              <thead>
                <tr className="border-b border-[var(--border-hairline)] bg-[var(--surface-panel)] text-xs text-[var(--ink-muted)]">
                  <th className="py-2.5 px-4 font-medium">Canonical Path</th>
                  <th className="py-2.5 px-4 font-medium">Detected Header</th>
                  <th className="py-2.5 px-4 font-medium">Boundary</th>
                  <th className="py-2.5 px-4 font-medium text-right">Bytes</th>
                  <th className="py-2.5 px-4 font-medium">SHA-256</th>
                </tr>
              </thead>
              <tbody className="text-xs divide-y divide-[var(--border-hairline)]">
                {assets.map((asset) => (
                  <tr key={asset.id} className="hover:bg-[var(--surface-panel)]/60">
                    <td className="py-3 px-4">
                      <div className="font-medium text-[var(--ink-primary)]">{asset.canonicalPath}</div>
                      {asset.injectionFlags.length > 0 && (
                        <div className="text-[11px] text-[var(--signal-caution)] mt-0.5">
                          Neutralized metadata directive: {asset.injectionFlags.join(', ')}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono-tabular text-[var(--ink-secondary)]">
                      {asset.magicSignature}
                    </td>
                    <td
                      className={`py-3 px-4 font-medium whitespace-nowrap ${
                        asset.capability === 'editable'
                          ? 'text-[var(--signal-safe)]'
                          : 'text-[var(--signal-caution)]'
                      }`}
                    >
                      {asset.capability === 'editable' ? 'Editable' : 'Preview-Only'}
                    </td>
                    <td className="py-3 px-4 font-mono-tabular text-right text-[var(--ink-secondary)]">
                      {asset.byteSize.toLocaleString()}
                    </td>
                    <td className="py-3 px-4 font-mono-tabular text-[var(--ink-muted)]">
                      {asset.sha256.slice(0, 14)}…
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
