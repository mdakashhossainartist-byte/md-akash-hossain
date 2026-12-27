/**
 * Atomic Local Persistence Engine (Write-Ahead / Temp-Then-Swap + SHA-256).
 * Survives interrupted writes, JSON tampering, and schema drift by rolling back
 * to the most recent verified snapshot on boot.
 */

import { StudioError, StudioErrorCode } from './errors';
import {
  DEFAULT_RESOURCE_LIMITS,
  validateVaultPayload,
  type SnapshotMeta,
  type VaultPayload,
} from './schemas';
import { sha256Hex } from './securityGate';

export interface StorageAdapter {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export class MemoryStorageAdapter implements StorageAdapter {
  private readonly store = new Map<string, string>();
  getItem(key: string): string | null {
    return this.store.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.store.set(key, value);
  }
  removeItem(key: string): void {
    this.store.delete(key);
  }
}

export function createBrowserStorageAdapter(): StorageAdapter {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const probe = '__mad_studio_probe__';
      window.localStorage.setItem(probe, '1');
      window.localStorage.removeItem(probe);
      return window.localStorage;
    }
  } catch {
    // Private browsing or quota lock — fall back cleanly to in-memory storage
  }
  return new MemoryStorageAdapter();
}

interface EnvelopeRecord {
  sha256: string;
  serialized: string;
  committedAt: string;
}

interface SnapshotRecord {
  meta: SnapshotMeta;
  serialized: string;
}

const KEY_ACTIVE = 'mad_studio_vault_v1:active';
const KEY_STAGING = 'mad_studio_vault_v1:staging';
const KEY_WAL = 'mad_studio_vault_v1:wal';
const KEY_SNAPSHOTS = 'mad_studio_vault_v1:snapshots';

const encoder = new TextEncoder();

export interface RecoveryReport {
  payload: VaultPayload;
  recoveredFromSnapshot: boolean;
  recoveryReason?: string;
  activeSha256: string;
}

export class AtomicLocalVault {
  private readonly adapter: StorageAdapter;
  private readonly maxSnapshots: number;

  constructor(
    adapter: StorageAdapter = createBrowserStorageAdapter(),
    maxSnapshots = DEFAULT_RESOURCE_LIMITS.maxSnapshots
  ) {
    this.adapter = adapter;
    this.maxSnapshots = maxSnapshots;
  }

  private async verifyEnvelope(raw: string | null): Promise<{ payload: VaultPayload; sha256: string } | null> {
    if (!raw) return null;
    try {
      const env = JSON.parse(raw) as Partial<EnvelopeRecord>;
      if (typeof env.serialized !== 'string' || typeof env.sha256 !== 'string') {
        return null;
      }
      const computed = await sha256Hex(encoder.encode(env.serialized));
      if (computed !== env.sha256) {
        return null;
      }
      const parsed = JSON.parse(env.serialized) as unknown;
      return { payload: validateVaultPayload(parsed), sha256: computed };
    } catch {
      return null;
    }
  }

