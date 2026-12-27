import { useCallback, useEffect, useRef, useState } from 'react';
import {
  FileSpreadsheet,
  Layers,
  Moon,
  Save,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  SquarePen,
} from 'lucide-react';
import { ApprovalModal, type ApprovalModalState } from './components/ApprovalModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FlatSketchCanvas } from './components/FlatSketchCanvas';
import { FormatBoundariesView } from './components/FormatBoundariesView';
import { ImportDrawer } from './components/ImportDrawer';
import { MediaStudioView } from './components/MediaStudioView';
import { SecurityGateView } from './components/SecurityGateView';
import { TechPackView, type TechPackExportFormat } from './components/TechPackView';
import { TopBar } from './components/TopBar';
import { PWAInstallButton } from './components/PWAInstallButton';
import { appendAudit, createAuditEntry } from './core/auditLog';
import { AtomicLocalVault } from './core/atomicStore';
import { normalizeUnknownError } from './core/errors';
import { createSampleSecurityFixtures, createSeedVaultPayload } from './core/fixtures';
import { IdempotentJobQueue } from './core/jobQueue';
import {
  SCHEMA_VERSION,
  validateIpcRequest,
  validateMeasurementValue,
  type MeasurementRow,
  type QuarantineRecord,
  type SnapshotMeta,
  type StudioTheme,
  type StudioView,
  type UnitSystem,
  type VaultPayload,
} from './core/schemas';
import {
  enforceQuarantineCapacity,
  inspectUploadedFile,
  sanitizeUntrustedText,
} from './core/securityGate';
import {
  buildImageSheetPdfBytes,
  buildMeasurementsCsv,
  buildTechPackDocxBytes,
  buildTechPackPdfBytes,
  buildTechPackPptxBytes,
  buildTechPackXlsxBytes,
  parseImportedTechPackJson,
} from './core/techPackExport';

const MOBILE_TABS: ReadonlyArray<{ id: StudioView; label: string }> = [
  { id: 'studio', label: 'Studio' },
  { id: 'media', label: 'Media' },
  { id: 'formats', label: 'Formats' },
  { id: 'techpack', label: 'Tech-Pack' },
  { id: 'security', label: 'Security' },
];

