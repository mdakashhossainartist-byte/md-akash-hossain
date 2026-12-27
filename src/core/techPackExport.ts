/**
 * Stage 3 Safe Office, PDF & Fashion Tech-Pack Pipeline for mad studio.
 * Generates clean, macro-free, link-free local exports (PDF, CSV, XLSX, DOCX, PPTX)
 * and validates imported tech-pack JSON strictly against schema & data-plane rules.
 */

import { StudioError, StudioErrorCode } from './errors';
import {
  validateMeasurementValue,
  type MeasurementRow,
  type PocketSpec,
  type TechPackDocument,
  type UnitSystem,
} from './schemas';
import { parseJpegHeader } from './mediaParsers';
import { sanitizeUntrustedText } from './securityGate';
import { buildStoreZipBytes } from './zipBuilder';

const enc = new TextEncoder();

export function escapeXml(raw: string): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Neutralizes CSV / spreadsheet formula injection prefixes (=, +, -, @, tab, CR).
 */
export function neutralizeSpreadsheetCell(raw: string | number): string {
  const s = String(raw ?? '');
  if (typeof raw === 'number' && Number.isFinite(raw)) return String(raw);
  if (/^[=+\-@\t\r]/.test(s)) {
    return `'${s}`;
  }
  return s;
}

function csvField(raw: string | number): string {
  const safe = neutralizeSpreadsheetCell(raw);
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function fmtUnit(cm: number, units: UnitSystem): number {
  const val = units === 'in' ? cm / 2.54 : cm;
  return Math.round(val * 100) / 100;
}

function escapePdfText(raw: string): string {
  return String(raw ?? '')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)')
    .slice(0, 140);
}

/**
 * Builds a clean, formula-injection-safe CSV tech-pack specification.
 */
export function buildMeasurementsCsv(techPack: TechPackDocument, units: UnitSystem): string {
  const lines: string[] = [];
  lines.push(['Style Code', 'Title', 'Season', 'Units', 'Primary Fabric', 'Weight (GSM)'].map(csvField).join(','));
  lines.push(
    [techPack.styleCode, techPack.title, techPack.season, units, techPack.primaryFabric, techPack.fabricWeightGsm]
      .map(csvField)
      .join(',')
  );
  lines.push('');
  lines.push(['Code', 'Point of Measure', `Tol (${units})`, 'XS', 'S', 'M', 'L', 'XL'].map(csvField).join(','));
  for (const r of techPack.measurements) {
    lines.push(
      [
        r.code,
        r.pointOfMeasure,
        fmtUnit(r.toleranceCm, units),
        fmtUnit(r.xs, units),
        fmtUnit(r.s, units),
        fmtUnit(r.m, units),
        fmtUnit(r.l, units),
        fmtUnit(r.xl, units),
      ]
        .map(csvField)
        .join(',')
    );
  }
  lines.push('');
  lines.push(['Pocket', 'Placement', `Width (${units})`, `Height (${units})`, 'Construction'].map(csvField).join(','));
  for (const p of techPack.pockets) {
    lines.push(
      [p.name, p.placement, fmtUnit(p.widthCm, units), fmtUnit(p.heightCm, units), p.construction]
        .map(csvField)
        .join(',')
    );
  }
  return lines.join('\r\n') + '\r\n';
}

