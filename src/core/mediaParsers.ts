/**
 * Safe zero-dependency binary header parsers for mad studio (Stage 2).
 * Inspects real PNG, JPEG, WebP, PSD (8BPS), AI/PDF, and ZIP headers WITHOUT
 * decompressing untrusted streams or executing proprietary interpreters.
 */

import { StudioErrorCode } from './errors';
import { DEFAULT_RESOURCE_LIMITS, type ResourceLimits } from './schemas';
import { sanitizeUntrustedText, validateArchiveLimits, validateImageDimensions } from './securityGate';

const u16be = (b: Uint8Array, o: number) => ((b[o] << 8) | b[o + 1]) >>> 0;
const u32be = (b: Uint8Array, o: number) =>
  ((b[o] * 0x1000000) + ((b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3])) >>> 0;
const u16le = (b: Uint8Array, o: number) => (b[o] | (b[o + 1] << 8)) >>> 0;
const u32le = (b: Uint8Array, o: number) =>
  ((b[o] | (b[o + 1] << 8) | (b[o + 2] << 16)) + b[o + 3] * 0x1000000) >>> 0;

export interface ParsedImageHeader {
  ok: true;
  format: 'png' | 'jpeg' | 'webp';
  width: number;
  height: number;
  bitDepth?: number;
  colorType?: string;
}

export interface HeaderParseFailure {
  ok: false;
  errorCode: StudioErrorCode;
  reason: string;
}

export function parsePngHeader(
  bytes: Uint8Array,
  limits: ResourceLimits = DEFAULT_RESOURCE_LIMITS
): ParsedImageHeader | HeaderParseFailure {
  if (bytes.length < 24) {
    return { ok: false, errorCode: StudioErrorCode.SCHEMA_INVALID, reason: 'PNG header truncated (< 24 bytes).' };
  }
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  for (let i = 0; i < sig.length; i += 1) {
    if (bytes[i] !== sig[i]) {
      return { ok: false, errorCode: StudioErrorCode.MAGIC_BYTE_MISMATCH, reason: 'Invalid PNG signature.' };
    }
  }
  const chunkType = String.fromCharCode(bytes[12], bytes[13], bytes[14], bytes[15]);
  if (chunkType !== 'IHDR') {
    return { ok: false, errorCode: StudioErrorCode.SCHEMA_INVALID, reason: 'Missing leading IHDR chunk.' };
  }
  const width = u32be(bytes, 16);
  const height = u32be(bytes, 20);
  const bitDepth = bytes[24];
  const colorCode = bytes[25];
  const colorMap: Record<number, string> = {
    0: 'Grayscale',
    2: 'RGB',
    3: 'Indexed',
    4: 'Grayscale+Alpha',
    6: 'RGBA',
  };

  const dim = validateImageDimensions(width, height, limits);
  if (!dim.ok) {
    return {
      ok: false,
      errorCode: dim.errorCode ?? StudioErrorCode.DIMENSIONS_EXCEEDED,
      reason: dim.reason ?? 'PNG dimensions exceed limit.',
    };
  }
  return {
    ok: true,
    format: 'png',
    width,
    height,
    bitDepth,
    colorType: colorMap[colorCode] ?? `Unknown(${colorCode})`,
  };
}

export function parseJpegHeader(
  bytes: Uint8Array,
  limits: ResourceLimits = DEFAULT_RESOURCE_LIMITS
): ParsedImageHeader | HeaderParseFailure {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    return { ok: false, errorCode: StudioErrorCode.MAGIC_BYTE_MISMATCH, reason: 'Invalid JPEG SOI marker.' };
  }
  let offset = 2;
  let guard = 0;
  while (offset + 4 < bytes.length && guard < 256) {
    guard += 1;
    if (bytes[offset] !== 0xff) {
      return { ok: false, errorCode: StudioErrorCode.SCHEMA_INVALID, reason: 'Malformed JPEG segment marker.' };
    }
    const marker = bytes[offset + 1];
    offset += 2;
    if (marker === 0xd9 || marker === 0xda) break; // EOI or SOS
    if (marker >= 0xd0 && marker <= 0xd7) continue; // RST
    if (offset + 2 > bytes.length) break;
    const segLen = u16be(bytes, offset);
    if (segLen < 2 || offset + segLen > bytes.length) {
      return { ok: false, errorCode: StudioErrorCode.SCHEMA_INVALID, reason: 'JPEG segment length out of bounds.' };
    }
    // SOF0 (0xC0) or SOF2 (0xC2)
    if (marker === 0xc0 || marker === 0xc2) {
      if (segLen < 7) {
        return { ok: false, errorCode: StudioErrorCode.SCHEMA_INVALID, reason: 'Truncated JPEG SOF frame.' };
      }
      const bitDepth = bytes[offset + 2];
      const height = u16be(bytes, offset + 3);
      const width = u16be(bytes, offset + 5);
      const dim = validateImageDimensions(width, height, limits);
      if (!dim.ok) {
        return {
          ok: false,
          errorCode: dim.errorCode ?? StudioErrorCode.DIMENSIONS_EXCEEDED,
          reason: dim.reason ?? 'JPEG dimensions exceed cap.',
        };
      }
      return { ok: true, format: 'jpeg', width, height, bitDepth, colorType: 'YCbCr/RGB' };
    }
    offset += segLen;
  }
  return { ok: false, errorCode: StudioErrorCode.SCHEMA_INVALID, reason: 'No valid JPEG SOF0/SOF2 header found.' };
}

