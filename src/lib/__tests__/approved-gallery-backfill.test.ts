import Database from 'better-sqlite3';
import targets from '@/lib/approved-gallery-backfill.json';

const h: { db: Database.Database | null; backup: jest.Mock; verification: jest.Mock; intake: jest.Mock; invalidate: jest.Mock } = {
  db: null, backup: jest.fn(), verification: jest.fn(), intake: jest.fn(), invalidate: jest.fn(),
};
jest.mock('@/lib/db', () => ({ __esModule: true, default: () => h.db }));
jest.mock('@/lib/offsite-backup', () => ({ runOffsiteBackupNow: (...args: unknown[]) => h.backup(...args) }));
jest.mock('@/lib/backup-verify', () => ({ verificationStatus: () => h.verification() }));
jest.mock('@/lib/image-intake', () => ({ intakeImages: (...args: unknown[]) => h.intake(...args) }));
jest.mock('@/lib/revalidate', () => ({ invalidateContent: (...args: unknown[]) => h.invalidate(...args) }));
import { planGalleryRepair, runApprovedGalleryBackfill } from '@/lib/approved-gallery-backfill';

const t = targets[0];
const local = (id: string) => `/api/uploads/drive-${id}.webp`;
const row = () => ({ id: 'p1', slug: t.slug, primary_image: local(t.primaryId), gallery_images: JSON.stringify([local(t.existingId)]) });
const oldEnv = process.env.NODE_ENV;

beforeEach(() => {
  h.db = new Database(':memory:');
  h.db.exec(`CREATE TABLE products (id TEXT PRIMARY KEY, slug TEXT, primary_image TEXT, gallery_images TEXT, deleted_at TEXT, updated_at TEXT);
    CREATE TABLE site_settings (key TEXT PRIMARY KEY, value TEXT, group_name TEXT);`);
  const r = row();
  h.db.prepare('INSERT INTO products (id, slug, primary_image, gallery_images) VALUES (?, ?, ?, ?)').run(r.id, r.slug, r.primary_image, r.gallery_images);
  h.backup.mockReset().mockResolvedValue({ ok: true, manifest: 'backup' });
  h.verification.mockReset().mockReturnValue({ verified: true, backup: 'backup' });
  h.intake.mockReset().mockResolvedValue({ byId: { [t.missingId]: local(t.missingId) } });
  h.invalidate.mockReset();
  Object.assign(process.env, { NODE_ENV: 'production', DB_BACKEND: 'sqlite' });
});
afterEach(() => { h.db?.close(); h.db = null; Object.assign(process.env, { NODE_ENV: oldEnv }); delete process.env.DB_BACKEND; });

test('only the exact original gallery is eligible', () => {
  expect(planGalleryRepair(row(), t)).not.toBeNull();
  expect(planGalleryRepair({ ...row(), primary_image: '/api/uploads/edited.webp' }, t)).toBeNull();
  expect(planGalleryRepair({ ...row(), gallery_images: JSON.stringify([local(t.existingId), '/api/uploads/edited.webp']) }, t)).toBeNull();
  expect(planGalleryRepair({ ...row(), slug: 'another-product' }, t)).toBeNull();
});

test('a verified backup precedes one append; rerunning leaves the repaired gallery untouched', async () => {
  await runApprovedGalleryBackfill();
  const stored = () => h.db!.prepare('SELECT gallery_images FROM products WHERE id = ?').get('p1') as {gallery_images: string};
  expect(JSON.parse(stored().gallery_images)).toEqual([local(t.existingId), local(t.missingId)]);
  expect(h.backup).toHaveBeenCalledTimes(1);
  expect(h.intake).toHaveBeenCalledTimes(1);
  expect(h.invalidate).toHaveBeenCalledWith('product');
  await runApprovedGalleryBackfill();
  expect(h.backup).toHaveBeenCalledTimes(1);
});

test('unverified backup and failed intake never alter a product', async () => {
  h.verification.mockReturnValue({ verified: false, backup: null });
  await runApprovedGalleryBackfill();
  expect(h.intake).not.toHaveBeenCalled();
  expect((h.db!.prepare('SELECT gallery_images FROM products WHERE id = ?').get('p1') as any).gallery_images).toBe(row().gallery_images);
  h.verification.mockReturnValue({ verified: true, backup: 'backup' });
  h.intake.mockResolvedValue({ byId: {} });
  await runApprovedGalleryBackfill();
  expect((h.db!.prepare('SELECT gallery_images FROM products WHERE id = ?').get('p1') as any).gallery_images).toBe(row().gallery_images);
});

test('a concurrent edit wins over the repair', async () => {
  h.intake.mockImplementation(async () => {
    h.db!.prepare('UPDATE products SET gallery_images = ? WHERE id = ?').run(JSON.stringify(['/api/uploads/edited.webp']), 'p1');
    return { byId: { [t.missingId]: local(t.missingId) } };
  });
  await runApprovedGalleryBackfill();
  expect(JSON.parse((h.db!.prepare('SELECT gallery_images FROM products WHERE id = ?').get('p1') as any).gallery_images)).toEqual(['/api/uploads/edited.webp']);
  expect(h.invalidate).not.toHaveBeenCalled();
});