function assemblePdfFromObjects(objects: string[]): Uint8Array {
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [0];
  let cursor = 0;

  const pushStr = (s: string) => {
    const b = enc.encode(s);
    chunks.push(b);
    cursor += b.length;
  };
  const pushBytes = (b: Uint8Array) => {
    chunks.push(b);
    cursor += b.length;
  };

  pushStr('%PDF-1.4\n');
  for (let i = 0; i < objects.length; i += 1) {
    offsets.push(cursor);
    pushStr(`${i + 1} 0 obj\n${objects[i]}\nendobj\n`);
  }

  const xrefPos = cursor;
  pushStr(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`);
  for (let i = 1; i <= objects.length; i += 1) {
    pushStr(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }
  pushStr(`trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`);

  const out = new Uint8Array(cursor);
  let pos = 0;
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.length;
  }
  void pushBytes;
  return out;
}

/**
 * Generates a real A4 monochrome PDF 1.4 tech-pack spec sheet with zero JS,
 * zero OpenAction, zero external URIs, and exact xref byte offsets.
 */
export function buildTechPackPdfBytes(techPack: TechPackDocument, units: UnitSystem): Uint8Array {
  const cmds: string[] = [];
  const textLine = (x: number, y: number, font: 'F1' | 'F2', size: number, txt: string) => {
    cmds.push(`BT /${font} ${size} Tf 1 0 0 1 ${x} ${y} Tm (${escapePdfText(txt)}) Tj ET`);
  };
  const hLine = (x1: number, x2: number, y: number, w = 0.6) => {
    cmds.push(`${w} w ${x1} ${y} m ${x2} ${y} l S`);
  };

  // Header
  textLine(42, 795, 'F1', 16, `mad studio  /  ${techPack.styleCode}  ${techPack.title}`);
  textLine(42, 777, 'F2', 8.5, `${techPack.season}  |  ${techPack.status}  |  Units: ${units.toUpperCase()}`);
  hLine(42, 553, 766, 1.0);

  // Material summary
  textLine(42, 748, 'F1', 9.5, 'Primary Fabric');
  textLine(42, 734, 'F2', 8.5, `${techPack.primaryFabric} (${techPack.fabricWeightGsm} gsm)`);
  textLine(42, 718, 'F1', 9.5, 'Colorways');
  textLine(42, 704, 'F2', 8.5, techPack.colorways.join('  /  '));
  hLine(42, 553, 692, 0.5);

  // Minimal flat-sketch wireframe emblem (vector, right side of top summary)
  cmds.push('0.8 w 465 748 m 495 752 l 525 748 l 540 732 l 532 702 l 520 704 l 516 728 l 516 696 l 474 696 l 474 728 l 470 704 l 458 702 l 450 732 l 465 748 l S');

  // Graded Measurements table
  let y = 670;
  textLine(42, y, 'F1', 10, `Graded Measurements (${units})`);
  y -= 16;
  textLine(42, y, 'F2', 8, 'CODE  POINT OF MEASURE                     TOL      XS      S       M       L      XL');
  hLine(42, 553, y - 5, 0.6);
  y -= 16;

  for (const r of techPack.measurements) {
    const pom = r.pointOfMeasure.slice(0, 34).padEnd(34, ' ');
    const line = [
      r.code.padEnd(5, ' '),
      pom,
      String(fmtUnit(r.toleranceCm, units)).padStart(5, ' '),
      String(fmtUnit(r.xs, units)).padStart(6, ' '),
      String(fmtUnit(r.s, units)).padStart(6, ' '),
      String(fmtUnit(r.m, units)).padStart(6, ' '),
      String(fmtUnit(r.l, units)).padStart(6, ' '),
      String(fmtUnit(r.xl, units)).padStart(6, ' '),
    ].join(' ');
    textLine(42, y, 'F2', 8, line);
    y -= 14;
  }

  hLine(42, 553, y + 4, 0.5);
  y -= 16;

  // Pocket Specifications
  textLine(42, y, 'F1', 10, 'Pocket Specifications');
  y -= 15;
  for (const p of techPack.pockets) {
    textLine(
      42,
      y,
      'F1',
      8.5,
      `${p.name}  [${fmtUnit(p.widthCm, units)} x ${fmtUnit(p.heightCm, units)} ${units}]`
    );
    y -= 11;
    textLine(42, y, 'F2', 7.8, p.placement);
    y -= 11;
    textLine(42, y, 'F2', 7.8, p.construction.slice(0, 96));
    y -= 16;
  }

  hLine(42, 553, y + 4, 0.5);
  y -= 16;

  // Construction notes
  textLine(42, y, 'F1', 10, 'Construction Callouts');
  y -= 14;
  techPack.constructionNotes.forEach((n, idx) => {
    textLine(42, y, 'F2', 8, `${String(idx + 1).padStart(2, '0')}. ${n.slice(0, 95)}`);
    y -= 13;
  });

  // Footer
  hLine(42, 553, 52, 0.5);
  textLine(42, 38, 'F2', 7.5, 'Generated locally by mad studio · zero-egress · no embedded scripts or external links');

  const stream = cmds.join('\n');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>',
    `<< /Length ${enc.encode(stream).length} >>\nstream\n${stream}\nendstream`,
  ];

  return assemblePdfFromObjects(objects);
}

/**
 * Wraps a validated raw JPEG byte stream into a clean single-page A4 PDF 1.4 sheet.
 */
export function buildImageSheetPdfBytes(jpegBytes: Uint8Array, label: string): Uint8Array {
  const header = parseJpegHeader(jpegBytes);
  if (!header.ok) {
    throw new StudioError(header.errorCode, header.reason);
  }
  const pageW = 595;
  const pageH = 842;
  const maxW = 511;
  const maxH = 700;
  const scale = Math.min(maxW / header.width, maxH / header.height);
  const drawW = Math.round(header.width * scale * 10) / 10;
  const drawH = Math.round(header.height * scale * 10) / 10;
  const x = Math.round((pageW - drawW) / 2);
  const y = Math.round((pageH - drawH) / 2);

  const content = [
    `BT /F1 10 Tf 1 0 0 1 42 800 Tm (${escapePdfText(`mad studio  /  ${label}`)}) Tj ET`,
    `q ${drawW} 0 0 ${drawH} ${x} ${y} cm /Im1 Do Q`,
  ].join('\n');

  const prefixParts: Uint8Array[] = [];
  const offsets: number[] = [0];
  let cursor = 0;

  const push = (val: string | Uint8Array) => {
    const b = typeof val === 'string' ? enc.encode(val) : val;
    prefixParts.push(b);
    cursor += b.length;
  };

  push('%PDF-1.4\n');
  const writeObj = (num: number, body: string) => {
    offsets[num] = cursor;
    push(`${num} 0 obj\n${body}\nendobj\n`);
  };

  writeObj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  writeObj(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  writeObj(
    3,
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> /XObject << /Im1 5 0 R >> >> /Contents 6 0 R >>'
  );
  writeObj(4, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');

  offsets[5] = cursor;
  push(
    `5 0 obj\n<< /Type /XObject /Subtype /Image /Width ${header.width} /Height ${header.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n`
  );
  push(jpegBytes);
  push('\nendstream\nendobj\n');

  writeObj(6, `<< /Length ${enc.encode(content).length} >>\nstream\n${content}\nendstream`);

  const xrefPos = cursor;
  push(`xref\n0 7\n0000000000 65535 f \n`);
  for (let i = 1; i <= 6; i += 1) {
    push(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }
  push(`trailer\n<< /Size 7 /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`);

  const total = new Uint8Array(cursor);
  let p = 0;
  for (const part of prefixParts) {
    total.set(part, p);
    p += part.length;
  }
  return total;
}

const OOXML_REL_NS = 'http://schemas.openxmlformats.org/package/2006/relationships';
const OOXML_DOC_REL_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

function colLetter(index: number): string {
  return String.fromCharCode(65 + index);
}

/**
 * Generates a valid, macro-free OOXML .xlsx spreadsheet containing graded measurements.
 */
export function buildTechPackXlsxBytes(techPack: TechPackDocument, units: UnitSystem): Uint8Array {
  const rows: Array<Array<string | number>> = [
    ['Style', techPack.styleCode, 'Title', techPack.title, 'Season', techPack.season],
    ['Fabric', techPack.primaryFabric, 'GSM', techPack.fabricWeightGsm, 'Units', units.toUpperCase()],
    [],
    ['Code', 'Point of Measure', `Tol (${units})`, 'XS', 'S', 'M', 'L', 'XL'],
    ...techPack.measurements.map((r) => [
      r.code,
      r.pointOfMeasure,
      fmtUnit(r.toleranceCm, units),
      fmtUnit(r.xs, units),
      fmtUnit(r.s, units),
      fmtUnit(r.m, units),
      fmtUnit(r.l, units),
      fmtUnit(r.xl, units),
    ]),
  ];

  const rowXml = rows
    .map((cells, rIdx) => {
      const cellXml = cells
        .map((val, cIdx) => {
          const ref = `${colLetter(cIdx)}${rIdx + 1}`;
          if (typeof val === 'number' && Number.isFinite(val)) {
            return `<c r="${ref}"><v>${val}</v></c>`;
          }
          const safe = escapeXml(neutralizeSpreadsheetCell(val));
          return `<c r="${ref}" t="inlineStr"><is><t>${safe}</t></is></c>`;
        })
        .join('');
      return `<row r="${rIdx + 1}">${cellXml}</row>`;
    })
    .join('');

  return buildStoreZipBytes([
    {
      path: '[Content_Types].xml',
      content: `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`,
    },
    {
      path: '_rels/.rels',
      content: `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="${OOXML_REL_NS}"><Relationship Id="rId1" Type="${OOXML_DOC_REL_NS}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    },
    {
      path: 'xl/workbook.xml',
      content: `<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${OOXML_DOC_REL_NS}"><sheets><sheet name="${escapeXml(techPack.styleCode)}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    },
    {
      path: 'xl/_rels/workbook.xml.rels',
      content: `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="${OOXML_REL_NS}"><Relationship Id="rId1" Type="${OOXML_DOC_REL_NS}/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
    },
    {
      path: 'xl/worksheets/sheet1.xml',
      content: `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rowXml}</sheetData></worksheet>`,
    },
  ]);
}

