import fs from 'node:fs';
import path from 'node:path';

const read = (file: string) => fs.readFileSync(path.join(process.cwd(), file), 'utf8');

describe('system health catalogue checks stay bounded and label samples honestly', () => {
  it('selects an evenly spaced maximum of 400 image-bearing product rows', () => {
    const source = read('src/app/api/system-health/route.ts');
    expect(source).toContain('const IMAGE_SAMPLE_SIZE = 400');
    expect(source).toContain('Math.ceil(imageRowCount / IMAGE_SAMPLE_SIZE)');
    expect(source).toContain('ROW_NUMBER() OVER (ORDER BY slug) AS rn');
    expect(source).toContain('WHERE (rn - 1) % ? = 0');
    expect(source).toContain('LIMIT ?');
    expect(source).toContain('.all(imageStep, IMAGE_SAMPLE_SIZE)');
    expect(source).not.toContain('SELECT slug, primary_image, gallery_images FROM products WHERE deleted_at IS NULL');
  });

  it('returns explicit sample metadata instead of implying an exhaustive scan', () => {
    const source = read('src/app/api/system-health/route.ts');
    expect(source).toContain('sampled: imagesSampled');
    expect(source).toContain('sampleSize: imageRows.length');
    expect(source).toContain('productsConsidered: imageRowCount');
  });

  it('shows sampled and exhaustive outcomes differently in the admin UI', () => {
    const source = read('src/app/admin/system-health/page.tsx');
    expect(source).toContain('This is a sample, not a full catalogue scan.');
    expect(source).toContain('Sampled {h.images?.sampleSize ?? 0} of {h.images?.productsConsidered ?? 0}');
    expect(source).toContain('All <span className="text-gray-700">{h.images?.checked ?? 0}</span> file references resolve');
    expect(source).toContain('href="/api/version?full=1"');
  });
});
