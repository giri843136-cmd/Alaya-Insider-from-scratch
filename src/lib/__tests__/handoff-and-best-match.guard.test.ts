/**
 * GUARD — the outbound handoff notice and the "closest match" badge must not
 * claim more than the system knows.
 *
 * Both are places where a plausible-sounding sentence is easy to write and
 * impossible to justify:
 *
 *   - The handoff notice names a marketplace. If it names the forwarding
 *     network (rzekl.com) instead of the shop (chicme.com), the shopper finds
 *     out one page later that we lied. Naming must come from the same resolver
 *     the buy panel uses, which unwraps the hop.
 *   - "Nice find!" / "Great choice!" congratulate a choice the shopper has not
 *     made and we have not verified. Nothing at click time knows whether the
 *     item is in stock, cheap, or right.
 *   - A similarity ranking is a distance in an embedding space. The UI is
 *     forbidden from printing it as a percentage or a confidence, and the badge
 *     must say only what is true: it ranked first.
 */
import fs from 'node:fs';
import path from 'node:path';

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), 'utf8');
const code = (p: string) =>
  read(p).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

const NOTICE = 'src/components/public/HandoffNotice.tsx';
const CARD = 'src/components/public/ProductCard.tsx';
const DISCOVER = 'src/app/(public)/discover/DiscoverClient.tsx';
const DEST = 'src/components/public/DestinationSelector.tsx';

describe('outbound handoff notice', () => {
  it('names the marketplace the shopper actually lands on', () => {
    const notice = code(NOTICE);
    // The name arrives as a prop resolved by resolveDestination (hop-unwrapped).
    expect(/store: string/.test(notice) ? '' : 'the notice does not take a resolved store name').toBe('');
    const dest = code(DEST);
    expect(
      /<HandoffNotice[\s\S]{0,200}?store=\{handoff\.store\}/.test(dest)
        ? ''
        : 'the notice is not fed the resolved store, so it can name the wrong shop',
    ).toBe('');
  });

  it('says a hop is happening instead of pretending the destination is direct', () => {
    const notice = code(NOTICE);
    expect(/viaHop/.test(notice) ? '' : 'the notice cannot distinguish a forwarded link').toBe('');
    expect(
      /through a partner link/.test(read(NOTICE)) ? '' : 'a forwarded link is described as if it were direct',
    ).toBe('');
  });

  it('does not congratulate the shopper or promise anything about the deal', () => {
    // Comments may discuss the rejected wording; the rendered copy may not use it.
    const copy = code(NOTICE);
    const banned = [/nice find/i, /great choice/i, /happy shopping/i, /you(?:'| a)re going to love/i, /enjoy/i];
    const offenders = banned.filter((re) => re.test(copy)).map(String);
    expect(offenders.length === 0 ? '' : `handoff copy congratulates the shopper: ${offenders.join(', ')}`).toBe('');
    // And no promise about price, stock, delivery or returns.
    const promises = [/in stock/i, /free delivery/i, /best price/i, /cheapest/i, /guaranteed/i];
    const claims = promises.filter((re) => re.test(copy)).map(String);
    expect(claims.length === 0 ? '' : `handoff copy promises something unknown: ${claims.join(', ')}`).toBe('');
  });

  it('states plainly who sets the price, stock and returns', () => {
    const notice = code(NOTICE);
    expect(
      /price, stock and returns are set by/i.test(notice)
        ? ''
        : 'the notice does not say the retailer — not Alaya — sets price, stock and returns',
    ).toBe('');
  });

  it('is announced politely, not as an error', () => {
    const notice = code(NOTICE);
    expect(/role="status"/.test(notice) ? '' : 'the handoff should be role="status"').toBe('');
    expect(/role="alert"/.test(notice) ? 'the handoff is announced as an error' : '').toBe('');
  });
});

describe('closest-match badge', () => {
  it('marks only the first discovery result', () => {
    const discover = code(DISCOVER);
    expect(
      /bestMatch=\{i === 0\}/.test(discover) ? '' : 'the best-match badge is not bound to the first result',
    ).toBe('');
  });

  it('does not print a similarity score, percentage or confidence', () => {
    const card = code(CARD);
    const discover = code(DISCOVER);
    // The badge text itself must not be a number.
    const badge = /bestMatch && \(([\s\S]{0,400}?)<\/span>/.exec(card)?.[1] ?? '';
    expect(badge.length > 0 ? '' : 'could not locate the badge markup').toBe('');
    expect(/\d+\s*%/.test(badge) ? 'the badge prints a percentage' : '').toBe('');
    expect(/confidence|accuracy|score/i.test(badge) ? 'the badge claims a confidence or score' : '').toBe('');
    // Discovery must not surface similarity even though the API omits it.
    // Naming the ranking method in prose is honest; printing its VALUE is not.
    // Look for a similarity used as data: a variable/interpolation or a number.
    // "semantic similarity to your image" is honest prose and must stay
    // allowed. What must never appear is the number: a similarity read from a
    // product/result field and printed, or scaled into a percentage.
    const rendered = code(DISCOVER);
    const asData = [
      /\.similarity\b/,                       // a similarity field off an object
      /similarity\s*\*\s*100/,                // scaled into a percentage
      /score\s*[%:]/,                          // a score printed with a unit
      /Math\.round\([^)]*similar/i,            // rounded for display
    ];
    const hits = asData.filter((re) => re.test(rendered)).map(String);
    expect(hits.length === 0 ? '' : `discovery renders a similarity value: ${hits.join(', ')}`).toBe('');
    void discover;
  });

  it('says what the ranking actually is, and what it is not', () => {
    const copy = read(DISCOVER);
    expect(
      /not by\s+price, popularity or stock/i.test(copy)
        ? ''
        : 'discovery does not tell the shopper the ranking is not popularity or price',
    ).toBe('');
    expect(
      /simply the closest of the ones we found/i.test(copy)
        ? ''
        : 'the badge is not explained as "closest of what we found"',
    ).toBe('');
  });
});