/**
 * Generates a valid, macro-free OOXML .docx specification document.
 */
export function buildTechPackDocxBytes(techPack: TechPackDocument, units: UnitSystem): Uint8Array {
  const para = (text: string) =>
    `<w:p><w:r><w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r></w:p>`;

  const body = [
    para(`mad studio — ${techPack.styleCode} ${techPack.title}`),
    para(`${techPack.season} | ${techPack.status}`),
    para(`Primary Fabric: ${techPack.primaryFabric} (${techPack.fabricWeightGsm} gsm)`),
    para(`Colorways: ${techPack.colorways.join(' / ')}`),
    para(''),
    para(`Graded Measurements (${units}):`),
    ...techPack.measurements.map((r) =>
      para(
        `${r.code}. ${r.pointOfMeasure} | Tol ±${fmtUnit(r.toleranceCm, units)} | XS ${fmtUnit(r.xs, units)} / S ${fmtUnit(r.s, units)} / M ${fmtUnit(r.m, units)} / L ${fmtUnit(r.l, units)} / XL ${fmtUnit(r.xl, units)}`
      )
    ),
    para(''),
    para('Pocket Specifications:'),
    ...techPack.pockets.map((p) =>
      para(`${p.name} (${fmtUnit(p.widthCm, units)} x ${fmtUnit(p.heightCm, units)} ${units}) — ${p.placement}. ${p.construction}`)
    ),
    para(''),
    para('Construction Callouts:'),
    ...techPack.constructionNotes.map((n, i) => para(`${i + 1}. ${n}`)),
  ].join('');

  return buildStoreZipBytes([
    {
      path: '[Content_Types].xml',
      content: `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`,
    },
    {
      path: '_rels/.rels',
      content: `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="${OOXML_REL_NS}"><Relationship Id="rId1" Type="${OOXML_DOC_REL_NS}/officeDocument" Target="word/document.xml"/></Relationships>`,
    },
    {
      path: 'word/document.xml',
      content: `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}<w:sectPr/></w:body></w:document>`,
    },
  ]);
}

