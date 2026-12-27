# mad studio — Stage 2 Media, Vector & PSD/AI Engine

**Stage**: 2 of 4 (Sandboxed Web Worker, Binary Header Parsers, Raster Engine, Vector Tracer)  
**Date**: 2026-12-27  
**Added Dependencies**: `0` (zero new packages added to `package.json` or `bun.lock`).

## Implemented Capabilities

1. **Isolated Web Worker Execution (`src/workers/mediaWorker.ts` + `src/core/workerClient.ts`)**:
   - Strict message action allowlist (`EDIT_RASTER`, `TRACE_SVG`, `INSPECT_HEADER`, `SELF_TEST_HANG`).
   - Hard parent-side abort calls `worker.terminate()` on timeout (`ERR_WORKER_TIMEOUT`), preventing pathological inputs from hanging the UI thread.
   - Mismatched `requestId` responses terminate fail-closed.
2. **Safe Binary Header Parsers (`src/core/mediaParsers.ts`)**:
   - `parsePngHeader` & `parseJpegHeader`: validate dimensions before decoding; loop-bounded JPEG segment walking.
   - `parsePsdHeader`: read-only `8BPS` PSD/PSB metadata (`preview_only`); multi-layer blend modes, adjustment layers, smart objects, and live text effects explicitly reported as `unsupported`.
   - `parseAiPdfHeader`: detects `%PDF-` version, `/MediaBox`, sanitized `/Title`, and flags/ignores `/JavaScript`, `/JS`, `/OpenAction`, `/Launch`, `/SubmitForm`, `/URI`.
   - `inspectZipCentralDirectory`: inspects Central Directory headers without decompressing any streams; blocks zip-slip (`..`), Unix symlinks (`0o120000`), decompression bombs (`> 100:1`), and embedded `vbaProject.bin` macro streams.
3. **Deterministic Raster Engine (`src/core/rasterEngine.ts`)**:
   - Corner-sampled background removal with soft feather, exposure, contrast, monochrome desaturate, crop presets (`original`, `square`, `3:4`, `16:9`), and bounds-checked nearest resize.
   - Local-only `MS-2601` sample garment swatch bitmap generator (zero external images).
   - Approval-gated local exports (`PNG`, `JPEG`, `WebP`) via `blob:` download.
4. **Safe Raster → SVG Vector Tracer (`src/core/vectorTrace.ts`)**:
   - Run-length horizontal contour tracer emitting crisp monochrome `<svg><path d="..."/></svg>` capped by `maxGridSize` and `maxSegments`.
   - Previewed in `MediaStudioView` strictly via `<img src="blob:...">` (never `dangerouslySetInnerHTML`).

## Remaining Limitations / Next Stage

- Full PDF/DOCX/XLSX/PPTX schema generators and fashion tech-pack printable PDF bundle exports are scoped to **Stage 3**.
- Native Android APK compilation/signing, external CVE feeds, `.woff2` font licensing, and header-level CSP without `'unsafe-eval'` remain **`UNVERIFIED / NOT_FOUND`**.
