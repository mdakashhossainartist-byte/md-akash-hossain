/**
 * Strict zero-dependency runtime IPC schemas, resource caps, and job state machine.
 * Keeping validation dependency-free minimizes supply-chain attack surface and runs
 * identically in the browser, Web Workers, Capacitor WebView, and Node test runners.
 */

import { StudioError, StudioErrorCode, type SecurityPlane } from './errors';

export const SCHEMA_VERSION = '1.0.0' as const;

export type StudioView = 'studio' | 'media' | 'formats' | 'techpack' | 'security';
export type StudioTheme = 'charcoal' | 'editorial';
export type UnitSystem = 'cm' | 'in';

export type CapabilityStatus = 'editable' | 'preview_only' | 'unsupported' | 'quarantined' | 'planned';

export type JobStatus =
  | 'idle'
  | 'validating'
  | 'queued'
  | 'processing'
  | 'awaiting_approval'
  | 'committed'
  | 'quarantined'
  | 'failed'
  | 'rolled_back';

export const JOB_TRANSITIONS: Readonly<Record<JobStatus, ReadonlyArray<JobStatus>>> = {
  idle: ['validating'],
  validating: ['queued', 'quarantined', 'failed'],
  queued: ['processing', 'awaiting_approval', 'failed', 'rolled_back'],
  processing: ['awaiting_approval', 'committed', 'quarantined', 'failed'],
  awaiting_approval: ['committed', 'rolled_back', 'failed'],
  committed: [],
  quarantined: ['rolled_back'],
  failed: ['rolled_back', 'idle'],
  rolled_back: ['idle'],
};

export function assertValidJobTransition(from: JobStatus, to: JobStatus): void {
  const allowed = JOB_TRANSITIONS[from];
  if (!allowed || !allowed.includes(to)) {
    throw new StudioError(
      StudioErrorCode.STATE_TRANSITION_DENIED,
      `Disallowed job transition from "${from}" to "${to}".`,
      { severity: 'blocked', plane: 'control_plane' }
    );
  }
}

export interface ResourceLimits {
  readonly maxFileBytes: number;
  readonly maxArchiveUncompressedBytes: number;
  readonly maxDecompressionRatio: number;
  readonly maxArchiveEntries: number;
  readonly maxRecursionDepth: number;
  readonly maxImageWidth: number;
  readonly maxImageHeight: number;
  readonly maxImagePixels: number;
  readonly maxWorkerTimeoutMs: number;
  readonly maxMetadataLength: number;
  readonly maxAuditEntries: number;
  readonly maxSnapshots: number;
  readonly maxQuarantineEntries: number;
  readonly maxQuarantineEntryBytes: number;
  readonly maxQuarantineTotalBytes: number;
}

export const DEFAULT_RESOURCE_LIMITS: ResourceLimits = Object.freeze({
  maxFileBytes: 64 * 1024 * 1024, // 64 MiB per upload
  maxArchiveUncompressedBytes: 256 * 1024 * 1024, // 256 MiB ceiling
  maxDecompressionRatio: 100, // Block zip/decompression bombs > 100:1
  maxArchiveEntries: 500,
  maxRecursionDepth: 8,
  maxImageWidth: 16384,
  maxImageHeight: 16384,
  maxImagePixels: 100_000_000, // 100 MP cap
  maxWorkerTimeoutMs: 15_000, // 15s hard abort
  maxMetadataLength: 4096,
  maxAuditEntries: 200,
  maxSnapshots: 8,
  maxQuarantineEntries: 50,
  maxQuarantineEntryBytes: 16 * 1024, // 16 KiB metadata per entry
  maxQuarantineTotalBytes: 512 * 1024, // 512 KiB total metadata budget
});

export interface AssetRecord {
  id: string;
  displayName: string;
  canonicalPath: string;
  detectedMime: string;
  magicSignature: string;
  extension: string;
  byteSize: number;
  sha256: string;
  capability: 'editable' | 'preview_only';
  boundaryNote: string;
  sanitizedMetadata: Record<string, string>;
  injectionFlags: string[];
  ingestedAt: string;
  plane: 'data_plane';
}