function makeSimpleSlideXml(title: string, lines: string[]): string {
  const paras = [title, ...lines]
    .map((line, i) => {
      const sz = i === 0 ? 2800 : 1400;
      const bold = i === 0 ? ' b="1"' : '';
      return `<a:p><a:r><a:rPr lang="en-US" sz="${sz}"${bold}/><a:t>${escapeXml(line)}</a:t></a:r></a:p>`;
    })
    .join('');

  return `<?xml version="1.0" encoding="UTF-8"?><p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/><p:sp><p:nvSpPr><p:cNvPr id="2" name="Content"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="457200" y="457200"/><a:ext cx="8229600" cy="5943600"/></a:xfrm><a:prstGeom prst="rect"/></p:spPr><p:txBody><a:bodyPr/><a:lstStyle/>${paras}</p:txBody></p:sp></p:spTree></p:cSld></p:sld>`;
}

/**
 * Generates a valid, macro-free 2-slide OOXML .pptx tech-pack deck.
 */
export function buildTechPackPptxBytes(techPack: TechPackDocument, units: UnitSystem): Uint8Array {
  const slide1 = makeSimpleSlideXml(`${techPack.styleCode} — ${techPack.title}`, [
    `${techPack.season} | ${techPack.status}`,
    `Fabric: ${techPack.primaryFabric} (${techPack.fabricWeightGsm} gsm)`,
    `Colorways: ${techPack.colorways.join(' / ')}`,
    ...techPack.trims.slice(0, 4).map((t) => `Trim: ${t}`),
  ]);

  const slide2 = makeSimpleSlideXml(`Measurements (${units}) & Pocket Specs`, [
    ...techPack.measurements
      .slice(0, 6)
      .map((r) => `${r.code}: ${r.pointOfMeasure} — M ${fmtUnit(r.m, units)} ${units} (±${fmtUnit(r.toleranceCm, units)})`),
    ...techPack.pockets.map((p) => `Pocket: ${p.name} (${fmtUnit(p.widthCm, units)}×${fmtUnit(p.heightCm, units)} ${units})`),
  ]);

  return buildStoreZipBytes([
    {
      path: '[Content_Types].xml',
      content: `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/><Override PartName="/ppt/slides/slide1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/><Override PartName="/ppt/slides/slide2.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/></Types>`,
    },
    {
      path: '_rels/.rels',
      content: `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="${OOXML_REL_NS}"><Relationship Id="rId1" Type="${OOXML_DOC_REL_NS}/officeDocument" Target="ppt/presentation.xml"/></Relationships>`,
    },
    {
      path: 'ppt/presentation.xml',
      content: `<?xml version="1.0" encoding="UTF-8"?><p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="${OOXML_DOC_REL_NS}"><p:sldIdLst><p:sldId id="256" r:id="rId1"/><p:sldId id="257" r:id="rId2"/></p:sldIdLst><p:sldSz cx="9144000" cy="6858000" type="screen4x3"/></p:presentation>`,
    },
    {
      path: 'ppt/_rels/presentation.xml.rels',
      content: `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="${OOXML_REL_NS}"><Relationship Id="rId1" Type="${OOXML_DOC_REL_NS}/slide" Target="slides/slide1.xml"/><Relationship Id="rId2" Type="${OOXML_DOC_REL_NS}/slide" Target="slides/slide2.xml"/></Relationships>`,
    },
    { path: 'ppt/slides/slide1.xml', content: slide1 },
    { path: 'ppt/slides/slide2.xml', content: slide2 },
  ]);
}

