/**
 * Redacted, bounded local audit trail distinguishing control-plane vs data-plane events.
 */

import { redactSensitiveText, type SecurityPlane } from './errors';
import { DEFAULT_RESOURCE_LIMITS, type AuditEntry } from './schemas';

export function createAuditEntry(
  plane: SecurityPlane,
  event: string,
  code: string,
  severity: AuditEntry['severity'],
  summary: string
): AuditEntry {
  return {
    id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    plane,
    event: redactSensitiveText(event, 80),
    code: redactSensitiveText(code, 48),
    severity,
    summary: redactSensitiveText(summary, 280),
  };
}

export function appendAudit(
  existing: AuditEntry[],
  entry: AuditEntry,
  maxEntries = DEFAULT_RESOURCE_LIMITS.maxAuditEntries
): AuditEntry[] {
  return [entry, ...existing].slice(0, maxEntries);
}
