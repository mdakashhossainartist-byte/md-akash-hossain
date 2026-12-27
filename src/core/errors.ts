/**
 * Structured error taxonomy and safe log redaction for mad studio.
 * Fail-closed design: every fault carries an explicit code, plane, and severity.
 */

export enum StudioErrorCode {
  SCHEMA_INVALID = 'ERR_SCHEMA_INVALID',
  IPC_ENVELOPE_REJECTED = 'ERR_IPC_ENVELOPE_REJECTED',
  STATE_TRANSITION_DENIED = 'ERR_STATE_TRANSITION_DENIED',
  PATH_TRAVERSAL_BLOCKED = 'ERR_PATH_TRAVERSAL_BLOCKED',
  PATH_SYMLINK_BLOCKED = 'ERR_PATH_SYMLINK_BLOCKED',
  PATH_RESERVED_NAME = 'ERR_PATH_RESERVED_NAME',
  MAGIC_BYTE_MISMATCH = 'ERR_MAGIC_BYTE_MISMATCH',
  DISGUISED_EXECUTABLE = 'ERR_DISGUISED_EXECUTABLE',
  MACRO_PAYLOAD_BLOCKED = 'ERR_MACRO_PAYLOAD_BLOCKED',
  UNSUPPORTED_FORMAT = 'ERR_UNSUPPORTED_FORMAT',
  UNSUPPORTED_CONSTRUCT = 'ERR_UNSUPPORTED_CONSTRUCT',
  FILE_TOO_LARGE = 'ERR_FILE_TOO_LARGE',
  DECOMPRESSION_BOMB_DETECTED = 'ERR_DECOMPRESSION_BOMB_DETECTED',
  DIMENSIONS_EXCEEDED = 'ERR_DIMENSIONS_EXCEEDED',
  RECURSION_DEPTH_EXCEEDED = 'ERR_RECURSION_DEPTH_EXCEEDED',
  ARCHIVE_ENTRY_LIMIT_EXCEEDED = 'ERR_ARCHIVE_ENTRY_LIMIT_EXCEEDED',
  QUARANTINE_CAPACITY_EXCEEDED = 'ERR_QUARANTINE_CAPACITY_EXCEEDED',
  WORKER_TIMEOUT = 'ERR_WORKER_TIMEOUT',
  PROMPT_INJECTION_FLAGGED = 'ERR_PROMPT_INJECTION_FLAGGED',
  EGRESS_BLOCKED = 'ERR_EGRESS_BLOCKED',
  CHECKSUM_MISMATCH = 'ERR_CHECKSUM_MISMATCH',
  VAULT_CORRUPTED = 'ERR_VAULT_CORRUPTED',
  VAULT_WRITE_FAILED = 'ERR_VAULT_WRITE_FAILED',
  DUPLICATE_IDEMPOTENCY_KEY = 'ERR_DUPLICATE_IDEMPOTENCY_KEY',
  APPROVAL_REQUIRED = 'ERR_APPROVAL_REQUIRED',
  UNKNOWN_FAULT = 'ERR_UNKNOWN_FAULT',
}

export type ErrorSeverity = 'info' | 'warning' | 'blocked' | 'critical';
export type SecurityPlane = 'control_plane' | 'data_plane';

export class StudioError extends Error {
  public readonly code: StudioErrorCode;
  public readonly severity: ErrorSeverity;
  public readonly plane: SecurityPlane;
  public readonly detail: string;
  public readonly timestamp: string;

  constructor(
    code: StudioErrorCode,
    message: string,
    options?: {
      severity?: ErrorSeverity;
      plane?: SecurityPlane;
      detail?: string;
    }
  ) {
    super(redactSensitiveText(message));
    this.name = 'StudioError';
    this.code = code;
    this.severity = options?.severity ?? 'blocked';
    this.plane = options?.plane ?? 'control_plane';
    this.detail = redactSensitiveText(options?.detail ?? '');
    this.timestamp = new Date().toISOString();
  }
}

const SECRET_PATTERNS: ReadonlyArray<{ pattern: RegExp; label: string }> = [
  { pattern: /\bAIza[0-9A-Za-z\-_]{20,}\b/g, label: '[REDACTED_API_KEY]' },
  { pattern: /\bsk-[0-9A-Za-z\-_]{16,}\b/g, label: '[REDACTED_SECRET_KEY]' },
  { pattern: /\bgh[pousr]_[0-9A-Za-z]{20,}\b/g, label: '[REDACTED_TOKEN]' },
  { pattern: /Bearer\s+[0-9A-Za-z\-_.]{12,}/gi, label: 'Bearer [REDACTED]' },
  { pattern: /\beyJ[0-9A-Za-z\-_]{10,}\.[0-9A-Za-z\-_]{10,}\.[0-9A-Za-z\-_]{5,}\b/g, label: '[REDACTED_JWT]' },
  { pattern: /\b(password|passwd|secret|token|api[_-]?key)\s*[:=]\s*["']?[^"'\s,;]{4,}["']?/gi, label: '$1=[REDACTED]' },
  { pattern: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, label: '[REDACTED_EMAIL]' },
];

export function redactSensitiveText(input: string, maxLength = 512): string {
  let clean = String(input ?? '');
  for (const { pattern, label } of SECRET_PATTERNS) {
    clean = clean.replace(pattern, label);
  }
  clean = clean.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
  if (clean.length > maxLength) {
    return `${clean.slice(0, maxLength)}…[truncated]`;
  }
  return clean;
}

export function normalizeUnknownError(err: unknown, fallbackCode = StudioErrorCode.UNKNOWN_FAULT): StudioError {
  if (err instanceof StudioError) {
    return err;
  }
  if (err instanceof Error) {
    return new StudioError(fallbackCode, err.message, {
      severity: 'critical',
      plane: 'control_plane',
      detail: err.name,
    });
  }
  return new StudioError(fallbackCode, String(err ?? 'Unrecognized runtime fault'), {
    severity: 'critical',
    plane: 'control_plane',
  });
}
