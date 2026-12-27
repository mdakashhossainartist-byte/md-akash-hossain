# mad studio — Stage 1 Architecture & Zero-Trust Threat Model (Revised)

**Stage**: 1 of 4 (Aligned with Security Audit Revision)  
**Date**: 2026-12-27  
**Runtime Egress Posture**: Strictly `0` outbound network calls by default.

## 1. Runtime Egress vs. External Toolchain Boundary

- **Runtime Web Studio & APK WebView**: Zero cloud sync, zero telemetry, zero remote fonts/images/APIs, zero ambient LAN/mDNS/mTLS listeners. Production CSP target: `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self';`. *(Dev preview permits Vite inline/eval script injection; production HTTP headers must remove `'unsafe-eval'`.)*
- **Build & Signing Toolchain**: Android SDK/Gradle/JDK/APK v2/v3 signing run strictly outside this offline web container. Companion handoff defaults to **local-only / USB / manual Storage Access Framework transfer**.

## 2. Four-Tier Format Honesty

- `editable`: PNG/JPEG/WebP, static sanitized SVG, schema-validated JSON (`v1.0.0`).
- `preview_only`: Adobe PSD (`8BPS`, flattened preview/metadata only), PDF-compatible AI, static PDF, OOXML (`DOCX`/`XLSX`/`PPTX` with inert external links and formula neutralization).
- `unsupported` (`ERR_UNSUPPORTED_CONSTRUCT`): PostScript (`%!PS-Adobe`), legacy binary OLE Office (`D0 CF 11 E0`), encrypted/DRM files, and proprietary multi-layer Adobe live effects.
- `quarantined`: Disguised executables (`MZ`, `\x7fELF`, Mach-O, `#!`), macro-enabled Office (`DOCM`/`XLSM`/`PPTM` and `vbaProject.bin` → `ERR_MACRO_PAYLOAD_BLOCKED`), scripted/XXE/foreignObject SVGs, Zip-Slip/symlink archives, decompression bombs, and unrecognized headers.

## 3. Quarantine Retention & Inert Data-Plane Rules

- **Raw hostile bytes are never persisted.** Only redacted metadata and SHA-256 digest are stored.
- **Hard caps**: `50` entries, `16 KiB` metadata/entry, `512 KiB` total budget (`enforceQuarantineCapacity`). Sample fixtures evict FIFO; real blocked records return `ERR_QUARANTINE_CAPACITY_EXCEEDED` and require explicit operator confirmation (`humanApproved: true`) to purge.
- **Inert text rendering**: Extracted EXIF/XMP/SVG/document text runs through `sanitizeUntrustedText()` and renders exclusively as React text nodes.

## 4. Verification Ledger & Mandatory Re-Audit Gate

- Any change to `package.json`, `bun.lock`, worker dependencies, Capacitor plugins, or Gradle files requires re-running: (1) `bun audit`, (2) `npx tsx tests/stage1-security.test.ts`, (3) `tsc --noEmit`, (4) `npm run build`, and (5) static sink/secret/egress scan.
- **`UNVERIFIED / NOT_FOUND`**: Native Android Gradle/SDK compilation, APK v2/v3 signing, Keystore AES-256-GCM wrapping, live external CVE/NVD/GHSA cross-checks, bundled `.woff2` font binary licenses, and production HTTP header CSP without `'unsafe-eval'`.