export interface PsdHeaderReport {
  ok: true;
  tier: 'preview_only';
  version: 'PSD (v1)' | 'PSB (v2)';
  channels: number;
  width: number;
  height: number;
  bitDepth: number;
  colorMode: string;
  colorModeDataBytes: number;
  imageResourcesBytes: number;
  unsupportedConstructNote: string;
}

const PSD_COLOR_MODES: Readonly<Record<number, string>> = {
  0: 'Bitmap',
  1: 'Grayscale',
  2: 'Indexed',
  3: 'RGB',
  4: 'CMYK',
  7: 'Multichannel',
  8: 'Duotone',
  9: 'Lab',
};

/**
 * Parses Adobe Photoshop 8BPS binary header strictly read-only.
 * Never executes blending math, smart objects, or adjustment layer scripts.
 */
export function parsePsdHeader(
  bytes: Uint8Array,
  limits: ResourceLimits = DEFAULT_RESOURCE_LIMITS
): PsdHeaderReport | HeaderParseFailure {
  if (bytes.length < 26) {
    return { ok: false, errorCode: StudioErrorCode.SCHEMA_INVALID, reason: 'PSD header truncated (< 26 bytes).' };
  }
  const sig = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
  if (sig !== '8BPS') {
    return { ok: false, errorCode: StudioErrorCode.MAGIC_BYTE_MISMATCH, reason: 'Missing 8BPS signature.' };
  }
  const ver = u16be(bytes, 4);
  if (ver !== 1 && ver !== 2) {
    return { ok: false, errorCode: StudioErrorCode.UNSUPPORTED_CONSTRUCT, reason: `Unsupported PSD header version ${ver}.` };
  }
  const channels = u16be(bytes, 12);
  const height = u32be(bytes, 14);
  const width = u32be(bytes, 18);
  const bitDepth = u16be(bytes, 22);
  const modeNum = u16be(bytes, 24);

  if (channels === 0 || channels > 56) {
    return { ok: false, errorCode: StudioErrorCode.SCHEMA_INVALID, reason: `Invalid PSD channel count (${channels}).` };
  }
  const dim = validateImageDimensions(width, height, limits);
  if (!dim.ok) {
    return {
      ok: false,
      errorCode: dim.errorCode ?? StudioErrorCode.DIMENSIONS_EXCEEDED,
      reason: dim.reason ?? 'PSD dimensions exceed safety cap.',
    };
  }

  let colorModeDataBytes = 0;
  let imageResourcesBytes = 0;
  if (bytes.length >= 30) {
    colorModeDataBytes = u32be(bytes, 26);
    const resOffset = 30 + colorModeDataBytes;
    if (resOffset + 4 <= bytes.length) {
      imageResourcesBytes = u32be(bytes, resOffset);
    }
  }

  return {
    ok: true,
    tier: 'preview_only',
    version: ver === 2 ? 'PSB (v2)' : 'PSD (v1)',
    channels,
    width,
    height,
    bitDepth,
    colorMode: PSD_COLOR_MODES[modeNum] ?? `Mode(${modeNum})`,
    colorModeDataBytes,
    imageResourcesBytes,
    unsupportedConstructNote:
      'Layer blend modes, adjustment layers, smart objects, and live text effects are unsupported in browser/WebView runtime; only header metadata and flattened previews are exposed.',
  };
}