export interface QuarantineRecord {
  id: string;
  originalName: string;
  canonicalAttempt: string;
  byteSize: number;
  sha256: string;
  errorCode: StudioErrorCode;
  reason: string;
  rulesTriggered: string[];
  quarantinedAt: string;
  sampleFixture?: boolean;
  plane: 'data_plane';
}

export interface MeasurementRow {
  id: string;
  code: string;
  pointOfMeasure: string;
  toleranceCm: number;
  xs: number;
  s: number;
  m: number;
  l: number;
  xl: number;
}

export interface PocketSpec {
  id: string;
  name: string;
  placement: string;
  widthCm: number;
  heightCm: number;
  construction: string;
}

export interface TechPackDocument {
  id: string;
  styleCode: string;
  title: string;
  season: string;
  status: string;
  primaryFabric: string;
  fabricWeightGsm: number;
  trims: string[];
  colorways: string[];
  constructionNotes: string[];
  measurements: MeasurementRow[];
  pockets: PocketSpec[];
  updatedAt: string;
}

export interface SnapshotMeta {
  id: string;
  label: string;
  createdAt: string;
  sha256: string;
  byteSize: number;
  reason: 'boot' | 'manual' | 'auto_commit' | 'pre_restore';
}

export interface AuditEntry {
  id: string;
  timestamp: string;
  plane: SecurityPlane;
  event: string;
  code: string;
  severity: 'info' | 'warning' | 'blocked' | 'critical';
  summary: string;
}

export interface VaultPayload {
  schemaVersion: typeof SCHEMA_VERSION;
  theme: StudioTheme;
  units: UnitSystem;
  techPack: TechPackDocument;
  assets: AssetRecord[];
  quarantine: QuarantineRecord[];
  auditLog: AuditEntry[];
  savedAt: string;
}

export type IpcAction =
  | 'INTAKE_INSPECT_FILE'
  | 'QUARANTINE_PURGE_ITEM'
  | 'TECHPACK_UPDATE_MEASUREMENT'
  | 'SNAPSHOT_CREATE'
  | 'SNAPSHOT_RESTORE'
  | 'VAULT_EXPORT_BUNDLE'
  | 'VAULT_RESET';

export interface IpcRequestEnvelope {
  schemaVersion: typeof SCHEMA_VERSION;
  requestId: string;
  idempotencyKey: string;
  action: IpcAction;
  origin: 'control_plane';
  issuedAt: string;
  humanApproved: boolean;
  payload: Record<string, unknown>;
}

const VALID_IPC_ACTIONS = new Set<IpcAction>([
  'INTAKE_INSPECT_FILE',
  'QUARANTINE_PURGE_ITEM',
  'TECHPACK_UPDATE_MEASUREMENT',
  'SNAPSHOT_CREATE',
  'SNAPSHOT_RESTORE',
  'VAULT_EXPORT_BUNDLE',
  'VAULT_RESET',
]);

const DESTRUCTIVE_OR_EXPORT_ACTIONS = new Set<IpcAction>([
  'QUARANTINE_PURGE_ITEM',
  'SNAPSHOT_RESTORE',
  'VAULT_EXPORT_BUNDLE',
  'VAULT_RESET',
]);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isSafeKeyId(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_\-:.]{6,96}$/.test(value);
}

function isIsoDate(value: unknown): value is string {
  return typeof value === 'string' && !Number.isNaN(Date.parse(value)) && value.length <= 40;
}

/**
 * Validates every IPC request envelope before it crosses into a worker or vault writer.
 * Rejects unknown keys, prototype pollution keys, mismatched schema versions, and
 * unapproved destructive/export actions.
 */
