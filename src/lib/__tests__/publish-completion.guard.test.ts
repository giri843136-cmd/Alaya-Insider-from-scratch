import fs from 'node:fs';
import path from 'node:path';
import { EXPERIENTIAL_RE, JUDGMENT_RE } from '@/lib/seo-claims';

/**
 * The publish-completion pass is what turns "importable" into "publishable".
 *
 * Owner, 2026-12-11: "make sure its completed everything to publish". The gate
 * (validateProductPublish) refuses a row without why_we_recommend, and refuses
 * copy carrying a claim without a recorded test basis. Both are decided by the
 * code under test here, so this guards the two ways that can go wrong:
 *
 *  1. the pass writes a claim word into copy whose basis is deliberately empty;
 *  2. the pass "solves" that by INVENTING a test basis — the dishonest option,
 *     which would claim we tested 56,769 products we never touched.
 */
const ROOT = path.resolve(__dirname, '../../..');
const SCRIPT = path.join(ROOT, 'scripts/complete-for-publish.py');

function read(): string {
  return fs.readFileSync(SCRIPT, 'utf8');
}

describe('publish completion', () => {
  it('exists and fills the field the gate demands', () => {
    const src = read();
    expect(fs.existsSync(SCRIPT)).toBe(true);
    expect(src).toMatch(/why_we_recommend/);
  });

  it('never invents a test basis, and says why in the file', () => {
    const src = read();
    // The basis fields are blanked on purpose: no sample, no hands-on use.
    expect(src).toMatch(/"test_period", "reviewer_name", "reviewer_date"/);
    expect(src).toMatch(/test_period"\]\s*=\s*""|row\[field\] = ""/);
    // The reasoning must live beside the decision, so a later edit knows why.
    expect(src).toMatch(/fake the basis|never a claim|NOT DONE/i);
  });

  it('strips the claim families the gate strips', () => {
    const src = read();
    // Every claim family has a counterpart regex in the script; if the site adds
    // one, this test still passes, but a MISSING family here fails at publish
    // time and the whole-feed gate run in the release notes catches it.
    expect(src).toMatch(/EXPERIENTIAL\s*=/);
    expect(src).toMatch(/JUDGMENT\s*=/);
    expect(src).toMatch(/SUPERLATIVE\s*=/);
    // "top-notch" and "top rated" are claims; "a pyjama top" is a garment.
    expect(src).toMatch(/top\[-\\s\]/);
  });

  it('keeps the copy free of the site\'s own claim patterns', () => {
    // A sample of the strings the script generates must not trip the real
    // patterns, or every row would be refused at publish.
    const samples = [
      'Listed by Libas on Tata CLiQ in Occasion & Tailored Style in green at ₹2,309 through the campaign link.',
      'We have not handled it and we publish no comparison against other products.',
      'A catalogue entry published from the merchant\'s own listing.',
      'Published from the supplier\'s own product listing, captured from the vCommission campaign feed.',
      'Check the size chart and the seller\'s return window on Tata CLiQ before ordering.',
      'Brand is named and traceable (Libas)',
    ];
    for (const s of samples) {
      expect(EXPERIENTIAL_RE.test(s)).toBe(false);
      expect(JUDGMENT_RE.test(s)).toBe(false);
    }
  });
});