export interface AiPdfHeaderReport {
  ok: true;
  tier: 'preview_only';
  pdfVersion: string;
  mediaBox: string | null;
  sanitizedTitle: string | null;
  blockedActiveTokens: string[];
  injectionFlags: string[];
}

const ACTIVE_PDF_TOKENS: ReadonlyArray<{ label: string; regex: RegExp }> = [
  { label: '/JavaScript', regex: /\/JavaScript\b/i },
  { label: '/JS', regex: /\/JS\b/ },
  { label: '/OpenAction', regex: /\/OpenAction\b/i },
  { label: '/Launch', regex: /\/Launch\b/i },
  { label: '/SubmitForm', regex: /\/SubmitForm\b/i },
  { label: '/URI', regex: /\/URI\b/i },
];

export function parseAiPdfHeader(bytes: Uint8Array): AiPdfHeaderReport | HeaderParseFailure {
  if (bytes.length < 8) {
    return { ok: false, errorCode: StudioErrorCode.SCHEMA_INVALID, reason: 'AI/PDF file truncated.' };
  }
  const windowBytes = bytes.subarray(0, Math.min(bytes.length, 65536));
  const text = new TextDecoder('latin1').decode(windowBytes);
  const verMatch = text.match(/^%PDF-(\d+\.\d+)/);
  if (!verMatch) {
    return { ok: false, errorCode: StudioErrorCode.MAGIC_BYTE_MISMATCH, reason: 'Missing %PDF- header.' };
  }

  const blockedActiveTokens: string[] = [];
  for (const { label, regex } of ACTIVE_PDF_TOKENS) {
    if (regex.test(text)) blockedActiveTokens.push(label);
  }

  const boxMatch = text.match(/\/MediaBox\s*\[\s*([\d.\-\s]+)\]/);
  const titleMatch = text.match(/\/Title\s*\(([^)]{0,200})\)/);
  const titleClean = titleMatch ? sanitizeUntrustedText(titleMatch[1], 200) : null;

  return {
    ok: true,
    tier: 'preview_only',
    pdfVersion: verMatch[1],
    mediaBox: boxMatch ? boxMatch[1].trim().replace(/\s+/g, ' ') : null,
    sanitizedTitle: titleClean ? titleClean.clean : null,
    blockedActiveTokens,
    injectionFlags: titleClean ? titleClean.flags : [],
  };
}

export interface ZipEntrySummary {
  name: string;
  compressedBytes: number;
  uncompressedBytes: number;
  isSymlink: boolean;
  isMacroStream: boolean;
}

export interface ZipInspectionReport {
  ok: boolean;
  tier: 'preview_only' | 'quarantined';
  entryCount: number;
  totalCompressedBytes: number;
  totalUncompressedBytes: number;
  ratio: number;
  entries: ZipEntrySummary[];
  errorCode?: StudioErrorCode;
  reason?: string;
}

/**
 * Parses ZIP Central Directory headers safely without decompressing any payload bytes.
 * Detects zip-slip entries, Unix symlink modes (0o120000), decompression bombs (>100:1),
 * and embedded VBA macro streams (vbaProject.bin).
 */