function hasPrototypeKey(raw: string): boolean {
  return /"(__proto__|constructor|prototype)"\s*:/.test(raw);
}

/**
 * Strictly validates and sanitizes an imported tech-pack JSON payload.
 * Blocks prototype pollution, rejects out-of-range dimensions, and neutralizes
 * embedded prompt-injection directives inside text fields.
 */
export function parseImportedTechPackJson(rawJson: string): {
  techPack: TechPackDocument;
  sanitizedFlags: string[];
} {
  if (rawJson.length > 512 * 1024) {
    throw new StudioError(StudioErrorCode.FILE_TOO_LARGE, 'Tech-pack JSON exceeds 512 KiB safety cap.');
  }
  if (hasPrototypeKey(rawJson)) {
    throw new StudioError(StudioErrorCode.IPC_ENVELOPE_REJECTED, 'Forbidden prototype key detected in JSON.');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new StudioError(StudioErrorCode.SCHEMA_INVALID, 'Tech-pack JSON failed syntax parsing.');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new StudioError(StudioErrorCode.SCHEMA_INVALID, 'Tech-pack root must be a JSON object.');
  }

  const obj = parsed as Record<string, unknown>;
  const flags: string[] = [];
  const cleanStr = (val: unknown, fallback: string, maxLen = 240): string => {
    const res = sanitizeUntrustedText(typeof val === 'string' ? val : fallback, maxLen);
    for (const f of res.flags) {
      if (!flags.includes(f)) flags.push(f);
    }
    return res.clean;
  };

  if (!Array.isArray(obj.measurements) || obj.measurements.length === 0 || obj.measurements.length > 60) {
    throw new StudioError(StudioErrorCode.SCHEMA_INVALID, 'measurements must contain 1–60 valid rows.');
  }

  const measurements: MeasurementRow[] = obj.measurements.map((entry, idx) => {
    if (!entry || typeof entry !== 'object') {
      throw new StudioError(StudioErrorCode.SCHEMA_INVALID, `Measurement row ${idx + 1} is invalid.`);
    }
    const r = entry as Record<string, unknown>;
    return {
      id: `m_${idx + 1}`,
      code: cleanStr(r.code, String(idx + 1), 8),
      pointOfMeasure: cleanStr(r.pointOfMeasure, 'Unnamed point', 120),
      toleranceCm: validateMeasurementValue(Number(r.toleranceCm), 'toleranceCm'),
      xs: validateMeasurementValue(Number(r.xs), 'xs'),
      s: validateMeasurementValue(Number(r.s), 's'),
      m: validateMeasurementValue(Number(r.m), 'm'),
      l: validateMeasurementValue(Number(r.l), 'l'),
      xl: validateMeasurementValue(Number(r.xl), 'xl'),
    };
  });

  const pockets: PocketSpec[] = Array.isArray(obj.pockets)
    ? obj.pockets.slice(0, 20).map((entry, idx) => {
        const p = (entry ?? {}) as Record<string, unknown>;
        return {
          id: `p_${idx + 1}`,
          name: cleanStr(p.name, `Pocket ${idx + 1}`, 80),
          placement: cleanStr(p.placement, '', 160),
          widthCm: validateMeasurementValue(Number(p.widthCm ?? 0), 'widthCm'),
          heightCm: validateMeasurementValue(Number(p.heightCm ?? 0), 'heightCm'),
          construction: cleanStr(p.construction, '', 240),
        };
      })
    : [];

  const techPack: TechPackDocument = {
    id: `tp_import_${Date.now()}`,
    styleCode: cleanStr(obj.styleCode, 'MS-IMPORT', 32),
    title: cleanStr(obj.title, 'Imported Tech-Pack', 100),
    season: cleanStr(obj.season, 'Custom Season', 60),
    status: cleanStr(obj.status, 'Imported · Verified Schema', 60),
    primaryFabric: cleanStr(obj.primaryFabric, 'Unspecified', 160),
    fabricWeightGsm: Math.max(0, Math.min(2000, Math.round(Number(obj.fabricWeightGsm) || 0))),
    trims: Array.isArray(obj.trims) ? obj.trims.slice(0, 20).map((t) => cleanStr(t, '', 140)) : [],
    colorways: Array.isArray(obj.colorways) ? obj.colorways.slice(0, 12).map((c) => cleanStr(c, '', 48)) : [],
    constructionNotes: Array.isArray(obj.constructionNotes)
      ? obj.constructionNotes.slice(0, 24).map((n) => cleanStr(n, '', 240))
      : [],
    measurements,
    pockets,
    updatedAt: new Date().toISOString(),
  };

  return { techPack, sanitizedFlags: flags };
}