export function validateIpcRequest(raw: unknown): IpcRequestEnvelope {
  if (!isPlainObject(raw)) {
    throw new StudioError(
      StudioErrorCode.IPC_ENVELOPE_REJECTED,
      'IPC envelope must be a plain JSON object.'
    );
  }

  for (const key of Object.keys(raw)) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
      throw new StudioError(
        StudioErrorCode.IPC_ENVELOPE_REJECTED,
        `Forbidden prototype key "${key}" rejected at IPC boundary.`
      );
    }
  }

  const allowedKeys = new Set([
    'schemaVersion',
    'requestId',
    'idempotencyKey',
    'action',
    'origin',
    'issuedAt',
    'humanApproved',
    'payload',
  ]);
  for (const key of Object.keys(raw)) {
    if (!allowedKeys.has(key)) {
      throw new StudioError(
        StudioErrorCode.IPC_ENVELOPE_REJECTED,
        `Unexpected envelope key "${key}" rejected by strict allowlist.`
      );
    }
  }

  if (raw.schemaVersion !== SCHEMA_VERSION) {
    throw new StudioError(
      StudioErrorCode.IPC_ENVELOPE_REJECTED,
      `Schema version mismatch: expected ${SCHEMA_VERSION}.`
    );
  }
  if (!isSafeKeyId(raw.requestId)) {
    throw new StudioError(StudioErrorCode.IPC_ENVELOPE_REJECTED, 'Invalid requestId format.');
  }
  if (!isSafeKeyId(raw.idempotencyKey)) {
    throw new StudioError(StudioErrorCode.IPC_ENVELOPE_REJECTED, 'Invalid idempotencyKey format.');
  }
  if (typeof raw.action !== 'string' || !VALID_IPC_ACTIONS.has(raw.action as IpcAction)) {
    throw new StudioError(StudioErrorCode.IPC_ENVELOPE_REJECTED, 'Unrecognized IPC action.');
  }
  if (raw.origin !== 'control_plane') {
    throw new StudioError(
      StudioErrorCode.IPC_ENVELOPE_REJECTED,
      'Only control_plane envelopes may invoke studio actions.'
    );
  }
  if (!isIsoDate(raw.issuedAt)) {
    throw new StudioError(StudioErrorCode.IPC_ENVELOPE_REJECTED, 'Invalid ISO timestamp.');
  }
  if (typeof raw.humanApproved !== 'boolean') {
    throw new StudioError(StudioErrorCode.IPC_ENVELOPE_REJECTED, 'humanApproved must be boolean.');
  }
  if (!isPlainObject(raw.payload)) {
    throw new StudioError(StudioErrorCode.IPC_ENVELOPE_REJECTED, 'payload must be a plain object.');
  }

  const action = raw.action as IpcAction;
  if (DESTRUCTIVE_OR_EXPORT_ACTIONS.has(action) && !raw.humanApproved) {
    throw new StudioError(
      StudioErrorCode.APPROVAL_REQUIRED,
      `Action "${action}" requires explicit human-in-the-loop approval.`
    );
  }

  return raw as unknown as IpcRequestEnvelope;
}

export function validateMeasurementValue(value: number, field: string): number {
  if (!Number.isFinite(value) || value < 0 || value > 400) {
    throw new StudioError(
      StudioErrorCode.SCHEMA_INVALID,
      `Measurement "${field}" must be a finite value between 0 and 400 cm.`
    );
  }
  return Math.round(value * 100) / 100;
}

export function validateVaultPayload(raw: unknown): VaultPayload {
  if (!isPlainObject(raw)) {
    throw new StudioError(StudioErrorCode.SCHEMA_INVALID, 'Vault payload is not an object.');
  }
  if (raw.schemaVersion !== SCHEMA_VERSION) {
    throw new StudioError(StudioErrorCode.SCHEMA_INVALID, 'Unsupported vault schema version.');
  }
  if (raw.theme !== 'charcoal' && raw.theme !== 'editorial') {
    throw new StudioError(StudioErrorCode.SCHEMA_INVALID, 'Invalid studio theme value.');
  }
  if (raw.units !== 'cm' && raw.units !== 'in') {
    throw new StudioError(StudioErrorCode.SCHEMA_INVALID, 'Invalid measurement unit system.');
  }
  if (!isPlainObject(raw.techPack) || !Array.isArray(raw.techPack.measurements)) {
    throw new StudioError(StudioErrorCode.SCHEMA_INVALID, 'Tech-pack payload malformed.');
  }
  if (!Array.isArray(raw.assets) || !Array.isArray(raw.quarantine) || !Array.isArray(raw.auditLog)) {
    throw new StudioError(StudioErrorCode.SCHEMA_INVALID, 'Vault collections malformed.');
  }
  return raw as unknown as VaultPayload;
}
