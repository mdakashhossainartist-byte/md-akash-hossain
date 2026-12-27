import { useState } from 'react';
import {
  DEFAULT_RESOURCE_LIMITS,
  type AuditEntry,
  type QuarantineRecord,
  type SnapshotMeta,
} from '../core/schemas';

interface SecurityGateViewProps {
  activeSha256: string;
  quarantine: QuarantineRecord[];
  snapshots: SnapshotMeta[];
  auditLog: AuditEntry[];
  onRunSelfTests: () => Promise<void>;
  onCreateSnapshot: () => Promise<void>;
  onRequestRestoreSnapshot: (snap: SnapshotMeta) => void;
  onRequestPurgeQuarantine: (record: QuarantineRecord) => void;
  onRequestResetVault: () => void;
  onTestTamperRecovery: () => Promise<void>;
}

type SecurityTab = 'quarantine' | 'snapshots' | 'audit' | 'apk';

export function SecurityGateView({
  activeSha256,
  quarantine,
  snapshots,
  auditLog,
  onRunSelfTests,
  onCreateSnapshot,
  onRequestRestoreSnapshot,
  onRequestPurgeQuarantine,
  onRequestResetVault,
  onTestTamperRecovery,
}: SecurityGateViewProps) {
  const [tab, setTab] = useState<SecurityTab>('quarantine');
  const [running, setRunning] = useState(false);

  const handleSelfTest = async () => {
    setRunning(true);
    try {
      await onRunSelfTests();
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 pb-4 border-b border-[var(--border-hairline)]">
        <div>
          <h1 className="text-2xl font-display font-semibold tracking-tight text-[var(--ink-primary)]">
            Security &amp; Integrity Gate
          </h1>
          <p className="text-xs font-mono-tabular text-[var(--ink-muted)] mt-1">
            Zero-Egress · Active SHA-256: {activeSha256.slice(0, 18)}… · Max Ratio {DEFAULT_RESOURCE_LIMITS.maxDecompressionRatio}:1 · Cap {Math.round(DEFAULT_RESOURCE_LIMITS.maxFileBytes / (1024 * 1024))} MiB
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={running}
            onClick={handleSelfTest}
            className="px-3.5 py-2 text-xs font-medium bg-[var(--accent-primary)] text-[var(--accent-primary-ink)] hover:bg-[var(--accent-primary-hover)] disabled:opacity-60 studio-transition whitespace-nowrap shrink-0 cursor-pointer"
          >
            {running ? 'Running fixtures…' : 'Run security fixtures'}
          </button>
          <button
            type="button"
            onClick={onCreateSnapshot}
            className="px-3.5 py-2 text-xs font-medium border border-[var(--border-strong)] text-[var(--ink-primary)] hover:bg-[var(--surface-hover)] studio-transition whitespace-nowrap shrink-0 cursor-pointer"
          >
            Save snapshot
          </button>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div
        role="tablist"
        aria-label="Security panels"
        className="flex flex-wrap items-center gap-1 border-b border-[var(--border-hairline)]"
      >
        {(
          [
            { id: 'quarantine', label: `Quarantine Vault (${quarantine.length})` },
            { id: 'snapshots', label: `Atomic Snapshots (${snapshots.length})` },
            { id: 'audit', label: `Audit Trail (${auditLog.length})` },
            { id: 'apk', label: 'Android APK Spec' },
          ] as const
        ).map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(t.id)}
              className={`px-3.5 py-2.5 text-xs whitespace-nowrap shrink-0 border-b-2 -mb-px studio-transition cursor-pointer ${
                active
                  ? 'border-[var(--ink-primary)] text-[var(--ink-primary)] font-medium'
                  : 'border-transparent text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {/* QUARANTINE TAB */}
      {tab === 'quarantine' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono-tabular text-[var(--ink-muted)] px-1">
            <span>
              Retention: {quarantine.length} / {DEFAULT_RESOURCE_LIMITS.maxQuarantineEntries} entries · Cap {Math.round(DEFAULT_RESOURCE_LIMITS.maxQuarantineEntryBytes / 1024)} KiB/entry · Total {Math.round(DEFAULT_RESOURCE_LIMITS.maxQuarantineTotalBytes / 1024)} KiB
            </span>
            <span>Raw hostile bytes are never persisted</span>
          </div>
          {quarantine.length === 0 ? (
            <div className="p-6 border border-[var(--border-hairline)] bg-[var(--surface-panel)] text-sm text-[var(--ink-secondary)]">
              Quarantine vault is clean. Run <span className="text-[var(--ink-primary)] font-medium">Run security fixtures</span> to exercise Zip-Slip, disguised executable, decompression-bomb, SVG script, and prompt-injection metadata guards directly inside this browser session.
            </div>
          ) : (
            <div className="overflow-x-auto border border-[var(--border-hairline)]">
              <table className="w-full text-left border-collapse min-w-[700px]">
                <thead>
                  <tr className="border-b border-[var(--border-hairline)] bg-[var(--surface-panel)] text-xs text-[var(--ink-muted)]">
                    <th className="py-2.5 px-4 font-medium">Original Name</th>
                    <th className="py-2.5 px-4 font-medium">Error Code</th>
                    <th className="py-2.5 px-4 font-medium">Reason &amp; Rules</th>
                    <th className="py-2.5 px-4 font-medium">SHA-256</th>
                    <th className="py-2.5 px-4 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="text-xs divide-y divide-[var(--border-hairline)]">
                  {quarantine.map((rec) => (
                    <tr key={rec.id} className="hover:bg-[var(--surface-panel)]/60">
                      <td className="py-3 px-4">
                        <div className="font-medium text-[var(--ink-primary)]">{rec.originalName}</div>
                        <div className="text-[11px] font-mono-tabular text-[var(--ink-muted)] mt-0.5">
                          {rec.sampleFixture ? 'Sample test fixture · data_plane' : 'Local intake · data_plane'}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono-tabular text-[var(--signal-blocked)] whitespace-nowrap">
                        {rec.errorCode}
                      </td>
                      <td className="py-3 px-4 text-[var(--ink-secondary)] leading-relaxed max-w-md">
                        <div>{rec.reason}</div>
                        <div className="text-[11px] text-[var(--ink-muted)] mt-0.5">
                          Rules: {rec.rulesTriggered.join(' · ')}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono-tabular text-[var(--ink-muted)] whitespace-nowrap">
                        {rec.sha256.slice(0, 12)}…
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onRequestPurgeQuarantine(rec)}
                          className="px-3 py-1.5 text-xs border border-[var(--border-hairline)] text-[var(--ink-primary)] hover:bg-[var(--surface-hover)] cursor-pointer"
                        >
                          Purge
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* SNAPSHOTS TAB */}
      {tab === 'snapshots' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 p-4 border border-[var(--border-hairline)] bg-[var(--surface-panel)]">
            <p className="text-xs text-[var(--ink-secondary)] leading-relaxed max-w-xl">
              Writes use two-phase write-ahead staging and SHA-256 read-back verification before swapping into the active slot. Corrupted active storage automatically rolls back on boot.
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onTestTamperRecovery}
                className="px-3 py-1.5 text-xs border border-[var(--border-strong)] text-[var(--ink-primary)] hover:bg-[var(--surface-hover)] whitespace-nowrap cursor-pointer"
              >
                Verify tamper rollback
              </button>
              <button
                type="button"
                onClick={onRequestResetVault}
                className="px-3 py-1.5 text-xs border border-[var(--border-hairline)] text-[var(--signal-blocked)] hover:bg-[var(--surface-hover)] whitespace-nowrap cursor-pointer"
              >
                Reset vault
              </button>
            </div>
          </div>

          <div className="overflow-x-auto border border-[var(--border-hairline)]">
            <table className="w-full text-left border-collapse min-w-[640px]">
              <thead>
                <tr className="border-b border-[var(--border-hairline)] bg-[var(--surface-panel)] text-xs text-[var(--ink-muted)]">
                  <th className="py-2.5 px-4 font-medium">Label</th>
                  <th className="py-2.5 px-4 font-medium">Trigger</th>
                  <th className="py-2.5 px-4 font-medium text-right">Bytes</th>
                  <th className="py-2.5 px-4 font-medium">SHA-256</th>
                  <th className="py-2.5 px-4 font-medium text-right">Restore</th>
                </tr>
              </thead>
              <tbody className="text-xs divide-y divide-[var(--border-hairline)]">
                {snapshots.map((snap) => (
                  <tr key={snap.id} className="hover:bg-[var(--surface-panel)]/60">
                    <td className="py-3 px-4 font-medium text-[var(--ink-primary)]">
                      {snap.label}
                      <div className="text-[11px] font-mono-tabular text-[var(--ink-muted)] mt-0.5">
                        {new Date(snap.createdAt).toLocaleString()}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-[var(--ink-secondary)] font-mono-tabular">{snap.reason}</td>
                    <td className="py-3 px-4 text-right font-mono-tabular text-[var(--ink-secondary)]">
                      {snap.byteSize.toLocaleString()}
                    </td>
                    <td className="py-3 px-4 font-mono-tabular text-[var(--ink-muted)]">
                      {snap.sha256.slice(0, 14)}…
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => onRequestRestoreSnapshot(snap)}
                        className="px-3 py-1.5 text-xs border border-[var(--border-hairline)] text-[var(--ink-primary)] hover:bg-[var(--surface-hover)] cursor-pointer"
                      >
                        Restore
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* AUDIT TRAIL TAB */}
      {tab === 'audit' && (
        <div className="overflow-x-auto border border-[var(--border-hairline)]">
          <table className="w-full text-left border-collapse min-w-[680px]">
            <thead>
              <tr className="border-b border-[var(--border-hairline)] bg-[var(--surface-panel)] text-xs text-[var(--ink-muted)]">
                <th className="py-2.5 px-4 font-medium">Timestamp</th>
                <th className="py-2.5 px-4 font-medium">Plane</th>
                <th className="py-2.5 px-4 font-medium">Event / Code</th>
                <th className="py-2.5 px-4 font-medium">Redacted Summary</th>
              </tr>
            </thead>
            <tbody className="text-xs divide-y divide-[var(--border-hairline)]">
              {auditLog.map((entry) => (
                <tr key={entry.id} className="hover:bg-[var(--surface-panel)]/60">
                  <td className="py-2.5 px-4 font-mono-tabular text-[var(--ink-muted)] whitespace-nowrap">
                    {new Date(entry.timestamp).toLocaleTimeString()}
                  </td>
                  <td className="py-2.5 px-4 font-mono-tabular text-[var(--ink-secondary)] whitespace-nowrap">
                    {entry.plane}
                  </td>
                  <td
                    className={`py-2.5 px-4 font-mono-tabular whitespace-nowrap ${
                      entry.severity === 'blocked' || entry.severity === 'critical'
                        ? 'text-[var(--signal-blocked)]'
                        : entry.severity === 'warning'
                          ? 'text-[var(--signal-caution)]'
                          : 'text-[var(--signal-safe)]'
                    }`}
                  >
                    {entry.event} · {entry.code}
                  </td>
                  <td className="py-2.5 px-4 text-[var(--ink-secondary)] leading-relaxed">
                    {entry.summary}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* CAPACITOR ANDROID APK SPEC TAB */}
      {tab === 'apk' && (
        <div className="space-y-4">
          <div className="p-5 border border-[var(--border-hairline)] bg-[var(--surface-panel)] space-y-2">
            <p className="text-xs font-mono-tabular text-[var(--signal-caution)]">
              UNVERIFIED / NOT_FOUND · Native Gradle / Android SDK toolchain absent in web container
            </p>
            <h2 className="text-base font-display font-semibold text-[var(--ink-primary)]">
              Capacitor Android Companion Offline Baseline
            </h2>
            <p className="text-xs text-[var(--ink-secondary)] leading-relaxed max-w-2xl">
              Repository ships a hardened <span className="font-mono-tabular text-[var(--ink-primary)]">capacitor.config.json</span> (App ID <span className="font-mono-tabular">app.madstudio.atelier</span>, <span className="font-mono-tabular">cleartext: false</span>, <span className="font-mono-tabular">allowMixedContent: false</span>, <span className="font-mono-tabular">allowNavigation: []</span>). Android build and signing occur outside this offline container. Companion transfer defaults to local-only / USB / manual file import via Android Storage Access Framework — zero ambient LAN sync or open ports.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            {[
              ['Minimal OS Permissions', 'Zero INTERNET, location, microphone, or contacts permissions required in strictly offline mode. Only user-initiated SAF document picker.'],
              ['Companion Transfer Posture', 'Local-only / USB / manual file transfer by default. No ambient LAN discovery, mDNS, background listener, or implicit mTLS sync claims unless explicitly opted in and separately audited in Stage 4.'],
              ['Signed Release Builds (UNVERIFIED)', 'Release APK requires APK Signature Scheme v2/v3 with hardware-backed keystore outside VCS. No debuggable=true flags in production builds.'],
              ['Encrypted Local Storage (UNVERIFIED)', 'At-rest vault wrapping with Android Keystore AES-256-GCM inside app-private storage must be verified on target Android SDK toolchain.'],
            ].map(([title, desc]) => (
              <div key={title} className="p-4 border border-[var(--border-hairline)] space-y-1.5">
                <h3 className="font-medium text-[var(--ink-primary)]">{title}</h3>
                <p className="text-[var(--ink-secondary)] leading-relaxed">{desc}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
