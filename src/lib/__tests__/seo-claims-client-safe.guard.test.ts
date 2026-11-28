/**
 * Guard the client-safe split between SEO claim patterns and server metadata.
 *
 * claim-flag.tsx is imported by admin editor UI. Pulling seo.ts into that
 * client graph also pulled its optional Node fs/path lookup into the webpack
 * client build. The shared regex module must remain browser-safe.
 */
import fs from 'fs';
import path from 'path';
import { EXPERIENTIAL_RE as browserExperiential, JUDGMENT_RE as browserJudgment } from '@/lib/seo-claims';
import { EXPERIENTIAL_RE as seoExperiential, JUDGMENT_RE as seoJudgment } from '@/lib/seo';

const read = (file: string) => fs.readFileSync(path.join(process.cwd(), file), 'utf8');

describe('browser-safe SEO claim patterns', () => {
  it('keeps the admin claim banner on the Node-free module', () => {
    const source = read('src/lib/claim-flag.tsx');
    expect(source).toContain("@/lib/seo-claims");
    expect(source).not.toMatch(/from\s+['"]@\/lib\/seo['"]/);
  });

  it('contains no Node built-ins or filesystem dependencies', () => {
    const source = read('src/lib/seo-claims.ts');
    expect(source).not.toMatch(/from\s+['"](?:node:)?(?:fs|path|os|crypto|module)['"]/);
    expect(source).not.toMatch(/require\s*\(/);
  });

  it('preserves the single source of truth and public SEO exports', () => {
    expect(browserExperiential.source).toBe(seoExperiential.source);
    expect(browserExperiential.flags).toBe(seoExperiential.flags);
    expect(browserJudgment.source).toBe(seoJudgment.source);
    expect(browserJudgment.flags).toBe(seoJudgment.flags);
  });
});
