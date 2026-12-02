/**
 * GUTTER ADS (owner, 2026-12-02) — ads in the left and right margins, and
 * nowhere else.
 *
 * The owner's reference is a marketplace with a centred content column and a
 * skyscraper in each margin. This site's shell is deliberately full-bleed (an
 * earlier owner ruling: "no cream gutters down either side"), so the rails are
 * an *opt-in* shell, and the guards below pin the four things that keep that
 * honest:
 *
 *  1. with no slot ids and no preview flag, the public layout renders exactly
 *     the markup it had before — no shell class, no asides, no narrowing;
 *  2. the narrowing only exists at ≥1440px; below that the rails are
 *     display:none, so a phone or a small laptop never loses width to an empty
 *     column;
 *  3. the two units are fixed 160×600 with reserved space, so an ad arriving
 *     late cannot push the page around (no layout shift);
 *  4. the placement is the *only* one — no in-content unit is introduced here,
 *     and the push runs from the bundle (CSP has no 'unsafe-inline').
 */
import fs from 'node:fs';
import path from 'node:path';

const read = (file: string) => fs.readFileSync(path.join(process.cwd(), file), 'utf8');

describe('GUTTER ADS — the shell only exists when an ad can', () => {
  const layout = read('src/app/(public)/layout.tsx');
  const config = read('src/lib/adsense.ts');

  test('the rails are gated on a configured slot or a preview build', () => {
    expect(config).toContain('NEXT_PUBLIC_ADSENSE_SLOT_LEFT');
    expect(config).toContain('NEXT_PUBLIC_ADSENSE_SLOT_RIGHT');
    expect(config).toContain('NEXT_PUBLIC_ADS_RAIL_PREVIEW');
    expect(config).toContain('NEXT_PUBLIC_ADS_SIDE_RAIL');
    expect(config).toContain('export const RAILS_ENABLED = Boolean(');
  });

  test('the public layout renders no rail markup when the gate is off', () => {
    // Every rail surface sits behind `RAILS_ENABLED &&` / a ternary on it.
    expect(layout).toContain("className={RAILS_ENABLED ? 'ad-shell ad-shell--rails' : undefined}");
    expect(layout.match(/RAILS_ENABLED &&/g) || []).toHaveLength(2);
  });

  test('both margins get one rail, and the content sits between them', () => {
    const left = layout.indexOf('side="left"');
    const main = layout.indexOf('className="ad-main"');
    const right = layout.indexOf('side="right"');
    expect(left).toBeGreaterThan(-1);
    expect(left).toBeLessThan(main);
    expect(main).toBeLessThan(right);
  });

  test('ads stay out of the content column', () => {
    // The only ad surfaces on a public page are the two rails; nothing inside
    // <main> may mount an ad unit.
    expect(layout).not.toMatch(/<main[^>]*>[\s\S]*?adsbygoogle[\s\S]*?<\/main>/);
  });
});

describe('GUTTER ADS — geometry', () => {
  const css = read('src/app/globals.css');

  test('the rails exist only from 1440px, and are hidden below it', () => {
    expect(css).toContain('@media (min-width: 1440px)');
    expect(css).toContain('.ad-rail { display: none; }');
    expect(css).toContain('.ad-shell--rails .ad-rail { display: block; }');
  });

  test('a 160-wide unit is reserved in a 172px column, content capped at 1200', () => {
    expect(css).toContain('grid-template-columns: 172px minmax(0, 1200px) 172px');
    expect(css).toMatch(/\.ad-rail__unit,[\s\S]{0,120}width: 160px;/);
    expect(css).toMatch(/\.ad-rail__unit,[\s\S]{0,140}height: 600px;/);
  });

  test('the rail rides with the reader instead of holding the page open', () => {
    expect(css).toMatch(/\.ad-rail__sticky \{[\s\S]{0,120}position: sticky;/);
  });
});

describe('GUTTER ADS — the unit itself', () => {
  const rail = read('src/components/public/AdRail.tsx');

  test('a real unit is a 160×600 ins with the ad client and slot', () => {
    expect(rail).toContain('className="adsbygoogle ad-rail__unit"');
    expect(rail).toContain('data-ad-client={client}');
    expect(rail).toContain('data-ad-slot={slot}');
    expect(rail).toContain('const WIDTH = 160;');
    expect(rail).toContain('const HEIGHT = 600;');
  });

  test('the push runs from the bundle, not from inline script', () => {
    expect(rail).toContain('window.adsbygoogle.push({})');
    expect(rail).not.toContain('dangerouslySetInnerHTML');
    expect(rail).toContain("'use client'");
  });

  test('an unconfigured slot renders nothing at all', () => {
    expect(rail).toContain('const hasContent = Boolean(slot) || preview;');
    expect(rail).toContain('preview ?');
  });
});
