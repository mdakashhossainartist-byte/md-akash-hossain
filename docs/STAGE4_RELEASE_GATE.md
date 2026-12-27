# mad studio — Stage 4 Release Gate & Anti-Agentic-AI Hardening Report

**Date**: 2026-12-27  
**Workspace Mode**: Strictly local-only, zero runtime network egress.  
**Added Dependencies**: `0` (entire Stage 1–4 studio runs on the original `package.json` dependency set).

## 1. Anti-Agentic-AI & Supply-Chain Controls

- **Control-Plane / Data-Plane Isolation**: `validateIpcRequest()` enforces strict schema v1.0.0 allowlists, rejects prototype-pollution keys (`__proto__`, `constructor`, `prototype`), blocks `data_plane` origins from invoking actions, and requires `humanApproved: true` via `ApprovalModal` for destructive, restore, and export actions.
- **Indirect Prompt Injection Defense**: `sanitizeUntrustedText()` neutralizes zero-width/bidi overrides, control characters, `<`/`>` delimiters, instruction overrides, role-hijack strings, exfiltration commands, and tool-call spoofing across EXIF/XMP/SVG/PDF/JSON metadata. All extracted strings render exclusively as inert React text nodes.
- **Zero-Egress Enforcement**: `assertZeroEgress()` denies outbound HTTP/HTTPS/WS/JS/HTML-data URLs; production static headers (`public/_headers`) remove `'unsafe-eval'` and lock `default-src 'self'; script-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none';`.
- **Fail-Closed Media & Archive Limits**: Header-only PNG/JPEG/PSD/AI/ZIP inspection prevents decompression bombs (`>100:1`), zip-slip (`..`), symlinks (`0o120000`), macro-enabled Office (`DOCM`/`XLSM`/`PPTM`/`vbaProject.bin`), executables (`MZ`/`\x7fELF`/Mach-O/`#!`), and oversized pixel allocations (`>16,384 px` / `>100 MP`). Isolated Web Worker enforces hard `worker.terminate()` timeouts.
- **Quarantine Retention**: Raw hostile bytes are never persisted; metadata capped at `50` entries, `16 KiB`/entry, `512 KiB` total (`ERR_QUARANTINE_CAPACITY_EXCEEDED`).
- **Atomic Persistence**: Two-phase WAL + staging + SHA-256 read-back verification + 8-snapshot rolling backup ring + automatic tamper rollback on boot.

## 2. Verification Ledger (`2026-12-27`)

- **Verified locally**:
  - `npx tsx tests/stage1-security.test.ts` (`21/21`)
  - `npx tsx tests/stage2-media.test.ts` (`14/14`)
  - `npx tsx tests/stage3-office.test.ts` (`8/8`)
  - `npx tsx tests/stage4-release.test.ts` (release-gate assertions)
  - `bun audit` (`bun audit v1.4.5`, 258 packages checked — `No vulnerabilities found`)
  - `tsc --noEmit` & `vite build`
  - Static sink/secret/egress grep scan across `src/` & `index.html`
- **Mandatory Re-Audit Trigger**: Any future change to `package.json`, `bun.lock`, Web Worker deps, Capacitor plugins, or Gradle files invalidates this gate and requires re-running `npm run verify`, `bun audit`, `tsc --noEmit`, `npm run build`, and static sink scanning.

## 3. Remaining `UNVERIFIED / NOT_FOUND` Items

- Native Android Gradle/SDK compilation, `aapt dump permissions`, APK Signature Scheme v2/v3 signing, and Android Keystore AES-256-GCM integration (requires external Android SDK workstation per `docs/ANDROID_APK_SPEC.md`).
- External live CVE/NVD/GHSA cross-checks outside the local `bun audit` run.
- Bundled local `.woff2` font binary licenses (offline system fallback stacks active with zero CDN calls).
- Live HTTP response header enforcement in your target static host (verify `public/_headers` is applied by the host so `'unsafe-eval'` is absent in production).
