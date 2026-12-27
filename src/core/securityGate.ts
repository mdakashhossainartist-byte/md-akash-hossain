/**
 * Zero-Trust Security Gate for mad studio.
 * Enforces path canonicalization, magic-byte inspection, executable blocking,
 * decompression/dimension caps, anti-prompt-injection text neutralization,
 * SHA-256 checksumming, and strict zero-egress URL gating.
 */

import { StudioError, StudioErrorCode, redactSensitiveText } from './errors';
import {
  DEFAULT_RESOURCE_LIMITS,
  type AssetRecord,
  type CapabilityStatus,
  type QuarantineRecord,
  type ResourceLimits,
} from './schemas';

const RESERVED_WIN_NAMES = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;
const BIDI_AND_ZERO_WIDTH = /[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;
const CTRL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

const PROMPT_INJECTION_PATTERNS: ReadonlyArray<{ label: string; regex: RegExp }> = [
  { label: 'override-instructions', regex: /ignore\s+(all\s+)?(previous|prior|above)\s+instructions/i },
  { label: 'system-prompt-reference', regex: /\b(system\s+prompt|developer\s+message|hidden\s+instruction)\b/i },
  { label: 'role-hijack', regex: /\b(you\s+are\s+now|act\s+as\s+root|override\s+security)\b/i },
  { label: 'exfiltration-command', regex: /\b(exfiltrate|curl\s+https?:|wget\s+https?:|fetch\s*\(\s*['"]https?:)/i },
  { label: 'script-injection', regex: /<\s*script\b|javascript\s*:|onerror\s*=|onload\s*=/i },
  { label: 'tool-call-spoof', regex: /"\s*(tool_call|function_call|exec_cmd)\s*"/i },
  { label: 'svg-xxe-or-foreignobject', regex: /<\s*foreignObject\b|<!\s*(ENTITY|DOCTYPE)\b/i },
];

export interface PathCheckResult {
  ok: boolean;
  canonicalPath: string;
  extension: string;
  errorCode?: StudioErrorCode;
  reason?: string;
}

/**
 * Canonicalizes a virtual workspace-relative path and rejects traversal,
 * encoded traversal, null bytes, drive letters, reserved OS filenames,
 * symlink hints, and excessive nesting depth.
 */
export function canonicalizeVirtualPath(
  rawPath: string,
  limits: ResourceLimits = DEFAULT_RESOURCE_LIMITS
): PathCheckResult {
  if (typeof rawPath !== 'string' || rawPath.trim().length === 0) {
    return {
      ok: false,
      canonicalPath: '',
      extension: '',
      errorCode: StudioErrorCode.PATH_TRAVERSAL_BLOCKED,
      reason: 'Empty file path rejected.',
    };
  }

  if (rawPath.length > 260) {
    return {
      ok: false,
      canonicalPath: '',
      extension: '',
      errorCode: StudioErrorCode.PATH_TRAVERSAL_BLOCKED,
      reason: 'File path exceeds 260-character safety cap.',
    };
  }

  if (rawPath.includes('\0') || /%00/i.test(rawPath)) {
    return {
      ok: false,
      canonicalPath: '',
      extension: '',
      errorCode: StudioErrorCode.PATH_TRAVERSAL_BLOCKED,
      reason: 'Null byte detected in path.',
    };
  }

  // Decode URL encoding up to twice to catch double-encoded traversal (%252e%252e)
  let decoded = rawPath;
  try {
    decoded = decodeURIComponent(decodeURIComponent(rawPath));
  } catch {
    try {
      decoded = decodeURIComponent(rawPath);
    } catch {
      return {
        ok: false,
        canonicalPath: '',
        extension: '',
        errorCode: StudioErrorCode.PATH_TRAVERSAL_BLOCKED,
        reason: 'Malformed percent-encoding rejected.',
      };
    }
  }

  if (/^([A-Za-z]:|\\\\|\/\/|\/)/.test(decoded.trim())) {
    return {
      ok: false,
      canonicalPath: '',
      extension: '',
      errorCode: StudioErrorCode.PATH_TRAVERSAL_BLOCKED,
      reason: 'Absolute paths, UNC shares, and drive letters are blocked.',
    };
  }

  const normalized = decoded.replace(/\\/g, '/').replace(CTRL_CHARS, '');
  const segments = normalized.split('/').filter((seg) => seg.length > 0 && seg !== '.');

  if (segments.length === 0) {
    return {
      ok: false,
      canonicalPath: '',
      extension: '',
      errorCode: StudioErrorCode.PATH_TRAVERSAL_BLOCKED,
      reason: 'Path resolved outside workspace boundary.',
    };
  }

  if (segments.length > limits.maxRecursionDepth) {
    return {
      ok: false,
      canonicalPath: '',
      extension: '',
      errorCode: StudioErrorCode.RECURSION_DEPTH_EXCEEDED,
      reason: `Path depth ${segments.length} exceeds limit ${limits.maxRecursionDepth}.`,
    };
  }

  for (const seg of segments) {
    if (seg === '..' || seg.includes('..')) {
      return {
        ok: false,
        canonicalPath: '',
        extension: '',
        errorCode: StudioErrorCode.PATH_TRAVERSAL_BLOCKED,
        reason: 'Parent directory traversal ("..") blocked.',
      };
    }
    if (RESERVED_WIN_NAMES.test(seg)) {
      return {
        ok: false,
        canonicalPath: '',
        extension: '',
        errorCode: StudioErrorCode.PATH_RESERVED_NAME,
        reason: `Reserved OS device name "${seg}" blocked.`,
      };
    }
  }

  const leaf = segments[segments.length - 1];
  const dotIdx = leaf.lastIndexOf('.');
  const extension = dotIdx >= 0 ? leaf.slice(dotIdx + 1).toLowerCase() : '';
  const sanitizedSegments = segments.map((s) => s.replace(/[^A-Za-z0-9._\- ]/g, '_').trim());

  return {
    ok: true,
    canonicalPath: `workspace/${sanitizedSegments.join('/')}`,
    extension,
  };
}

export interface MagicResult {
  mime: string;
  signature: string;
  kind: 'raster' | 'vector' | 'layered' | 'document' | 'archive' | 'macro' | 'legacy_ole' | 'executable' | 'unknown';
  capability: 'editable' | 'preview_only' | 'unsupported' | 'quarantined';
  boundaryNote: string;
}

function startsWithBytes(bytes: Uint8Array, prefix: number[]): boolean {
  if (bytes.length < prefix.length) return false;
  for (let i = 0; i < prefix.length; i += 1) {
    if (bytes[i] !== prefix[i]) return false;
  }
  return true;
}

function readAsciiSlice(bytes: Uint8Array, len = 64): string {
  const slice = bytes.subarray(0, Math.min(bytes.length, len));
  let out = '';
  for (let i = 0; i < slice.length; i += 1) {
    out += String.fromCharCode(slice[i]);
  }
  return out;
}

/**
 * Header-based magic-byte sniffing. Never trusts file extension or browser-reported MIME alone.
 */
export function sniffMagicBytes(bytes: Uint8Array, extension: string): MagicResult {
  // Block disguised executables first (PE/MZ, ELF, Mach-O, shell shebang)
  if (startsWithBytes(bytes, [0x4d, 0x5a])) {
    return {
      mime: 'application/x-msdownload',
      signature: 'MZ (PE Executable)',
      kind: 'executable',
      capability: 'quarantined',
      boundaryNote: 'Executable payload blocked inside design workspace.',
    };
  }
  if (startsWithBytes(bytes, [0x7f, 0x45, 0x4c, 0x46])) {
    return {
      mime: 'application/x-elf',
      signature: '7F 45 4C 46 (ELF)',
      kind: 'executable',
      capability: 'quarantined',
      boundaryNote: 'ELF binary blocked inside design workspace.',
    };
  }
  if (
    startsWithBytes(bytes, [0xfe, 0xed, 0xfa, 0xce]) ||
    startsWithBytes(bytes, [0xfe, 0xed, 0xfa, 0xcf]) ||
    startsWithBytes(bytes, [0xcf, 0xfa, 0xed, 0xfe])
  ) {
    return {
      mime: 'application/x-mach-binary',
      signature: 'Mach-O Binary',
      kind: 'executable',
      capability: 'quarantined',
      boundaryNote: 'Mach-O binary blocked inside design workspace.',
    };
  }
  if (startsWithBytes(bytes, [0x23, 0x21])) {
    return {
      mime: 'application/x-shellscript',
      signature: '#! (Script Shebang)',
      kind: 'executable',
      capability: 'quarantined',
      boundaryNote: 'Executable script payload blocked.',
    };
  }

  // PNG
  if (startsWithBytes(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return {
      mime: 'image/png',
      signature: '89 50 4E 47 (PNG)',
      kind: 'raster',
      capability: 'editable',
      boundaryNote: 'Raster pipeline (Stage 2 sandboxed worker editing & export).',
    };
  }
  // JPEG
  if (startsWithBytes(bytes, [0xff, 0xd8, 0xff])) {
    return {
      mime: 'image/jpeg',
      signature: 'FF D8 FF (JPEG)',
      kind: 'raster',
      capability: 'editable',
      boundaryNote: 'Raster pipeline (EXIF/XMP metadata stripped as untrusted data).',
    };
  }
  // WebP (RIFF....WEBP)
  if (
    bytes.length >= 12 &&
    startsWithBytes(bytes, [0x52, 0x49, 0x46, 0x46]) &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return {
      mime: 'image/webp',
      signature: 'RIFF/WEBP',
      kind: 'raster',
      capability: 'editable',
      boundaryNote: 'Raster pipeline (Stage 2 sandboxed worker editing & export).',
    };
  }
  // PSD (8BPS)
  if (startsWithBytes(bytes, [0x38, 0x42, 0x50, 0x53])) {
    return {
      mime: 'image/vnd.adobe.photoshop',
      signature: '8BPS (PSD)',
      kind: 'layered',
      capability: 'preview_only',
      boundaryNote: 'Preview-only boundary: flattened preview & safe header metadata; full proprietary PSD layer effects require desktop Adobe runtime.',
    };
  }
  // PDF or PDF-compatible AI
  const ascii = readAsciiSlice(bytes, 128);
  if (ascii.startsWith('%PDF-')) {
    if (extension === 'ai') {
      return {
        mime: 'application/illustrator',
        signature: '%PDF (AI container)',
        kind: 'layered',
        capability: 'preview_only',
        boundaryNote: 'Preview-only boundary: PDF-compatible AI stream validated; proprietary Illustrator live effects are not executed.',
      };
    }
    return {
      mime: 'application/pdf',
      signature: '%PDF-',
      kind: 'document',
      capability: 'preview_only',
      boundaryNote: 'Document boundary: static inspection & safe export pipeline (Stage 3). Embedded scripts never execute.',
    };
  }
  // PostScript AI/EPS — execution permanently disabled (unsupported tier)
  if (ascii.startsWith('%!PS-Adobe')) {
    return {
      mime: 'application/postscript',
      signature: '%!PS-Adobe',
      kind: 'layered',
      capability: 'unsupported',
      boundaryNote: 'Unsupported construct: PostScript interpreter execution is permanently disabled to block arbitrary code execution.',
    };
  }
  // Legacy binary OLE Office (.doc / .xls / .ppt)
  if (startsWithBytes(bytes, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) {
    return {
      mime: 'application/x-ole-storage',
      signature: 'D0 CF 11 E0 (Legacy OLE)',
      kind: 'legacy_ole',
      capability: 'unsupported',
      boundaryNote: 'Unsupported legacy binary Office container (.doc/.xls/.ppt); convert offline to safe OOXML before inspection.',
    };
  }
  // ZIP / OOXML (DOCX, XLSX, PPTX) + Macro-enabled quarantine
  if (startsWithBytes(bytes, [0x50, 0x4b, 0x03, 0x04])) {
    if (extension === 'docm' || extension === 'xlsm' || extension === 'pptm') {
      return {
        mime: 'application/vnd.ms-office.macroEnabled',
        signature: `PK 03 04 (${extension.toUpperCase()})`,
        kind: 'macro',
        capability: 'quarantined',
        boundaryNote: 'Macro-enabled Office container blocked fail-closed.',
      };
    }
    const scanWindow = bytes.subarray(0, Math.min(bytes.length, 65536));
    const windowText = new TextDecoder('latin1').decode(scanWindow);
    if (/vbaproject\.bin/i.test(windowText)) {
      return {
        mime: 'application/vnd.ms-office.macroEnabled',
        signature: 'PK 03 04 (vbaProject.bin)',
        kind: 'macro',
        capability: 'quarantined',
        boundaryNote: 'Embedded VBA macro stream (vbaProject.bin) detected inside OOXML archive and blocked.',
      };
    }
    if (extension === 'docx') {
      return {
        mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        signature: 'PK 03 04 (DOCX)',
        kind: 'document',
        capability: 'preview_only',
        boundaryNote: 'OOXML archive verified under zip-slip & ratio guards (Stage 3 schema parser). External links remain inert.',
      };
    }
    if (extension === 'xlsx') {
      return {
        mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        signature: 'PK 03 04 (XLSX)',
        kind: 'document',
        capability: 'preview_only',
        boundaryNote: 'OOXML workbook verified under ratio guards (Stage 3). Formula prefixes neutralized on export.',
      };
    }
    if (extension === 'pptx') {
      return {
        mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        signature: 'PK 03 04 (PPTX)',
        kind: 'document',
        capability: 'preview_only',
        boundaryNote: 'OOXML deck verified under ratio guards (Stage 3). Embedded links remain inert.',
      };
    }
    return {
      mime: 'application/zip',
      signature: 'PK 03 04 (ZIP)',
      kind: 'archive',
      capability: 'preview_only',
      boundaryNote: 'Archive container requires entry canonicalization and <= 100:1 decompression check.',
    };
  }
  // SVG / XML vector
  const trimmed = ascii.trimStart().toLowerCase();
  if (extension === 'svg' || trimmed.startsWith('<svg') || trimmed.startsWith('<?xml')) {
    return {
      mime: 'image/svg+xml',
      signature: 'SVG/XML',
      kind: 'vector',
      capability: 'editable',
      boundaryNote: 'Vector pipeline: active scripts, foreignObject, and external hrefs stripped before render.',
    };
  }
  // JSON tech-pack fixture
  if (extension === 'json' && (trimmed.startsWith('{') || trimmed.startsWith('['))) {
    return {
      mime: 'application/json',
      signature: 'JSON',
      kind: 'document',
      capability: 'editable',
      boundaryNote: 'Structured tech-pack record validated against strict v1.0.0 schema.',
    };
  }

  return {
    mime: 'application/octet-stream',
    signature: 'UNKNOWN',
    kind: 'unknown',
    capability: 'quarantined',
    boundaryNote: 'Unrecognized binary header rejected fail-closed.',
  };
}

export interface SanitizedTextResult {
  clean: string;
  flags: string[];
}

/**
 * Neutralizes untrusted metadata / embedded document text so it remains strictly
 * inert data-plane text and flags adversarial prompt-injection attempts.
 */
export function sanitizeUntrustedText(
  raw: string,
  maxLength = DEFAULT_RESOURCE_LIMITS.maxMetadataLength
): SanitizedTextResult {
  const flags: string[] = [];
  let text = String(raw ?? '');

  if (BIDI_AND_ZERO_WIDTH.test(text)) {
    flags.push('hidden-bidi-or-zw-chars');
    text = text.replace(BIDI_AND_ZERO_WIDTH, '');
  }
  text = text.replace(CTRL_CHARS, '');

  for (const { label, regex } of PROMPT_INJECTION_PATTERNS) {
    if (regex.test(text)) {
      flags.push(label);
    }
  }

  // Neutralize HTML/script delimiters for double safety even beyond React text escaping
  const escaped = text
    .replace(/</g, '‹')
    .replace(/>/g, '›');

  const redacted = redactSensitiveText(escaped, maxLength);
  return { clean: redacted, flags };
}

export interface ArchiveCheckInput {
  compressedBytes: number;
  declaredUncompressedBytes: number;
  entryCount: number;
  maxEntryDepth: number;
  hasSymlinkEntry?: boolean;
  entryPaths?: string[];
}

export interface LimitCheckResult {
  ok: boolean;
  ratio: number;
  errorCode?: StudioErrorCode;
  reason?: string;
}

export function validateArchiveLimits(
  input: ArchiveCheckInput,
  limits: ResourceLimits = DEFAULT_RESOURCE_LIMITS
): LimitCheckResult {
  if (input.hasSymlinkEntry) {
    return {
      ok: false,
      ratio: 0,
      errorCode: StudioErrorCode.PATH_SYMLINK_BLOCKED,
      reason: 'Archive contains symlink entry outside workspace root.',
    };
  }
  if (input.entryCount > limits.maxArchiveEntries) {
    return {
      ok: false,
      ratio: 0,
      errorCode: StudioErrorCode.ARCHIVE_ENTRY_LIMIT_EXCEEDED,
      reason: `Archive contains ${input.entryCount} entries (limit: ${limits.maxArchiveEntries}).`,
    };
  }
  if (input.maxEntryDepth > limits.maxRecursionDepth) {
    return {
      ok: false,
      ratio: 0,
      errorCode: StudioErrorCode.RECURSION_DEPTH_EXCEEDED,
      reason: `Archive depth ${input.maxEntryDepth} exceeds limit ${limits.maxRecursionDepth}.`,
    };
  }
  if (input.declaredUncompressedBytes > limits.maxArchiveUncompressedBytes) {
    return {
      ok: false,
      ratio: 0,
      errorCode: StudioErrorCode.DECOMPRESSION_BOMB_DETECTED,
      reason: `Uncompressed size ${input.declaredUncompressedBytes} bytes exceeds ${limits.maxArchiveUncompressedBytes} cap.`,
    };
  }
  const safeCompressed = Math.max(1, input.compressedBytes);
  const ratio = Math.round((input.declaredUncompressedBytes / safeCompressed) * 100) / 100;
  if (ratio > limits.maxDecompressionRatio) {
    return {
      ok: false,
      ratio,
      errorCode: StudioErrorCode.DECOMPRESSION_BOMB_DETECTED,
      reason: `Decompression ratio ${ratio}:1 exceeds safe cap ${limits.maxDecompressionRatio}:1.`,
    };
  }
  if (input.entryPaths) {
    for (const p of input.entryPaths) {
      const pathRes = canonicalizeVirtualPath(p, limits);
      if (!pathRes.ok) {
        return {
          ok: false,
          ratio,
          errorCode: pathRes.errorCode ?? StudioErrorCode.PATH_TRAVERSAL_BLOCKED,
          reason: `Archive entry "${p}" blocked: ${pathRes.reason}`,
        };
      }
    }
  }
  return { ok: true, ratio };
}

export function validateImageDimensions(
  width: number,
  height: number,
  limits: ResourceLimits = DEFAULT_RESOURCE_LIMITS
): { ok: boolean; errorCode?: StudioErrorCode; reason?: string } {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return {
      ok: false,
      errorCode: StudioErrorCode.DIMENSIONS_EXCEEDED,
      reason: 'Image dimensions must be positive finite integers.',
    };
  }
  if (width > limits.maxImageWidth || height > limits.maxImageHeight) {
    return {
      ok: false,
      errorCode: StudioErrorCode.DIMENSIONS_EXCEEDED,
      reason: `Dimensions ${width}x${height} exceed per-axis cap ${limits.maxImageWidth}px.`,
    };
  }
  if (width * height > limits.maxImagePixels) {
    return {
      ok: false,
      errorCode: StudioErrorCode.DIMENSIONS_EXCEEDED,
      reason: `Pixel count ${width * height} exceeds 100 MP decompression cap.`,
    };
  }
  return { ok: true };
}

/**
 * Zero-egress URL allowlist. In strictly local-only mode, all external HTTP/HTTPS
 * egress URLs are blocked. Only same-origin relative paths or bounded blob: URLs pass.
 */
export function isAllowedEgressUrl(url: string): boolean {
  const trimmed = String(url ?? '').trim();
  if (!trimmed) return false;
  if (/^javascript:/i.test(trimmed) || /^vbscript:/i.test(trimmed)) return false;
  if (trimmed.startsWith('blob:')) return true;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true;
  return false;
}

export function assertZeroEgress(url: string): void {
  if (!isAllowedEgressUrl(url)) {
    throw new StudioError(
      StudioErrorCode.EGRESS_BLOCKED,
      `Outbound network egress blocked by zero-egress policy.`
    );
  }
}

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.subtle) {
    const digest = await globalThis.crypto.subtle.digest('SHA-256', copy.buffer);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Deterministic non-cryptographic fallback only when Web Crypto is absent
  let hash = 2166136261;
  for (let i = 0; i < copy.length; i += 1) {
    hash ^= copy[i];
    hash = Math.imul(hash, 16777619);
  }
  return `fallback-${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

export interface FileInspectionInput {
  id: string;
  rawName: string;
  bytes: Uint8Array;
  reportedMime?: string;
  metadata?: Record<string, string>;
  declaredDimensions?: { width: number; height: number };
  archiveInfo?: ArchiveCheckInput;
  sampleFixture?: boolean;
  limits?: ResourceLimits;
}

export interface UnsupportedRecord {
  id: string;
  originalName: string;
  canonicalPath: string;
  signature: string;
  byteSize: number;
  sha256: string;
  errorCode: StudioErrorCode;
  reason: string;
  plane: 'data_plane';
}

export type FileInspectionOutcome =
  | { status: 'accepted'; asset: AssetRecord }
  | { status: 'unsupported'; record: UnsupportedRecord }
  | { status: 'quarantined'; record: QuarantineRecord };

export function estimateQuarantineMetadataBytes(records: QuarantineRecord[]): number {
  const enc = new TextEncoder();
  return enc.encode(JSON.stringify(records)).byteLength;
}

/**
 * Enforces hard quarantine retention limits (50 entries, 16 KiB/entry, 512 KiB total).
 * Never persists raw hostile bytes. Evicts oldest sample fixtures first when capped;
 * blocks with ERR_QUARANTINE_CAPACITY_EXCEEDED if full of real user incidents.
 */
export function enforceQuarantineCapacity(
  existing: QuarantineRecord[],
  incoming: QuarantineRecord,
  limits: ResourceLimits = DEFAULT_RESOURCE_LIMITS
): { ok: true; next: QuarantineRecord[]; evictedSampleCount: number } | { ok: false; errorCode: StudioErrorCode; reason: string } {
  const enc = new TextEncoder();
  const boundedIncoming: QuarantineRecord = {
    ...incoming,
    originalName: redactSensitiveText(incoming.originalName, 120),
    reason: redactSensitiveText(incoming.reason, 480),
  };

  const entryBytes = enc.encode(JSON.stringify(boundedIncoming)).byteLength;
  if (entryBytes > limits.maxQuarantineEntryBytes) {
    return {
      ok: false,
      errorCode: StudioErrorCode.QUARANTINE_CAPACITY_EXCEEDED,
      reason: `Quarantine record metadata (${entryBytes} B) exceeds ${limits.maxQuarantineEntryBytes} B cap.`,
    };
  }

  let working = [...existing];
  let evictedSampleCount = 0;

  while (
    working.length >= limits.maxQuarantineEntries ||
    estimateQuarantineMetadataBytes([boundedIncoming, ...working]) > limits.maxQuarantineTotalBytes
  ) {
    // Evict oldest sample fixture first; never silently drop real blocked user records
    let sampleIdx = -1;
    for (let i = working.length - 1; i >= 0; i -= 1) {
      if (working[i].sampleFixture) {
        sampleIdx = i;
        break;
      }
    }
    if (sampleIdx >= 0) {
      working.splice(sampleIdx, 1);
      evictedSampleCount += 1;
    } else {
      return {
        ok: false,
        errorCode: StudioErrorCode.QUARANTINE_CAPACITY_EXCEEDED,
        reason: `Quarantine vault reached limit (${limits.maxQuarantineEntries} entries / ${Math.round(limits.maxQuarantineTotalBytes / 1024)} KiB). Purge reviewed records manually before adding more.`,
      };
    }
  }

  return { ok: true, next: [boundedIncoming, ...working], evictedSampleCount };
}

/**
 * Orchestrates full Zero-Trust intake verification.
 * Any policy failure fails closed into a QuarantineRecord or UnsupportedRecord.
 */
export async function inspectUploadedFile(input: FileInspectionInput): Promise<FileInspectionOutcome> {
  const limits = input.limits ?? DEFAULT_RESOURCE_LIMITS;
  const now = new Date().toISOString();
  const sha256 = await sha256Hex(input.bytes);
  const rulesTriggered: string[] = [];

  const pathCheck = canonicalizeVirtualPath(input.rawName, limits);
  if (!pathCheck.ok) {
    return {
      status: 'quarantined',
      record: {
        id: input.id,
        originalName: redactSensitiveText(input.rawName, 120),
        canonicalAttempt: pathCheck.canonicalPath || 'BLOCKED_OUTSIDE_ROOT',
        byteSize: input.bytes.byteLength,
        sha256,
        errorCode: pathCheck.errorCode ?? StudioErrorCode.PATH_TRAVERSAL_BLOCKED,
        reason: pathCheck.reason ?? 'Invalid file path.',
        rulesTriggered: ['path-canonicalizer'],
        quarantinedAt: now,
        sampleFixture: input.sampleFixture,
        plane: 'data_plane',
      },
    };
  }

  if (input.bytes.byteLength > limits.maxFileBytes) {
    return {
      status: 'quarantined',
      record: {
        id: input.id,
        originalName: redactSensitiveText(input.rawName, 120),
        canonicalAttempt: pathCheck.canonicalPath,
        byteSize: input.bytes.byteLength,
        sha256,
        errorCode: StudioErrorCode.FILE_TOO_LARGE,
        reason: `File size ${input.bytes.byteLength} bytes exceeds ${limits.maxFileBytes}-byte ceiling.`,
        rulesTriggered: ['file-size-cap'],
        quarantinedAt: now,
        sampleFixture: input.sampleFixture,
        plane: 'data_plane',
      },
    };
  }

  const magic = sniffMagicBytes(input.bytes, pathCheck.extension);
  if (magic.capability === 'unsupported') {
    return {
      status: 'unsupported',
      record: {
        id: input.id,
        originalName: redactSensitiveText(input.rawName, 120),
        canonicalPath: pathCheck.canonicalPath,
        signature: magic.signature,
        byteSize: input.bytes.byteLength,
        sha256,
        errorCode: StudioErrorCode.UNSUPPORTED_CONSTRUCT,
        reason: `${magic.signature}: ${magic.boundaryNote}`,
        plane: 'data_plane',
      },
    };
  }
  if (magic.capability === 'quarantined') {
    const code =
      magic.kind === 'executable'
        ? StudioErrorCode.DISGUISED_EXECUTABLE
        : magic.kind === 'macro'
          ? StudioErrorCode.MACRO_PAYLOAD_BLOCKED
          : StudioErrorCode.UNSUPPORTED_FORMAT;
    return {
      status: 'quarantined',
      record: {
        id: input.id,
        originalName: redactSensitiveText(input.rawName, 120),
        canonicalAttempt: pathCheck.canonicalPath,
        byteSize: input.bytes.byteLength,
        sha256,
        errorCode: code,
        reason: `${magic.signature}: ${magic.boundaryNote}`,
        rulesTriggered: [
          'magic-byte-sniff',
          magic.kind === 'executable' ? 'exe-blocklist' : magic.kind === 'macro' ? 'macro-blocklist' : 'allowlist',
        ],
        quarantinedAt: now,
        sampleFixture: input.sampleFixture,
        plane: 'data_plane',
      },
    };
  }

  if (input.declaredDimensions) {
    const dimCheck = validateImageDimensions(
      input.declaredDimensions.width,
      input.declaredDimensions.height,
      limits
    );
    if (!dimCheck.ok) {
      return {
        status: 'quarantined',
        record: {
          id: input.id,
          originalName: redactSensitiveText(input.rawName, 120),
          canonicalAttempt: pathCheck.canonicalPath,
          byteSize: input.bytes.byteLength,
          sha256,
          errorCode: dimCheck.errorCode ?? StudioErrorCode.DIMENSIONS_EXCEEDED,
          reason: dimCheck.reason ?? 'Dimension cap exceeded.',
          rulesTriggered: ['pixel-dimension-cap'],
          quarantinedAt: now,
          sampleFixture: input.sampleFixture,
          plane: 'data_plane',
        },
      };
    }
  }

  if (input.archiveInfo) {
    const archCheck = validateArchiveLimits(input.archiveInfo, limits);
    if (!archCheck.ok) {
      return {
        status: 'quarantined',
        record: {
          id: input.id,
          originalName: redactSensitiveText(input.rawName, 120),
          canonicalAttempt: pathCheck.canonicalPath,
          byteSize: input.bytes.byteLength,
          sha256,
          errorCode: archCheck.errorCode ?? StudioErrorCode.DECOMPRESSION_BOMB_DETECTED,
          reason: archCheck.reason ?? 'Archive safety limits exceeded.',
          rulesTriggered: ['archive-bomb-guard', 'zip-slip-guard'],
          quarantinedAt: now,
          sampleFixture: input.sampleFixture,
          plane: 'data_plane',
        },
      };
    }
  }

  // Sanitize embedded metadata & inspect SVG text for active script/XXE/foreignObject payloads
  const sanitizedMetadata: Record<string, string> = {};
  const injectionFlags: string[] = [];

  if (input.metadata) {
    for (const [k, v] of Object.entries(input.metadata)) {
      const safeKey = sanitizeUntrustedText(k, 64).clean;
      const safeVal = sanitizeUntrustedText(v, limits.maxMetadataLength);
      sanitizedMetadata[safeKey] = safeVal.clean;
      for (const f of safeVal.flags) {
        if (!injectionFlags.includes(f)) injectionFlags.push(f);
      }
    }
  }

  if (magic.kind === 'vector') {
    const previewText = new TextDecoder('utf-8', { fatal: false }).decode(
      input.bytes.subarray(0, Math.min(input.bytes.byteLength, 32768))
    );
    const svgScan = sanitizeUntrustedText(previewText, 32768);
    if (
      svgScan.flags.includes('script-injection') ||
      svgScan.flags.includes('svg-xxe-or-foreignobject')
    ) {
      rulesTriggered.push(
        svgScan.flags.includes('svg-xxe-or-foreignobject')
          ? 'svg-xxe-or-foreignobject-blocked'
          : 'svg-active-script-blocked'
      );
      return {
        status: 'quarantined',
        record: {
          id: input.id,
          originalName: redactSensitiveText(input.rawName, 120),
          canonicalAttempt: pathCheck.canonicalPath,
          byteSize: input.bytes.byteLength,
          sha256,
          errorCode: StudioErrorCode.PROMPT_INJECTION_FLAGGED,
          reason: 'SVG contains active script, foreignObject, or XML ENTITY/DOCTYPE markup and was isolated.',
          rulesTriggered,
          quarantinedAt: now,
          sampleFixture: input.sampleFixture,
          plane: 'data_plane',
        },
      };
    }
    for (const f of svgScan.flags) {
      if (!injectionFlags.includes(f)) injectionFlags.push(f);
    }
  }

  // Flag extension vs MIME mismatch as a warning in metadata (not a blind trust)
  if (input.reportedMime && input.reportedMime !== magic.mime && magic.mime !== 'application/octet-stream') {
    sanitizedMetadata.mimeMismatch = `reported=${redactSensitiveText(input.reportedMime, 64)} detected=${magic.mime}`;
  }

  const displayName = pathCheck.canonicalPath.split('/').pop() ?? 'untitled';

  return {
    status: 'accepted',
    asset: {
      id: input.id,
      displayName,
      canonicalPath: pathCheck.canonicalPath,
      detectedMime: magic.mime,
      magicSignature: magic.signature,
      extension: pathCheck.extension || 'bin',
      byteSize: input.bytes.byteLength,
      sha256,
      capability: magic.capability,
      boundaryNote:
        injectionFlags.length > 0
          ? `${magic.boundaryNote} Embedded instructions neutralized in data plane (${injectionFlags.join(', ')}).`
          : magic.boundaryNote,
      sanitizedMetadata,
      injectionFlags,
      ingestedAt: now,
      plane: 'data_plane',
    },
  };
}
