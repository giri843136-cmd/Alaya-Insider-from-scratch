import { buyingGuideCalculationMetrics, buyingNotes, measurementDifference } from '@/lib/buying-notes';
import { canonicalFor } from '@/lib/seo';
import { GET as guideSitemap } from '@/app/sitemap-buying-guides.xml/route';
import { GET as robots } from '@/app/robots.txt/route';
import fs from 'node:fs';
import path from 'node:path';

test('every existing guide has a distinct descriptive metadata title', () => {
  expect(new Set(buyingNotes.map(guide => guide.seoTitle)).size).toBe(buyingNotes.length);
  for (const guide of buyingNotes) {
    expect(guide.seoTitle).toContain('Alaya Insider');
    expect(guide.seoTitle.length).toBeLessThanOrEqual(70);
  }
});

test('the focused guide sitemap emits only existing canonical URLs and preserves the main sitemap', async () => {
  const response = guideSitemap();
  expect(response.status).toBe(200);
  expect(response.headers.get('Content-Type')).toContain('application/xml');
  const xml = await response.text();
  const actual = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
  expect(actual).toEqual(buyingNotes.map(guide => canonicalFor('/buying-guides/' + guide.slug)));
  expect(new Set(actual).size).toBe(actual.length);
  expect(xml).not.toContain('<lastmod>');
  const robotText = await robots().text();
  expect(robotText).toContain('Sitemap: ' + canonicalFor('/sitemap.xml') + '\n');
  expect(robotText).toContain('Sitemap: ' + canonicalFor('/sitemap-buying-guides.xml'));
  expect(robotText).toContain('Disallow: /admin/');
  expect(robotText).toContain('Disallow: /go/');
});

test('guide calculation payload is a known public slug only; no body measurements or personal data', () => {
  expect(buyingGuideCalculationMetrics('sock-size-and-fit')).toEqual({ guide_slug: 'sock-size-and-fit' });
  expect(buyingGuideCalculationMetrics('someone@example.com')).toBeNull();
  expect(buyingGuideCalculationMetrics('bad-slug')).toBeNull();
  expect(measurementDifference('24.5','25')).toBe(0.5);
  expect(measurementDifference('', '25')).toBeNull();
  const source = fs.readFileSync(path.join(process.cwd(),'src/app/(public)/buying-guides/[slug]/Measure.tsx'),'utf8');
  expect(source).toContain("recordShoppingEvent('buying_guide_calculated',data)");
  expect(source).toContain('e.nativeEvent.isTrusted');
  expect(source).toContain('!calculationReported.current');
});

test('buyer-guide route keeps its canonical and offers a consent-based next step even with no shortlist', () => {
  const source = fs.readFileSync(path.join(process.cwd(),'src/app/(public)/buying-guides/[slug]/page.tsx'),'utf8');
  expect(source).toContain('title:g.seoTitle');
  expect(source).toContain('...canonicalMeta(path)');
  expect(source).toContain('{!set &&');
  expect(source).toContain('No curated comparison yet');
  expect(source).toContain("source={'guide-'+g.slug}");
  expect(source).toContain('only after you confirm your email');
});
