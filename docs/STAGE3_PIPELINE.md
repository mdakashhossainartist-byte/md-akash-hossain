# mad studio — Stage 3 Office, PDF/PPTX & Tech-Pack Pipeline

**Stage**: 3 of 4 (Schema-Validated Export Pipeline & Defensive Import Guards)  
**Date**: 2026-12-27  
**Added Dependencies**: `0` (pure TypeScript zero-dependency builders; `bun.lock` unchanged).

## Implemented Capabilities

1. **Uncompressed STORE ZIP Builder (`src/core/zipBuilder.ts`)**: CRC-32 + PKZIP method `0` (compression ratio strictly `1:1`, deterministic headers, zero compression-bomb risk).
2. **Printable PDF 1.4 Tech-Pack (`buildTechPackPdfBytes`)**: Generates valid A4 monochrome PDF 1.4 with exact `xref` byte offsets, graded measurements (`cm`/`in`), pocket specs, construction notes, and a vector flat-sketch emblem. Zero `/JavaScript`, `/OpenAction`, `/Launch`, or `/URI` tokens.
3. **JPG/PNG → PDF Sheet (`buildImageSheetPdfBytes`)**: Wraps verified JPEG streams (`/DCTDecode`) cleanly into single-page A4 PDF 1.4 sheets (PNG rasterizes locally through `<canvas>` first).
4. **Macro-Free OOXML Generators (`XLSX`, `DOCX`, `PPTX`)**: XML-escaped, formula-neutralized spreadsheets, spec documents, and 2-slide presentation decks verified against our own `inspectZipCentralDirectory()`.
5. **Formula-Injection-Safe CSV (`buildMeasurementsCsv`)**: Neutralizes leading `=`, `+`, `-`, `@`, tab, and CR characters per RFC 4180 quoting.
6. **Strict Tech-Pack JSON Importer (`parseImportedTechPackJson`)**: Rejects `> 512 KiB` payloads, `__proto__`/`constructor`/`prototype` keys, and out-of-range measurements (`0–400 cm`), sanitizes all text fields against prompt injection, and creates a safety snapshot before replacing active state.

## Format Honesty Boundary

- **Outbound generation** produces clean, macro-free `PDF`, `XLSX`, `DOCX`, `PPTX`, `CSV`, and `JSON` bundles locally.
- **Inbound parsing** of arbitrary third-party `PDF`/`DOCX`/`XLSX`/`PPTX` remains strictly `preview_only` (macros quarantined via `ERR_MACRO_PAYLOAD_BLOCKED`; legacy binary OLE `.doc`/`.xls`/`.ppt` classified `unsupported`).
- Native Android APK compilation/signing, external CVE feeds, `.woff2` font licensing, and production HTTP header CSP without `'unsafe-eval'` remain **`UNVERIFIED / NOT_FOUND`**.
