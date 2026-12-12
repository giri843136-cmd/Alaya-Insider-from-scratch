import fs from 'node:fs';
import path from 'node:path';

describe('persistent media route wiring', () => {
  it('serves and deletes files from the deployment-persistent media directory', () => {
    const upload = fs.readFileSync(path.join(process.cwd(), 'src/app/api/upload/route.ts'), 'utf8');
    const serve = fs.readFileSync(path.join(process.cwd(), 'src/app/api/uploads/[filename]/route.ts'), 'utf8');
    const remove = fs.readFileSync(path.join(process.cwd(), 'src/app/api/media/route.ts'), 'utf8');
    const health = fs.readFileSync(path.join(process.cwd(), 'src/app/api/system-health/route.ts'), 'utf8');
    // The serving decision moved into its own module (owner, 2026-11-30: the
    // route, the health panel and the guard must not be able to disagree about
    // whether an image is servable). The ROUTE must still delegate to it, and
    // THAT module must still read the deployment-persistent directory.
    const serveLib = fs.readFileSync(path.join(process.cwd(), 'src/lib/media-serve.ts'), 'utf8');

    expect(upload).toContain('ensureMediaStorage().dir');
    expect(serve).toContain('openServedMedia');
    expect(serveLib).toContain('ensureMediaStorage().dir');
    expect(remove).toContain('ensureMediaStorage().dir');
    expect(remove).toContain('lstatSync(filePath).isSymbolicLink()');
    expect(health).toContain('resolveMediaStorage()');
    expect(health).toContain('persistent: mediaStoragePersistent');
  });
});
