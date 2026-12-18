import fs from 'fs';
import os from 'os';
import path from 'path';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-auto-asst-'));
process.env.DATABASE_PATH = path.join(tmpDir, 'test.db');
process.env.AUTH_SECRET = 'test-secret-value-0123456789abcdef';
process.env.ADMIN_SEED_PASSWORD = 'TestPassword1234!';

import { ensureDbReady } from '@/lib/init';
import getDb, { closeDb } from '@/lib/db';
import {
  listAutomationState,
  runAutomationJob,
  runDueScheduledAutomations,
  setGlobalAutomationPaused,
  toggleAutomationJob,
} from '@/lib/automation-engine';
import {
  applyAssistantAction,
  askBusinessAssistant,
  getBusinessSummary,
  previewAssistantAction,
  rollbackAssistantAction,
} from '@/lib/admin-assistant';

describe('P3 Automation Engine & Grounded Business Assistant', () => {
  beforeAll(() => {
    ensureDbReady();
  });

  afterAll(() => {
    closeDb();
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      /* windows temp cleanup */
    }
  });

  test('seeds built-in automation jobs, toggles enabled state, and honors global pause', async () => {
    const db = getDb();
    const initial = listAutomationState(db);
    expect(initial.jobs.length).toBeGreaterThanOrEqual(8);
    expect(initial.globalPaused).toBe(false);

    expect(toggleAutomationJob(db, 'seo-sitemap-audit', false)).toBe(true);
    expect(listAutomationState(db).jobs.find((j) => j.id === 'seo-sitemap-audit')?.is_enabled).toBe(0);

    setGlobalAutomationPaused(db, true);
    const skipped = await runAutomationJob(db, 'product-accuracy-audit', { triggerType: 'cron' });
    expect(skipped.status).toBe('skipped');
    const duePaused = await runDueScheduledAutomations(db);
    expect(duePaused.paused).toBe(true);
    expect(duePaused.ran).toEqual([]);

    setGlobalAutomationPaused(db, false);
    toggleAutomationJob(db, 'seo-sitemap-audit', true);
  });

  test('retries with backoff and logs authentic failure details without masking errors', async () => {
    const db = getDb();
    let calls = 0;
    const failed = await runAutomationJob(db, 'product-accuracy-audit', {
      triggerType: 'manual',
      runner: () => {
        calls += 1;
        throw new Error('Synthetic provider outage');
      },
    });
    expect(failed.status).toBe('failed');
    expect(calls).toBe(3); // 1 initial + max_retries (2)
    expect(failed.error).toContain('Synthetic provider outage');

    const latestRun = db.prepare('SELECT * FROM automation_runs WHERE id = ?').get(failed.runId) as any;
    expect(latestRun.status).toBe('failed');
    expect(latestRun.attempts).toBe(3);
    expect(latestRun.error_details).toContain('Synthetic provider outage');
  });

  test('blocks duplicate concurrent execution on the same job', async () => {
    const db = getDb();
    db.prepare(`UPDATE automation_jobs SET running_since = ? WHERE id = ?`).run(
      new Date().toISOString(),
      'affiliate-link-validation',
    );
    const dup = await runAutomationJob(db, 'affiliate-link-validation', { triggerType: 'manual' });
    expect(dup.status).toBe('skipped');
    expect(dup.error).toMatch(/already running/i);
    db.prepare(`UPDATE automation_jobs SET running_since = NULL WHERE id = ?`).run('affiliate-link-validation');
  });

  test('assistant diagnoses real catalogue issues and supports preview -> apply -> rollback', async () => {
    const db = getDb();
    // Insert a real published broken product (missing image & missing affiliate link) and an empty collection
    db.prepare(
      `INSERT INTO products (id, name, slug, status, primary_image, category_id, india_active, global_active)
       VALUES ('p-broken-1', 'Broken Test Product', 'broken-test-product', 'published', '', NULL, 1, 1)`,
    ).run();
    db.prepare(
      `INSERT INTO collections (id, name, slug, is_active) VALUES ('col-empty-1', 'Empty Test Collection', 'empty-test-collection', 1)`,
    ).run();

    const summary = getBusinessSummary(db);
    expect(summary.productsNeedingAttention).toBeGreaterThanOrEqual(1);
    expect(summary.emptyCollections).toBeGreaterThanOrEqual(1);

    const brokenReply = askBusinessAssistant(db, 'Which products are broken?');
    expect(brokenReply.items.some((i) => i.id === 'p-broken-1')).toBe(true);

    const colReply = askBusinessAssistant(db, 'Which collections are empty?');
    expect(colReply.items.some((i) => i.id === 'col-empty-1')).toBe(true);

    const preview = previewAssistantAction(db, 'deactivate_empty_collections');
    expect(preview.state).toBe('preview');
    expect(preview.items.some((i) => i.id === 'col-empty-1')).toBe(true);

    const applied = await applyAssistantAction(db, 'deactivate_empty_collections', { id: 'u1', name: 'Owner' });
    expect(applied.state).toBe('applied');
    expect(applied.auditId).toBeTruthy();
    expect((db.prepare('SELECT is_active FROM collections WHERE id = ?').get('col-empty-1') as any).is_active).toBe(0);

    const rolledBack = rollbackAssistantAction(db, applied.auditId!, { id: 'u1', name: 'Owner' });
    expect(rolledBack.state).toBe('rolled_back');
    expect((db.prepare('SELECT is_active FROM collections WHERE id = ?').get('col-empty-1') as any).is_active).toBe(1);
  });
});
