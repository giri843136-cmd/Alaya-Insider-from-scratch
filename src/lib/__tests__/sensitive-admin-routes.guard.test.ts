import fs from 'node:fs';
import path from 'node:path';

const read = (file: string) => fs.readFileSync(path.join(process.cwd(), file), 'utf8');

describe('sensitive administrative data requires privileged authorization', () => {
  it.each([
    'src/app/api/contact/route.ts',
    'src/app/api/newsletter/route.ts',
    'src/app/api/media/route.ts',
    'src/app/api/system-health/route.ts',
    'src/app/api/admin/backup/route.ts',
    'src/app/api/newsletter/export/route.ts',
  ])('%s enforces the privileged permission at the API boundary', (file) => {
    expect(read(file)).toContain("!user || !user.permissions.all");
  });

  it('bounds newsletter listing pagination', () => {
    const source = read('src/app/api/newsletter/route.ts');
    expect(source).toContain('Math.min(200, Math.max(1, requestedLimit))');
  });

  it('escapes customer-controlled CSV cells and prevents spreadsheet formulas', () => {
    const source = read('src/app/api/newsletter/export/route.ts');
    expect(source).toContain('/^\\s*[=+@-]/');
    expect(source).toContain(`replace(/"/g`);
    expect(source).toContain(`'""'`);
    expect(source).toContain("'Cache-Control': 'no-store'");
  });
});