  private readSnapshotRecords(): SnapshotRecord[] {
    const raw = this.adapter.getItem(KEY_SNAPSHOTS);
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as SnapshotRecord[]) : [];
    } catch {
      return [];
    }
  }

  public listSnapshots(): SnapshotMeta[] {
    return this.readSnapshotRecords().map((r) => r.meta);
  }

  /**
   * Boots the vault with automatic WAL cleanup, checksum verification,
   * and rollback to the latest verified snapshot if active storage is corrupted.
   */
  public async recoverOnBoot(seedFactory: () => VaultPayload): Promise<RecoveryReport> {
    const walPending = this.adapter.getItem(KEY_WAL);
    const activeVerified = await this.verifyEnvelope(this.adapter.getItem(KEY_ACTIVE));

    if (activeVerified) {
      if (walPending) {
        this.adapter.removeItem(KEY_STAGING);
        this.adapter.removeItem(KEY_WAL);
      }
      return {
        payload: activeVerified.payload,
        recoveredFromSnapshot: false,
        recoveryReason: walPending ? 'Cleared incomplete write-ahead intent; active slot verified.' : undefined,
        activeSha256: activeVerified.sha256,
      };
    }

    // Active missing or checksum mismatch — attempt snapshot rollback
    const snapshots = this.readSnapshotRecords();
    for (let i = 0; i < snapshots.length; i += 1) {
      const snap = snapshots[i];
      try {
        const computed = await sha256Hex(encoder.encode(snap.serialized));
        if (computed === snap.meta.sha256) {
          const payload = validateVaultPayload(JSON.parse(snap.serialized));
          await this.commitAtomic(payload);
          this.adapter.removeItem(KEY_STAGING);
          this.adapter.removeItem(KEY_WAL);
          return {
            payload,
            recoveredFromSnapshot: true,
            recoveryReason: `Active vault failed checksum; automatically rolled back to snapshot "${snap.meta.label}".`,
            activeSha256: computed,
          };
        }
      } catch {
        // Continue trying older snapshots
      }
    }

    // No valid active slot or snapshot — initialize cleanly from seed & capture boot snapshot
    const seeded = seedFactory();
    const sha256 = await this.commitAtomic(seeded);
    await this.createSnapshot(seeded, 'Initial verified baseline', 'boot');
    return {
      payload: seeded,
      recoveredFromSnapshot: false,
      activeSha256: sha256,
    };
  }

  /**
   * Two-phase write-ahead temp-then-swap commit with read-back checksum verification.
   */
  public async commitAtomic(payload: VaultPayload): Promise<string> {
    const validated = validateVaultPayload(payload);
    const serialized = JSON.stringify(validated);
    const sha256 = await sha256Hex(encoder.encode(serialized));
    const envelope: EnvelopeRecord = {
      sha256,
      serialized,
      committedAt: new Date().toISOString(),
    };
    const encodedEnvelope = JSON.stringify(envelope);

    try {
      // Phase 1: Write-ahead intent + staging slot
      this.adapter.setItem(KEY_WAL, JSON.stringify({ sha256, startedAt: envelope.committedAt }));
      this.adapter.setItem(KEY_STAGING, encodedEnvelope);

      // Phase 2: Read-back verification of staging payload
      const stagingCheck = await this.verifyEnvelope(this.adapter.getItem(KEY_STAGING));
      if (!stagingCheck || stagingCheck.sha256 !== sha256) {
        throw new StudioError(
          StudioErrorCode.CHECKSUM_MISMATCH,
          'Staging read-back checksum did not match payload digest.'
        );
      }

      // Phase 3: Atomic swap into active slot & WAL clear
      this.adapter.setItem(KEY_ACTIVE, encodedEnvelope);
      this.adapter.removeItem(KEY_STAGING);
      this.adapter.removeItem(KEY_WAL);
      return sha256;
    } catch (err) {
      this.adapter.removeItem(KEY_STAGING);
      this.adapter.removeItem(KEY_WAL);
      if (err instanceof StudioError) throw err;
      throw new StudioError(
        StudioErrorCode.VAULT_WRITE_FAILED,
        err instanceof Error ? err.message : 'Atomic write failed.'
      );
    }
  }

  public async createSnapshot(
    payload: VaultPayload,
    label: string,
    reason: SnapshotMeta['reason'] = 'manual'
  ): Promise<SnapshotMeta> {
    const validated = validateVaultPayload(payload);
    const serialized = JSON.stringify(validated);
    const bytes = encoder.encode(serialized);
    const sha256 = await sha256Hex(bytes);

    const meta: SnapshotMeta = {
      id: `snap_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      label: label.slice(0, 80),
      createdAt: new Date().toISOString(),
      sha256,
      byteSize: bytes.byteLength,
      reason,
    };

    const existing = this.readSnapshotRecords();
    const updated = [{ meta, serialized }, ...existing].slice(0, this.maxSnapshots);
    this.adapter.setItem(KEY_SNAPSHOTS, JSON.stringify(updated));
    return meta;
  }

  public async restoreSnapshot(snapshotId: string): Promise<{ payload: VaultPayload; sha256: string }> {
    const records = this.readSnapshotRecords();
    const target = records.find((r) => r.meta.id === snapshotId);
    if (!target) {
      throw new StudioError(StudioErrorCode.VAULT_CORRUPTED, 'Requested snapshot does not exist.');
    }
    const computed = await sha256Hex(encoder.encode(target.serialized));
    if (computed !== target.meta.sha256) {
      throw new StudioError(
        StudioErrorCode.CHECKSUM_MISMATCH,
        'Snapshot checksum verification failed; restore aborted.'
      );
    }
    const payload = validateVaultPayload(JSON.parse(target.serialized));
    const sha256 = await this.commitAtomic(payload);
    return { payload, sha256 };
  }

  /**
   * Used strictly by automated verification tests to confirm tamper detection & rollback.
   */
  public corruptActiveSlotForTest(): void {
    const raw = this.adapter.getItem(KEY_ACTIVE);
    if (!raw) return;
    this.adapter.setItem(KEY_ACTIVE, raw.replace('"mad', '"TAMPERED'));
  }

  public clearAllForReset(): void {
    this.adapter.removeItem(KEY_ACTIVE);
    this.adapter.removeItem(KEY_STAGING);
    this.adapter.removeItem(KEY_WAL);
    this.adapter.removeItem(KEY_SNAPSHOTS);
  }
}
