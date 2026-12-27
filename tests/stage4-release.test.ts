/**
 * Reproducible Stage 4 Release Gate Verification Suite for mad studio.
 * Validates hardened capacitor.config.json, production CSP in public/_headers,
 * runtime self-integrity posture, and end-to-end atomic persistence + export safety.
 * Run with: npx tsx tests/stage4-release.test.ts
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { AtomicLocalVault, MemoryStorageAdapter } from '../src/core/atomicStore';
import { createSeedVaultPayload } from '../src/core/fixtures';
import { verifyRuntimePosture } from '../src/core/runtimeHardening';
import { SCHEMA_VERSION, validateIpcRequest } from '../src/core/schemas';
import { isAllowedEgressUrl } from '../src/core/securityGate';
import { buildTechPackPdfBytes, buildTechPackXlsxBytes } from '../src/core/techPackExport';
import { inspectZipCentralDirectory } from '../src/core/mediaParsers';

async function runTests(): Promise<void> {
  let passed = 0;
  const check = async (name: string, fn: () => void | Promise<void>) => {
    await fn();
    passed += 1;
    console.log(`PASS  ${name}`);
  };

  await check('runtime posture checks pass (prototype clean, redaction, egress, schema pin)', () => {
    const checks = verifyRuntimePosture();
    assert.equal(checks.length, 4);
    for (const c of checks) {
      assert.equal(c.passed, true, `${c.id} failed: ${c.detail}`);
    }
  });

  await check('blocks all unsafe egress schemes (http, https, ws, wss, ftp, js, data:html)', () => {
    const bad = [
      'http://example.com',
      'https://attacker.example/leak',
      'ws://localhost:8080',
      'wss://remote.example/ws',
      'ftp://files.example/data',
      'javascript:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      '//cdn.example/evil.js',
    ];
    for (const u of bad) {
      assert.equal(isAllowedEgressUrl(u), false, `Should have blocked ${u}`);
    }
  });

  await check('rejects data_plane origin and unapproved exports at IPC gate', () => {
    assert.throws(() =>
      validateIpcRequest({
        schemaVersion: SCHEMA_VERSION,
        requestId: 'req_gate_1',
        idempotencyKey: 'idem_gate_1',
        action: 'VAULT_EXPORT_BUNDLE',
        origin: 'data_plane',
        issuedAt: new Date().toISOString(),
        humanApproved: true,
        payload: {},
      })
    );
    assert.throws(() =>
      validateIpcRequest({
        schemaVersion: SCHEMA_VERSION,
        requestId: 'req_gate_2',
        idempotencyKey: 'idem_gate_2',
        action: 'VAULT_EXPORT_BUNDLE',
        origin: 'control_plane',
        issuedAt: new Date().toISOString(),
        humanApproved: false,
        payload: {},
      })
    );
  });

  await check('verifies hardened capacitor.config.json offline posture', () => {
    const cfgPath = path.resolve(process.cwd(), 'capacitor.config.json');
    const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    assert.equal(cfg.server.cleartext, false);
    assert.deepEqual(cfg.server.allowNavigation, []);
    assert.equal(cfg.android.allowMixedContent, false);
    assert.equal(cfg.android.webContentsDebuggingEnabled, false);
  });

  await check('verifies strict production CSP in public/_headers (no unsafe-eval)', () => {
    const headersPath = path.resolve(process.cwd(), 'public/_headers');
    const content = fs.readFileSync(headersPath, 'utf8');
    assert.ok(content.includes("default-src 'self'"));
    assert.ok(content.includes("script-src 'self';"));
    assert.ok(content.includes("connect-src 'self'"));
    assert.ok(content.includes("object-src 'none'"));
    assert.ok(content.includes("frame-ancestors 'none'"));
    assert.equal(content.includes('unsafe-eval'), false);
    assert.ok(content.includes('X-Content-Type-Options: nosniff'));
    assert.ok(content.includes('Referrer-Policy: no-referrer'));
  });

  await check('verifies end-to-end atomic vault recovery + PDF/XLSX export integrity', async () => {
    const vault = new AtomicLocalVault(new MemoryStorageAdapter());
    const seed = createSeedVaultPayload();
    seed.techPack.primaryFabric = 'Heavyweight Washed Linen (320 gsm)';
    await vault.commitAtomic(seed);
    await vault.createSnapshot(seed, 'Release Baseline', 'manual');

    vault.corruptActiveSlotForTest();
    const rec = await vault.recoverOnBoot(createSeedVaultPayload);
    assert.equal(rec.recoveredFromSnapshot, true);
    assert.equal(rec.payload.techPack.primaryFabric, 'Heavyweight Washed Linen (320 gsm)');

    const pdf = buildTechPackPdfBytes(rec.payload.techPack, 'cm');
    assert.ok(new TextDecoder('latin1').decode(pdf).includes('Heavyweight Washed Linen'));

    const xlsx = buildTechPackXlsxBytes(rec.payload.techPack, 'in');
    const zipReport = inspectZipCentralDirectory(xlsx);
    assert.equal(zipReport.ok, true);
    assert.equal(zipReport.entries.some((e) => /vbaproject/i.test(e.name)), false);
  });

  console.log(`\nStage 4 release gate complete: ${passed}/${passed} checks passed.`);
}

runTests().catch((err) => {
  console.error('STAGE 4 RELEASE GATE FAILED:', err);
  process.exit(1);
});
