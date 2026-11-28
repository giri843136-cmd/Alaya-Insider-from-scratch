import fs from 'node:fs';
import path from 'node:path';

describe('persistent media route wiring', () => {
  it('serves and deletes files from the deployment-persistent media directory', () => {
    const upload = fs.readFileSync(path.join(process.cwd(), 'src/app/api/upload/route.ts'), 'utf8');
    const serve = fs.readFileSync(path.join(process.cwd(), 'src/app/api/uploads/[filename]/route.ts'), 'utf8');
    const remove = fs.readFileSync(path.join(process.cwd(), 'src/app/api/media/route.ts'), 'utf8');
    const health = fs.readFileSync(path.join(process.cwd(), 'src/app/api/system-health/route.ts'), 'utf8');

    expect(upload).toContain('ensureMediaStorage().dir');
    expect(serve).toContain('ensureMediaStorage().dir');
    expect(remove).toContain('ensureMediaStorage().dir');
    expect(remove).toContain('lstatSync(filePath).isSymbolicLink()');
    expect(health).toContain('resolveMediaStorage()');
    expect(health).toContain('persistent: mediaStoragePersistent');
  });
});
