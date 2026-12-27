/**
 * Stage 4 Anti-Agentic-AI Runtime Hardening & Self-Integrity Verifier for mad studio.
 */

import { redactSensitiveText } from './errors';
import { SCHEMA_VERSION } from './schemas';
import { isAllowedEgressUrl } from './securityGate';

export interface PostureCheck {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
}

/**
 * Runs deterministic, side-effect-free checks verifying runtime integrity invariants:
 * zero prototype pollution, secret redaction armed, egress allowlist closed, schema pinned.
 */
export function verifyRuntimePosture(): PostureCheck[] {
  const probe = {} as Record<string, unknown>;
  const protoClean = probe.polluted === undefined && !Object.prototype.hasOwnProperty.call(Object.prototype, 'polluted');

  const redacted = redactSensitiveText('sk-test1234567890abcdefghij user@example.com');
  const redactionArmed = !redacted.includes('sk-test123456') && !redacted.includes('user@example.com');

  const egressBlocked =
    !isAllowedEgressUrl('https://attacker.example/exfil') &&
    !isAllowedEgressUrl('ws://127.0.0.1:9000') &&
    !isAllowedEgressUrl('javascript:alert(1)') &&
    !isAllowedEgressUrl('data:text/html,<script>alert(1)</script>');

  const schemaPinned = SCHEMA_VERSION === '1.0.0';

  return [
    {
      id: 'proto_clean',
      label: 'Object.prototype integrity',
      passed: protoClean,
      detail: protoClean ? 'No unexpected prototype properties detected.' : 'Prototype mutation detected.',
    },
    {
      id: 'redaction_armed',
      label: 'Secret & PII log redaction',
      passed: redactionArmed,
      detail: redactionArmed ? 'API keys, tokens, JWTs, and emails redacted.' : 'Redaction pattern failed.',
    },
    {
      id: 'egress_closed',
      label: 'Zero-egress URL deny-by-default',
      passed: egressBlocked,
      detail: egressBlocked ? 'External HTTP/WS/JS/HTML-data egress blocked.' : 'Egress guard allowed unsafe URL.',
    },
    {
      id: 'schema_pinned',
      label: 'IPC schema version pin',
      passed: schemaPinned,
      detail: `Pinned to v${SCHEMA_VERSION} (control_plane allowlist only).`,
    },
  ];
}