export default function App() {
  const vaultRef = useRef<AtomicLocalVault>(new AtomicLocalVault());
  const queueRef = useRef<IdempotentJobQueue>(new IdempotentJobQueue());

  const [booted, setBooted] = useState(false);
  const [vaultState, setVaultState] = useState<VaultPayload>(() => createSeedVaultPayload());
  const [activeSha256, setActiveSha256] = useState<string>('pending');
  const [snapshots, setSnapshots] = useState<SnapshotMeta[]>([]);
  const [activeView, setActiveView] = useState<StudioView>('studio');
  const [showGrid, setShowGrid] = useState(true);
  const [importOpen, setImportOpen] = useState(false);
  const [approval, setApproval] = useState<ApprovalModalState | null>(null);
  const [notice, setNotice] = useState<{ text: string; tone: 'info' | 'safe' | 'caution' | 'blocked' } | null>(null);

  const showNotice = useCallback(
    (text: string, tone: 'info' | 'safe' | 'caution' | 'blocked' = 'info') => {
      setNotice({ text, tone });
    },
    []
  );

  // Auto-dismiss transient toast feedback
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 4500);
    return () => clearTimeout(t);
  }, [notice]);

  // Apply Tailwind v4 `.dark` class cleanly for Charcoal Atelier ↔ Warm Editorial Paper
  useEffect(() => {
    const root = document.documentElement;
    if (vaultState.theme === 'charcoal') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [vaultState.theme]);

  // Boot recovery with WAL cleanup & SHA-256 verification
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const report = await vaultRef.current.recoverOnBoot(createSeedVaultPayload);
        if (!active) return;
        let nextPayload = report.payload;
        if (report.recoveredFromSnapshot && report.recoveryReason) {
          nextPayload = {
            ...nextPayload,
            auditLog: appendAudit(
              nextPayload.auditLog,
              createAuditEntry('control_plane', 'BOOT_RECOVERY', 'ROLLED_BACK', 'warning', report.recoveryReason)
            ),
          };
          await vaultRef.current.commitAtomic(nextPayload);
          showNotice('Corrupted storage detected — rolled back to last verified snapshot.', 'caution');
        }
        setVaultState(nextPayload);
        setActiveSha256(report.activeSha256);
        setSnapshots(vaultRef.current.listSnapshots());
      } catch (err) {
        const studioErr = normalizeUnknownError(err);
        showNotice(`Boot recovery warning (${studioErr.code}). Using safe seed baseline.`, 'blocked');
      } finally {
        if (active) setBooted(true);
      }
    })();
    return () => {
      active = false;
    };
  }, [showNotice]);

  const persist = useCallback(
    async (next: VaultPayload): Promise<string | null> => {
      try {
        const stamped: VaultPayload = { ...next, savedAt: new Date().toISOString() };
        const sha = await vaultRef.current.commitAtomic(stamped);
        setVaultState(stamped);
        setActiveSha256(sha);
        setSnapshots(vaultRef.current.listSnapshots());
        return sha;
      } catch (err) {
        const studioErr = normalizeUnknownError(err);
        showNotice(`Atomic commit failed (${studioErr.code}): ${studioErr.message}`, 'blocked');
        return null;
      }
    },
    [showNotice]
  );

  const handleToggleTheme = useCallback(() => {
    const nextTheme: StudioTheme = vaultState.theme === 'charcoal' ? 'editorial' : 'charcoal';
    const next: VaultPayload = {
      ...vaultState,
      theme: nextTheme,
      auditLog: appendAudit(
        vaultState.auditLog,
        createAuditEntry(
          'control_plane',
          'THEME_CHANGED',
          'OK',
          'info',
          `Switched surface posture to ${nextTheme === 'charcoal' ? 'Charcoal Atelier' : 'Warm Editorial Paper'}.`
        )
      ),
    };
    void persist(next);
  }, [persist, vaultState]);

  const handleToggleUnits = useCallback(() => {
    const nextUnits: UnitSystem = vaultState.units === 'cm' ? 'in' : 'cm';
    void persist({ ...vaultState, units: nextUnits });
  }, [persist, vaultState]);

  const handleCreateSnapshot = useCallback(async () => {
    try {
      const meta = await vaultRef.current.createSnapshot(
        vaultState,
        `Manual snapshot · ${vaultState.techPack.styleCode}`,
        'manual'
      );
      const next: VaultPayload = {
        ...vaultState,
        auditLog: appendAudit(
          vaultState.auditLog,
          createAuditEntry(
            'control_plane',
            'SNAPSHOT_CREATED',
            'OK',
            'info',
            `Saved snapshot "${meta.label}" (${meta.sha256.slice(0, 12)}…).`
          )
        ),
      };
      await persist(next);
      showNotice(`Snapshot saved (${meta.sha256.slice(0, 10)}…).`, 'safe');
    } catch (err) {
      const e = normalizeUnknownError(err);
      showNotice(`Snapshot failed (${e.code}).`, 'blocked');
    }
  }, [persist, showNotice, vaultState]);

  const handleUpdateMeasurement = useCallback(
    (rowId: string, field: keyof Pick<MeasurementRow, 'xs' | 's' | 'm' | 'l' | 'xl'>, cmValue: number) => {
      try {
        const cleanVal = validateMeasurementValue(cmValue, `${rowId}.${field}`);
        validateIpcRequest({
          schemaVersion: SCHEMA_VERSION,
          requestId: `req_meas_${Date.now()}`,
          idempotencyKey: `idem_meas_${rowId}_${field}_${cleanVal}`,
          action: 'TECHPACK_UPDATE_MEASUREMENT',
          origin: 'control_plane',
          issuedAt: new Date().toISOString(),
          humanApproved: false,
          payload: { rowId, field, cmValue: cleanVal },
        });
        const next: VaultPayload = {
          ...vaultState,
          techPack: {
            ...vaultState.techPack,
            updatedAt: new Date().toISOString(),
            measurements: vaultState.techPack.measurements.map((row) =>
              row.id === rowId ? { ...row, [field]: cleanVal } : row
            ),
          },
          auditLog: appendAudit(
            vaultState.auditLog,
            createAuditEntry(
              'control_plane',
              'MEASUREMENT_UPDATED',
              'OK',
              'info',
              `Updated ${rowId.toUpperCase()} (${field.toUpperCase()}) to ${cleanVal} cm atomically.`
            )
          ),
        };
        void persist(next);
        showNotice(`Updated ${field.toUpperCase()} spec to ${cleanVal} cm.`, 'safe');
      } catch (err) {
        const e = normalizeUnknownError(err);
        showNotice(`Measurement rejected (${e.code}).`, 'blocked');
      }
    },
    [persist, showNotice, vaultState]
  );

  const handleFilesSelected = useCallback(
    async (files: FileList) => {
      let accepted = 0;
      let unsupported = 0;
      let quarantined = 0;
      let nextAssets = [...vaultState.assets];
      let nextQuarantine = [...vaultState.quarantine];
      let nextAudit = [...vaultState.auditLog];

      for (const file of Array.from(files)) {
        const job = queueRef.current.create(`intake_${file.name}_${file.size}_${file.lastModified}`, file.name);
        if (job.status === 'idle') {
          queueRef.current.transition(job.id, 'validating');
        }
        const buffer = await file.arrayBuffer();
        const bytes = new Uint8Array(buffer);
        const res = await queueRef.current.runWithTimeout(job.id, () =>
          inspectUploadedFile({
            id: `file_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            rawName: file.name,
            bytes,
            reportedMime: file.type,
          })
        );

        if (!res.ok) {
          quarantined += 1;
          nextAudit = appendAudit(
            nextAudit,
            createAuditEntry('data_plane', 'INTAKE_TIMEOUT', res.error.code, 'blocked', res.error.message)
          );
          continue;
        }

        if (res.value.status === 'accepted') {
          accepted += 1;
          nextAssets = [res.value.asset, ...nextAssets];
          nextAudit = appendAudit(
            nextAudit,
            createAuditEntry(
              'data_plane',
              'ASSET_ACCEPTED',
              res.value.asset.capability.toUpperCase(),
              res.value.asset.injectionFlags.length > 0 ? 'warning' : 'info',
              `${res.value.asset.canonicalPath} verified (${res.value.asset.magicSignature}).`
            )
          );
          if (job.status === 'validating') {
            queueRef.current.transition(job.id, 'queued');
            queueRef.current.transition(job.id, 'processing');
            queueRef.current.transition(job.id, 'committed');
          }
        } else if (res.value.status === 'unsupported') {
          unsupported += 1;
          nextAudit = appendAudit(
            nextAudit,
            createAuditEntry(
              'data_plane',
              'ASSET_UNSUPPORTED',
              res.value.record.errorCode,
              'warning',
              `Unsupported "${res.value.record.originalName}": ${res.value.record.reason}`
            )
          );
          if (job.status === 'validating') {
            queueRef.current.transition(job.id, 'failed');
          }
        } else {
          const cap = enforceQuarantineCapacity(nextQuarantine, res.value.record);
          if (!cap.ok) {
            nextAudit = appendAudit(
              nextAudit,
              createAuditEntry('control_plane', 'QUARANTINE_FULL', cap.errorCode, 'critical', cap.reason)
            );
            showNotice(`${cap.errorCode}: ${cap.reason}`, 'blocked');
          } else {
            quarantined += 1;
            nextQuarantine = cap.next;
            nextAudit = appendAudit(
              nextAudit,
              createAuditEntry(
                'data_plane',
                'ASSET_QUARANTINED',
                res.value.record.errorCode,
                'blocked',
                `Isolated "${res.value.record.originalName}": ${res.value.record.reason}`
              )
            );
          }
          if (job.status === 'validating') {
            queueRef.current.transition(job.id, 'quarantined');
          }
        }
      }

      await persist({
        ...vaultState,
        assets: nextAssets,
        quarantine: nextQuarantine,
        auditLog: nextAudit,
      });

      if (quarantined > 0 || unsupported > 0) {
        setActiveView('security');
        showNotice(`Accepted ${accepted} · Unsupported ${unsupported} · Quarantined ${quarantined}.`, 'caution');
      } else {
        setActiveView('formats');
        showNotice(`Verified ${accepted} local file(s) inside Zero-Trust Gate.`, 'safe');
      }
    },
    [persist, showNotice, vaultState]
  );

  const handleRunSelfTests = useCallback(async () => {
    const fixtures = createSampleSecurityFixtures();
    let nextAssets = [...vaultState.assets];
    let nextQuarantine = [...vaultState.quarantine];
    let nextAudit = [...vaultState.auditLog];
    let quarantinedCount = 0;
    let unsupportedCount = 0;
    let acceptedCount = 0;

    for (const fixture of fixtures) {
      const outcome = await inspectUploadedFile(fixture.input);
      if (outcome.status === 'quarantined') {
        const deduped = nextQuarantine.filter((q) => q.originalName !== outcome.record.originalName);
        const cap = enforceQuarantineCapacity(deduped, outcome.record);
        if (cap.ok) {
          quarantinedCount += 1;
          nextQuarantine = cap.next;
          nextAudit = appendAudit(
            nextAudit,
            createAuditEntry(
              'data_plane',
              'FIXTURE_QUARANTINED',
              outcome.record.errorCode,
              'blocked',
              `[Fixture] ${fixture.title}: ${outcome.record.reason}`
            )
          );
        } else {
          nextAudit = appendAudit(
            nextAudit,
            createAuditEntry('control_plane', 'QUARANTINE_FULL', cap.errorCode, 'critical', cap.reason)
          );
        }
      } else if (outcome.status === 'unsupported') {
        unsupportedCount += 1;
        nextAudit = appendAudit(
          nextAudit,
          createAuditEntry(
            'data_plane',
            'FIXTURE_UNSUPPORTED',
            outcome.record.errorCode,
            'warning',
            `[Fixture] ${fixture.title}: ${outcome.record.reason}`
          )
        );
      } else {
        acceptedCount += 1;
        nextAssets = [
          outcome.asset,
          ...nextAssets.filter((a) => a.canonicalPath !== outcome.asset.canonicalPath),
        ];
        nextAudit = appendAudit(
          nextAudit,
          createAuditEntry(
            'data_plane',
            'FIXTURE_ACCEPTED',
            outcome.asset.capability.toUpperCase(),
            outcome.asset.injectionFlags.length > 0 ? 'warning' : 'info',
            `[Fixture] ${fixture.title} handled safely (${outcome.asset.boundaryNote.slice(0, 96)}).`
          )
        );
      }
    }

    await persist({
      ...vaultState,
      assets: nextAssets,
      quarantine: nextQuarantine,
      auditLog: nextAudit,
    });
    showNotice(
      `Stage 1 fixtures verified: ${quarantinedCount} quarantined, ${unsupportedCount} unsupported, ${acceptedCount} sanitized/bounded.`,
      'safe'
    );
  }, [persist, showNotice, vaultState]);

  const handleTestTamperRecovery = useCallback(async () => {
    await vaultRef.current.createSnapshot(vaultState, 'Pre-tamper verification baseline', 'pre_restore');
    vaultRef.current.corruptActiveSlotForTest();
    const report = await vaultRef.current.recoverOnBoot(createSeedVaultPayload);
    const updated: VaultPayload = {
      ...report.payload,
      auditLog: appendAudit(
        report.payload.auditLog,
        createAuditEntry(
          'control_plane',
          'TAMPER_ROLLBACK_TEST',
          report.recoveredFromSnapshot ? 'VERIFIED' : 'CHECK_FAILED',
          report.recoveredFromSnapshot ? 'info' : 'warning',
          report.recoveryReason ?? 'Rollback check completed.'
        )
      ),
    };
    await persist(updated);
    showNotice(
      report.recoveredFromSnapshot
        ? 'Tamper detected and automatically rolled back from verified snapshot.'
        : 'Tamper check completed with baseline intact.',
      report.recoveredFromSnapshot ? 'safe' : 'caution'
    );
  }, [persist, showNotice, vaultState]);

  const handleRequestRestoreSnapshot = useCallback(
    (snap: SnapshotMeta) => {
      setApproval({
        title: 'Restore atomic snapshot',
        actionLabel: 'Approve & restore',
        description: `Restore the active workspace to "${snap.label}"? A safety snapshot of the current state will be created first.`,
        impact: `Snapshot SHA-256 ${snap.sha256.slice(0, 16)}…`,
        onConfirm: async () => {
          validateIpcRequest({
            schemaVersion: SCHEMA_VERSION,
            requestId: `req_restore_${Date.now()}`,
            idempotencyKey: `idem_restore_${snap.id}`,
            action: 'SNAPSHOT_RESTORE',
            origin: 'control_plane',
            issuedAt: new Date().toISOString(),
            humanApproved: true,
            payload: { snapshotId: snap.id },
          });
          await vaultRef.current.createSnapshot(vaultState, 'Safety copy before restore', 'pre_restore');
          const restored = await vaultRef.current.restoreSnapshot(snap.id);
          setVaultState(restored.payload);
          setActiveSha256(restored.sha256);
          setSnapshots(vaultRef.current.listSnapshots());
          showNotice(`Restored snapshot "${snap.label}".`, 'safe');
        },
      });
    },
    [showNotice, vaultState]
  );

  const handleRequestPurgeQuarantine = useCallback(
    (record: QuarantineRecord) => {
      setApproval({
        title: 'Purge quarantined record',
        actionLabel: 'Purge record',
        destructive: true,
        description: `Permanently remove "${record.originalName}" from the Quarantine Vault? The blocked payload was never executed or promoted to the active canvas.`,
        impact: `${record.errorCode} · SHA-256 ${record.sha256.slice(0, 12)}…`,
        onConfirm: async () => {
          validateIpcRequest({
            schemaVersion: SCHEMA_VERSION,
            requestId: `req_purge_${Date.now()}`,
            idempotencyKey: `idem_purge_${record.id}`,
            action: 'QUARANTINE_PURGE_ITEM',
            origin: 'control_plane',
            issuedAt: new Date().toISOString(),
            humanApproved: true,
            payload: { recordId: record.id },
          });
          await persist({
            ...vaultState,
            quarantine: vaultState.quarantine.filter((q) => q.id !== record.id),
            auditLog: appendAudit(
              vaultState.auditLog,
              createAuditEntry(
                'control_plane',
                'QUARANTINE_PURGED',
                'OK',
                'info',
                `Human-approved purge of "${record.originalName}".`
              )
            ),
          });
          showNotice('Quarantined entry purged.', 'info');
        },
      });
    },
    [persist, showNotice, vaultState]
  );

  const handleRequestResetVault = useCallback(() => {
    setApproval({
      title: 'Reset local studio vault',
      actionLabel: 'Reset vault',
      destructive: true,
      description: 'Clears all local snapshots, imported records, quarantine entries, and edits, then restores the default MS-2601 garment baseline.',
      impact: 'All local browser storage keys under mad_studio_vault_v1:*',
      onConfirm: async () => {
        validateIpcRequest({
          schemaVersion: SCHEMA_VERSION,
          requestId: `req_reset_${Date.now()}`,
          idempotencyKey: `idem_reset_${Date.now()}`,
          action: 'VAULT_RESET',
          origin: 'control_plane',
          issuedAt: new Date().toISOString(),
          humanApproved: true,
          payload: {},
        });
        vaultRef.current.clearAllForReset();
        const seeded = createSeedVaultPayload();
        const sha = await vaultRef.current.commitAtomic(seeded);
        await vaultRef.current.createSnapshot(seeded, 'Post-reset baseline', 'boot');
        setVaultState(seeded);
        setActiveSha256(sha);
        setSnapshots(vaultRef.current.listSnapshots());
        showNotice('Local vault reset to verified MS-2601 baseline.', 'info');
      },
    });
  }, [showNotice]);

  const handleUpdateFabricNote = useCallback(
    (rawFabric: string) => {
      const sanitized = sanitizeUntrustedText(rawFabric, 160);
      const next: VaultPayload = {
        ...vaultState,
        techPack: {
          ...vaultState.techPack,
          primaryFabric: sanitized.clean || vaultState.techPack.primaryFabric,
          updatedAt: new Date().toISOString(),
        },
        auditLog: appendAudit(
          vaultState.auditLog,
          createAuditEntry(
            'control_plane',
            'FABRIC_UPDATED',
            sanitized.flags.length > 0 ? 'SANITIZED' : 'OK',
            sanitized.flags.length > 0 ? 'warning' : 'info',
            `Updated primary fabric note${sanitized.flags.length > 0 ? ` (neutralized: ${sanitized.flags.join(', ')})` : ''}.`
          )
        ),
      };
      void persist(next);
      showNotice(
        sanitized.flags.length > 0
          ? 'Fabric note saved with embedded directives neutralized.'
          : 'Fabric note saved atomically.',
        sanitized.flags.length > 0 ? 'caution' : 'safe'
      );
    },
    [persist, showNotice, vaultState]
  );

  const handleRequestExportFormat = useCallback(
    (format: TechPackExportFormat) => {
      const slug = vaultState.techPack.styleCode.toLowerCase();
      const mimeMap: Record<TechPackExportFormat, string> = {
        pdf: 'application/pdf',
        xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        csv: 'text/csv;charset=utf-8',
        json: 'application/json',
      };
      const fileName = `${slug}_techpack.${format}`;
      setApproval({
        title: `Export tech-pack as ${format.toUpperCase()}`,
        actionLabel: `Download ${format.toUpperCase()}`,
        description: `Generates a clean, macro-free, link-free ${format.toUpperCase()} file locally using units (${vaultState.units.toUpperCase()}). Zero outbound network calls occur.`,
        impact: fileName,
        onConfirm: () => {
          validateIpcRequest({
            schemaVersion: SCHEMA_VERSION,
            requestId: `req_exp_${format}_${Date.now()}`,
            idempotencyKey: `idem_exp_${slug}_${format}_${Date.now()}`,
            action: 'VAULT_EXPORT_BUNDLE',
            origin: 'control_plane',
            issuedAt: new Date().toISOString(),
            humanApproved: true,
            payload: { styleCode: vaultState.techPack.styleCode, format },
          });
          let blobPart: BlobPart;
          if (format === 'pdf') {
            const b = buildTechPackPdfBytes(vaultState.techPack, vaultState.units);
            blobPart = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
          } else if (format === 'xlsx') {
            const b = buildTechPackXlsxBytes(vaultState.techPack, vaultState.units);
            blobPart = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
          } else if (format === 'docx') {
            const b = buildTechPackDocxBytes(vaultState.techPack, vaultState.units);
            blobPart = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
          } else if (format === 'pptx') {
            const b = buildTechPackPptxBytes(vaultState.techPack, vaultState.units);
            blobPart = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
          } else if (format === 'csv') {
            blobPart = buildMeasurementsCsv(vaultState.techPack, vaultState.units);
          } else {
            blobPart = JSON.stringify(vaultState.techPack, null, 2);
          }
          const blob = new Blob([blobPart], { type: mimeMap[format] });
          const url = URL.createObjectURL(blob);
          const anchor = document.createElement('a');
          anchor.href = url;
          anchor.download = fileName;
          document.body.appendChild(anchor);
          anchor.click();
          anchor.remove();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
          void persist({
            ...vaultState,
            auditLog: appendAudit(
              vaultState.auditLog,
              createAuditEntry(
                'control_plane',
                'TECHPACK_EXPORTED',
                format.toUpperCase(),
                'info',
                `Exported ${fileName} locally (macro-free, zero-egress).`
              )
            ),
          });
          showNotice(`Exported ${fileName} locally.`, 'safe');
        },
      });
    },
    [persist, showNotice, vaultState]
  );

  const handleImportTechPackFile = useCallback(
    async (file: File) => {
      try {
        const rawText = await file.text();
        const { techPack: imported, sanitizedFlags } = parseImportedTechPackJson(rawText);
        setApproval({
          title: `Replace active tech-pack with ${imported.styleCode}`,
          actionLabel: 'Approve & load',
          description:
            sanitizedFlags.length > 0
              ? `Schema validated (${imported.measurements.length} measurement rows). Neutralized embedded directives: ${sanitizedFlags.join(', ')}. A backup snapshot will be saved first.`
              : `Schema validated (${imported.measurements.length} measurement rows, ${imported.pockets.length} pockets). A backup snapshot will be saved first.`,
          impact: `${imported.styleCode} · ${imported.title}`,
          onConfirm: async () => {
            await vaultRef.current.createSnapshot(vaultState, 'Safety copy before JSON import', 'pre_restore');
            await persist({
              ...vaultState,
              techPack: imported,
              auditLog: appendAudit(
                vaultState.auditLog,
                createAuditEntry(
                  'data_plane',
                  'TECHPACK_IMPORTED',
                  sanitizedFlags.length > 0 ? 'SANITIZED' : 'OK',
                  sanitizedFlags.length > 0 ? 'warning' : 'info',
                  `Imported ${imported.styleCode} (${imported.measurements.length} rows).`
                )
              ),
            });
            showNotice(`Imported ${imported.styleCode} atomically.`, sanitizedFlags.length > 0 ? 'caution' : 'safe');
          },
        });
      } catch (err) {
        const studioErr = normalizeUnknownError(err);
        showNotice(`JSON import rejected (${studioErr.code}): ${studioErr.message}`, 'blocked');
      }
    },
    [persist, showNotice, vaultState]
  );

  const handleConvertImageToPdf = useCallback(
    async (file: File) => {
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const check = await inspectUploadedFile({
          id: `imgpdf_${Date.now()}`,
          rawName: file.name,
          bytes,
          reportedMime: file.type,
        });
        if (
          check.status !== 'accepted' ||
          (check.asset.detectedMime !== 'image/jpeg' && check.asset.detectedMime !== 'image/png')
        ) {
          const msg =
            check.status === 'accepted'
              ? `Expected PNG or JPEG; detected ${check.asset.magicSignature}.`
              : `${check.record.errorCode}: ${check.record.reason}`;
          showNotice(`Image → PDF rejected: ${msg}`, 'blocked');
          return;
        }

        let jpegBytes = bytes;
        if (check.asset.detectedMime === 'image/png') {
          const blobUrl = URL.createObjectURL(new Blob([bytes], { type: 'image/png' }));
          try {
            const img = new Image();
            await new Promise<void>((resolve, reject) => {
              img.onload = () => resolve();
              img.onerror = () => reject(new Error('PNG decode failed safely.'));
              img.src = blobUrl;
            });
            const maxEdge = 1600;
            const scale = Math.min(1, maxEdge / Math.max(img.naturalWidth, img.naturalHeight));
            const canvas = document.createElement('canvas');
            canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
            canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
            const ctx = canvas.getContext('2d');
            if (!ctx) throw new Error('Canvas unavailable.');
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            const jpgBlob = await new Promise<Blob | null>((resolve) =>
              canvas.toBlob(resolve, 'image/jpeg', 0.92)
            );
            if (!jpgBlob) throw new Error('JPEG encoding failed.');
            jpegBytes = new Uint8Array(await jpgBlob.arrayBuffer());
          } finally {
            URL.revokeObjectURL(blobUrl);
          }
        }

        const pdfBytes = buildImageSheetPdfBytes(jpegBytes, check.asset.displayName);
        const outName = `${check.asset.displayName.replace(/\.[^.]+$/, '')}.pdf`;
        setApproval({
          title: 'Download generated image PDF sheet',
          actionLabel: 'Download PDF',
          description: 'Wraps the verified image into a clean single-page A4 PDF 1.4 with zero scripts or external links.',
          impact: `${outName} (${pdfBytes.byteLength.toLocaleString()} bytes)`,
          onConfirm: () => {
            const buf = pdfBytes.buffer.slice(pdfBytes.byteOffset, pdfBytes.byteOffset + pdfBytes.byteLength) as ArrayBuffer;
            const url = URL.createObjectURL(new Blob([buf], { type: 'application/pdf' }));
            const a = document.createElement('a');
            a.href = url;
            a.download = outName;
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            showNotice(`Generated ${outName} locally.`, 'safe');
          },
        });
      } catch (err) {
        const studioErr = normalizeUnknownError(err);
        showNotice(`Image → PDF failed (${studioErr.code}): ${studioErr.message}`, 'blocked');
      }
    },
    [showNotice]
  );

  // Keyboard shortcuts (T theme, G grid, S snapshot, I import)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void handleCreateSnapshot();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'g') {
        e.preventDefault();
        setShowGrid((g) => !g);
      } else if (!e.metaKey && !e.ctrlKey && !e.altKey) {
        if (e.key.toLowerCase() === 't') {
          handleToggleTheme();
        } else if (e.key.toLowerCase() === 'i') {
          setImportOpen(true);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleCreateSnapshot, handleToggleTheme]);

  if (!booted) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--surface-shell)] text-[var(--ink-muted)] text-xs font-mono-tabular">
        Verifying local vault integrity…
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[var(--surface-shell)] text-[var(--ink-primary)] studio-transition">
      <TopBar
        activeView={activeView}
        onSelectView={setActiveView}
        onOpenImport={() => setImportOpen(true)}
      />

      {/* Mobile Compact View Strip (stays well under 15% mobile height cap) */}
      <nav
        aria-label="Mobile studio navigation"
        className="sm:hidden flex items-center gap-1 px-3 py-1.5 border-b border-[var(--border-hairline)] bg-[var(--surface-panel)] overflow-x-auto"
      >
        {MOBILE_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveView(tab.id)}
            className={`px-3 py-1.5 text-xs whitespace-nowrap shrink-0 cursor-pointer ${
              activeView === tab.id
                ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-ink)] font-medium'
                : 'text-[var(--ink-secondary)]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </nav>

      {/* Main Workspace Layout: Sidebar Rail + Drafting Viewport */}
      <div className="flex-1 flex flex-col lg:flex-row">
        <aside className="lg:w-[248px] shrink-0 border-b lg:border-b-0 lg:border-r border-[var(--border-hairline)] bg-[var(--surface-panel)] p-4 lg:p-5 flex flex-col justify-between gap-6">
          <div className="space-y-6">
            <div>
              <p className="text-[11px] text-[var(--ink-muted)] mb-2">Workspace</p>
              <div className="grid grid-cols-2 lg:grid-cols-1 gap-1">
                {(
                  [
                    { id: 'studio', label: 'Drafting Canvas', Icon: SquarePen },
                    { id: 'media', label: 'Media Lab', Icon: SlidersHorizontal },
                    { id: 'formats', label: 'Format Matrix', Icon: Layers },
                    { id: 'techpack', label: 'Tech-Pack Spec', Icon: FileSpreadsheet },
                    { id: 'security', label: `Security Gate`, Icon: ShieldCheck },
                  ] as const
                ).map(({ id, label, Icon }) => {
                  const active = activeView === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setActiveView(id)}
                      className={`flex items-center gap-2.5 px-3 py-2 text-xs text-left studio-transition cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-[var(--surface-elevated)] text-[var(--ink-primary)] font-medium border border-[var(--border-strong)]'
                          : 'text-[var(--ink-secondary)] border border-transparent hover:bg-[var(--surface-hover)] hover:text-[var(--ink-primary)]'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span className="truncate">{label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="pt-4 border-t border-[var(--border-hairline)] space-y-2.5">
              <p className="text-[11px] text-[var(--ink-muted)]">Preferences</p>
              <button
                type="button"
                onClick={handleToggleTheme}
                className="w-full flex items-center justify-between px-3 py-2 text-xs border border-[var(--border-hairline)] bg-[var(--surface-elevated)] text-[var(--ink-primary)] hover:bg-[var(--surface-hover)] studio-transition cursor-pointer"
              >
                <span className="flex items-center gap-2 whitespace-nowrap">
                  {vaultState.theme === 'charcoal' ? (
                    <Moon className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <Sun className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  {vaultState.theme === 'charcoal' ? 'Charcoal Atelier' : 'Editorial Paper'}
                </span>
                <span className="font-mono-tabular text-[11px] text-[var(--ink-muted)]">T</span>
              </button>

              <button
                type="button"
                onClick={handleToggleUnits}
                className="w-full flex items-center justify-between px-3 py-2 text-xs border border-[var(--border-hairline)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-hover)] studio-transition cursor-pointer"
              >
                <span>Units</span>
                <span className="font-mono-tabular text-[var(--ink-primary)]">
                  {vaultState.units === 'cm' ? 'Metric (cm)' : 'Imperial (in)'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => void handleCreateSnapshot()}
                className="w-full flex items-center justify-between px-3 py-2 text-xs border border-[var(--border-hairline)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-hover)] studio-transition cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <Save className="w-3.5 h-3.5" aria-hidden="true" />
                  Save snapshot
                </span>
                <span className="font-mono-tabular text-[11px] text-[var(--ink-muted)]">⌘S</span>
              </button>

              <PWAInstallButton />
            </div>
          </div>

          {/* Quiet Session Summary (zero telemetry hype) */}
          <div className="pt-4 border-t border-[var(--border-hairline)] text-[11px] text-[var(--ink-muted)] space-y-1.5 font-mono-tabular">
            <div className="flex justify-between">
              <span>Vault</span>
              <span className="text-[var(--ink-primary)]">Local-Only</span>
            </div>
            <div className="flex justify-between">
              <span>Assets</span>
              <span className="text-[var(--ink-primary)]">{vaultState.assets.length}</span>
            </div>
            <div className="flex justify-between">
              <span>Quarantine</span>
              <span className={vaultState.quarantine.length > 0 ? 'text-[var(--signal-blocked)]' : 'text-[var(--ink-primary)]'}>
                {vaultState.quarantine.length}
              </span>
            </div>
            <div className="flex justify-between">
              <span>Snapshots</span>
              <span className="text-[var(--ink-primary)]">{snapshots.length}</span>
            </div>
          </div>
        </aside>

        <main className="flex-1 min-w-0 p-5 md:p-8 flex flex-col gap-6">
          {notice && (
            <div
              role="status"
              aria-live="polite"
              className={`px-4 py-2.5 text-xs border flex items-center justify-between gap-4 ${
                notice.tone === 'blocked'
                  ? 'border-[var(--signal-blocked)] bg-[var(--signal-blocked-bg)] text-[var(--signal-blocked)]'
                  : notice.tone === 'caution'
                    ? 'border-[var(--signal-caution)] bg-[var(--signal-caution-bg)] text-[var(--signal-caution)]'
                    : notice.tone === 'safe'
                      ? 'border-[var(--signal-safe)] bg-[var(--signal-safe-bg)] text-[var(--signal-safe)]'
                      : 'border-[var(--border-strong)] bg-[var(--surface-panel)] text-[var(--ink-primary)]'
              }`}
            >
              <span>{notice.text}</span>
              <button
                type="button"
                onClick={() => setNotice(null)}
                className="text-current underline underline-offset-2 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          <ErrorBoundary
            paneName={
              activeView === 'studio'
                ? 'Drafting Canvas'
                : activeView === 'media'
                  ? 'Media Lab'
                  : activeView === 'formats'
                    ? 'Format Boundaries'
                    : activeView === 'techpack'
                      ? 'Tech-Pack Sheet'
                      : 'Security Gate'
            }
            onResetVault={() => {
              const latest = snapshots[0];
              if (latest) handleRequestRestoreSnapshot(latest);
            }}
          >
            {activeView === 'studio' && (
              <FlatSketchCanvas
                techPack={vaultState.techPack}
                units={vaultState.units}
                showGrid={showGrid}
                onToggleGrid={() => setShowGrid((g) => !g)}
                onOpenTechPack={() => setActiveView('techpack')}
                onAuditEvent={(event, code, severity, summary) => {
                  const next = {
                    ...vaultState,
                    auditLog: appendAudit(
                      vaultState.auditLog,
                      createAuditEntry('data_plane', event, code, severity, summary)
                    ),
                  };
                  void persist(next);
                }}
                onRequestExport={(label, impact, onConfirm) => {
                  setApproval({
                    title: label,
                    actionLabel: 'Approve & download',
                    description: 'Downloads the generated technical flat-drawing locally to your device. Zero outbound network requests are made.',
                    impact,
                    onConfirm,
                  });
                }}
              />
            )}
            {activeView === 'media' && (
              <MediaStudioView
                onAuditEvent={(event, code, severity, summary) => {
                  const next = {
                    ...vaultState,
                    auditLog: appendAudit(
                      vaultState.auditLog,
                      createAuditEntry('data_plane', event, code, severity, summary)
                    ),
                  };
                  void persist(next);
                }}
                onRequestExport={(label, impact, onConfirm) => {
                  setApproval({
                    title: label,
                    actionLabel: 'Approve & download',
                    description: 'Downloads the processed local artifact directly to your device. Zero outbound network requests are made.',
                    impact,
                    onConfirm,
                  });
                }}
              />
            )}
            {activeView === 'formats' && (
              <FormatBoundariesView
                assets={vaultState.assets}
                onOpenImport={() => setImportOpen(true)}
              />
            )}
            {activeView === 'techpack' && (
              <TechPackView
                techPack={vaultState.techPack}
                units={vaultState.units}
                onToggleUnits={handleToggleUnits}
                onUpdateMeasurement={handleUpdateMeasurement}
                onUpdateFabricNote={handleUpdateFabricNote}
                onRequestExportFormat={handleRequestExportFormat}
                onImportTechPackFile={handleImportTechPackFile}
                onConvertImageToPdf={handleConvertImageToPdf}
              />
            )}
            {activeView === 'security' && (
              <SecurityGateView
                activeSha256={activeSha256}
                quarantine={vaultState.quarantine}
                snapshots={snapshots}
                auditLog={vaultState.auditLog}
                onRunSelfTests={handleRunSelfTests}
                onCreateSnapshot={handleCreateSnapshot}
                onRequestRestoreSnapshot={handleRequestRestoreSnapshot}
                onRequestPurgeQuarantine={handleRequestPurgeQuarantine}
                onRequestResetVault={handleRequestResetVault}
                onTestTamperRecovery={handleTestTamperRecovery}
              />
            )}
          </ErrorBoundary>
        </main>
      </div>

      <ImportDrawer
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onFilesSelected={handleFilesSelected}
      />
      <ApprovalModal request={approval} onClose={() => setApproval(null)} />
    </div>
  );
}