export function inspectZipCentralDirectory(
  bytes: Uint8Array,
  limits: ResourceLimits = DEFAULT_RESOURCE_LIMITS
): ZipInspectionReport {
  const entries: ZipEntrySummary[] = [];
  let totalCompressed = 0;
  let totalUncompressed = 0;
  let hasSymlink = false;
  let hasMacro = false;
  let maxDepth = 0;

  // Find End of Central Directory (PK\x05\x06) scanning from end (bounded 64 KiB)
  const minScan = Math.max(0, bytes.length - 65558);
  let eocdOffset = -1;
  for (let i = bytes.length - 22; i >= minScan; i -= 1) {
    if (bytes[i] === 0x50 && bytes[i + 1] === 0x4b && bytes[i + 2] === 0x05 && bytes[i + 3] === 0x06) {
      eocdOffset = i;
      break;
    }
  }

  if (eocdOffset < 0) {
    // Fall back to bounded Local File Header scan if EOCD truncated/missing
    let offset = 0;
    let guard = 0;
    while (offset + 30 <= bytes.length && guard < limits.maxArchiveEntries + 1) {
      if (bytes[offset] !== 0x50 || bytes[offset + 1] !== 0x4b || bytes[offset + 2] !== 0x03 || bytes[offset + 3] !== 0x04) {
        break;
      }
      guard += 1;
      const comp = u32le(bytes, offset + 18);
      const uncomp = u32le(bytes, offset + 22);
      const nameLen = u16le(bytes, offset + 26);
      const extraLen = u16le(bytes, offset + 28);
      if (offset + 30 + nameLen > bytes.length) break;
      const rawName = new TextDecoder('utf-8', { fatal: false }).decode(
        bytes.subarray(offset + 30, offset + 30 + nameLen)
      );
      const isMacroStream = /vbaproject\.bin$/i.test(rawName);
      if (isMacroStream) hasMacro = true;
      totalCompressed += comp;
      totalUncompressed += uncomp;
      maxDepth = Math.max(maxDepth, rawName.replace(/\\/g, '/').split('/').filter(Boolean).length);
      entries.push({ name: rawName, compressedBytes: comp, uncompressedBytes: uncomp, isSymlink: false, isMacroStream });
      const next = offset + 30 + nameLen + extraLen + comp;
      if (next <= offset || next > bytes.length) break;
      offset = next;
    }
  } else {
    const cdSize = u32le(bytes, eocdOffset + 12);
    const cdOffset = u32le(bytes, eocdOffset + 16);
    if (cdOffset + cdSize <= bytes.length) {
      let ptr = cdOffset;
      const cdEnd = cdOffset + cdSize;
      while (ptr + 46 <= cdEnd && entries.length < limits.maxArchiveEntries + 1) {
        if (bytes[ptr] !== 0x50 || bytes[ptr + 1] !== 0x4b || bytes[ptr + 2] !== 0x01 || bytes[ptr + 3] !== 0x02) {
          break;
        }
        const comp = u32le(bytes, ptr + 20);
        const uncomp = u32le(bytes, ptr + 24);
        const nameLen = u16le(bytes, ptr + 28);
        const extraLen = u16le(bytes, ptr + 30);
        const commentLen = u16le(bytes, ptr + 32);
        const extAttr = u32le(bytes, ptr + 38);
        const unixMode = (extAttr >>> 16) & 0o170000;
        const isSymlink = unixMode === 0o120000;
        if (isSymlink) hasSymlink = true;

        if (ptr + 46 + nameLen > bytes.length) break;
        const rawName = new TextDecoder('utf-8', { fatal: false }).decode(
          bytes.subarray(ptr + 46, ptr + 46 + nameLen)
        );
        const isMacroStream = /vbaproject\.bin$/i.test(rawName);
        if (isMacroStream) hasMacro = true;
        totalCompressed += comp;
        totalUncompressed += uncomp;
        maxDepth = Math.max(maxDepth, rawName.replace(/\\/g, '/').split('/').filter(Boolean).length);
        entries.push({ name: rawName, compressedBytes: comp, uncompressedBytes: uncomp, isSymlink, isMacroStream });
        ptr += 46 + nameLen + extraLen + commentLen;
      }
    }
  }

  if (hasMacro) {
    return {
      ok: false,
      tier: 'quarantined',
      entryCount: entries.length,
      totalCompressedBytes: totalCompressed,
      totalUncompressedBytes: totalUncompressed,
      ratio: Math.round((totalUncompressed / Math.max(1, totalCompressed)) * 100) / 100,
      entries,
      errorCode: StudioErrorCode.MACRO_PAYLOAD_BLOCKED,
      reason: 'Archive contains embedded VBA macro stream (vbaProject.bin).',
    };
  }

  const limitCheck = validateArchiveLimits(
    {
      compressedBytes: Math.max(1, totalCompressed || bytes.byteLength),
      declaredUncompressedBytes: totalUncompressed,
      entryCount: entries.length,
      maxEntryDepth: maxDepth,
      hasSymlinkEntry: hasSymlink,
      entryPaths: entries.map((e) => e.name),
    },
    limits
  );

  if (!limitCheck.ok) {
    return {
      ok: false,
      tier: 'quarantined',
      entryCount: entries.length,
      totalCompressedBytes: totalCompressed,
      totalUncompressedBytes: totalUncompressed,
      ratio: limitCheck.ratio,
      entries,
      errorCode: limitCheck.errorCode,
      reason: limitCheck.reason,
    };
  }

  return {
    ok: true,
    tier: 'preview_only',
    entryCount: entries.length,
    totalCompressedBytes: totalCompressed,
    totalUncompressedBytes: totalUncompressed,
    ratio: limitCheck.ratio,
    entries,
  };
}
