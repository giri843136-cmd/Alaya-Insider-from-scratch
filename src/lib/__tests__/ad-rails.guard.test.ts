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

describe('GUTTER ADS — explicit activation and layout',()=>{
  const {resolveAdSettings,validateAdSettings,adPolicyUpdated}=require('@/lib/adsense');
  const manual={adsense_mode:'manual_rails',adsense_left_slot:'1234567890',adsense_right_slot:'9876543210',adsense_policy_ready:'1'};
  test('default is verification only, regardless of pre-set slot IDs',()=>{
    expect(resolveAdSettings({},false,false).active).toBe(false);
    expect(resolveAdSettings({...manual,adsense_mode:'verification'},true,false).active).toBe(false);
    expect(resolveAdSettings(manual,false,false).active).toBe(false);
    expect(resolveAdSettings({...manual,adsense_policy_ready:'0'},true,false).active).toBe(false);
    expect(resolveAdSettings(manual,true,true).active).toBe(false);
    expect(resolveAdSettings(manual,true,false).active).toBe(true);
  });
  test('a site declaring no advertising cookies cannot enable the rails',()=>{
    const old=[{slug:'privacy-policy',content:'We set no advertising or cross-site tracking cookies for anyone.'},{slug:'cookie-policy',content:'Advertising and consent.'}];
    expect(adPolicyUpdated(old)).toBe(false);
    expect(validateAdSettings(manual,false)).toContain('privacy and cookie policies');
    expect(validateAdSettings({...manual,adsense_left_slot:'bad<script>'},true)).toContain('numeric');
    expect(validateAdSettings({...manual,adsense_left_slot:manual.adsense_right_slot},true)).toContain('different');
    expect(validateAdSettings({...manual,adsense_policy_ready:'0'},true)).toContain('Confirm');
    expect(validateAdSettings(manual,true)).toBeNull();
    expect(adPolicyUpdated([{slug:'privacy-policy',content:'Advertising and consent'},{slug:'cookie-policy',content:'Advertising and consent'}])).toBe(true);
  });
  test('the two margins surround content, and no ad is mounted inside main',()=>{
    const shell=read('src/components/public/AdRailShell.tsx');
    expect(shell).toContain("className={rails?'ad-shell ad-shell--rails':undefined}");
    expect(shell.indexOf('side="left"')).toBeLessThan(shell.indexOf('className="ad-main"'));
    expect(shell.indexOf('className="ad-main"')).toBeLessThan(shell.indexOf('side="right"'));
    expect(shell).toContain('eligible&&config.active&&wide&&!config.preview');
    expect(read('src/app/(public)/layout.tsx')).not.toMatch(/<main[^>]*>[\s\S]*?adsbygoogle[\s\S]*?<\/main>/);
  });
  test('no hidden ad push, no auto refresh, no preview ad request',()=>{
    const rail=read('src/components/public/AdRail.tsx');
    expect(rail).toContain('if(!canRequest||!slot||preview||pushed.current)return');
    expect(rail).toContain('window.adsbygoogle.push({})');
    expect(rail).toContain('className="adsbygoogle ad-rail__unit"');
    expect(rail).toContain('data-ad-client={client}');
    expect(rail).toContain('data-ad-slot={slot}');
    expect(rail).toContain('const WIDTH = 160;');
    expect(rail).toContain('const HEIGHT = 600;');
    expect(rail).not.toContain('dangerouslySetInnerHTML');
    expect(rail).toContain('if(!slot&&!preview)return null');
    expect(rail).toContain('Advertisements');
  });
});
describe('GUTTER ADS — responsive geometry',()=>{
  const css=read('src/app/globals.css');
  test('width and height protect narrow/short screens, fixed reservation avoids shift',()=>{
    expect(css).toContain('@media (min-width: 1440px) and (min-height: 760px)');
    expect(css).toContain('.ad-rail { display: none; }');
    expect(css).toContain('.ad-shell--rails .ad-rail { display: block; }');
    expect(css).toContain('grid-template-columns: 172px minmax(0, 1200px) 172px');
    expect(css).toMatch(/\.ad-rail__unit,[\s\S]{0,120}width: 160px;/);
    expect(css).toMatch(/\.ad-rail__unit,[\s\S]{0,140}height: 600px;/);
    expect(css).toMatch(/\.ad-rail__sticky \{[\s\S]{0,120}position: sticky;/);
  });
});
