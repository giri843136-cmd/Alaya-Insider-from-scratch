import fs from 'fs';
import path from 'path';
import { isCertainlyMissing, classifyPublicResource } from '@/lib/public-404';

it('the Google verification file is treated as a FILE, never a dead page slug', () => {
  const p = '/google93dc077b38847e3d.html';
  // A single segment with a dot is Next's business — the 404 guard steps aside.
  expect(classifyPublicResource(p)).toBeNull();
  // Even with a DB that knows nothing, it is never declared missing.
  expect(isCertainlyMissing(p, () => false)).toBeNull();
});

it('the file exists in public/ with the exact verification body', () => {
  const f = path.join(process.cwd(), 'public/google93dc077b38847e3d.html');
  expect(fs.existsSync(f)).toBe(true);
  expect(fs.readFileSync(f, 'utf8').trim()).toBe(
    'google-site-verification: google93dc077b38847e3d.html',
  );
});
