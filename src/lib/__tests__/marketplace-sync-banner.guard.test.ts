/**
 * GUARD — the sync page must never read as "working" while its own table says 0.
 *
 * Found on the live site (2026-12-10): the Sources table read `Tracked: 0` for
 * both ajio and amazon, and the amber "nothing to sync" banner was ABSENT. Those
 * two facts cannot both come from the same correct payload, and the owner's
 * conclusion was the reasonable one — "it is not showing any data".
 *
 * The banner keyed off `scheduler.willDoWork`, a field computed per request. The
 * table keys off `sources[].tracked`. Rather than trust that the two always
 * agree, the page now derives `idle` from the table the operator can see, so the
 * banner cannot contradict the numbers beside it. This test pins that decision
 * to the source, because a stale or mixed payload is exactly the condition under
 * which the old flag silently lied.
 */
import fs from 'node:fs';
import path from 'node:path';

const PAGE = fs.readFileSync(
  path.join(process.cwd(), 'src', 'app', 'admin', 'marketplace-sync', 'page.tsx'),
  'utf8',
);

describe('the idle banner is derived from the visible table', () => {
  it('computes trackedRows by summing sources[].tracked', () => {
    expect(PAGE).toMatch(/data\?\.sources\?\.reduce/);
    expect(PAGE).toMatch(/Number\(s\.tracked\)/);
  });

  it('renders the banner from that derived flag, not the scheduler payload', () => {
    expect(PAGE).toMatch(/\{idle && \(/);
    expect(PAGE).not.toMatch(/data\?\.scheduler\?\.willDoWork === false && \(/);
  });

  it('keeps the scheduler flag only as a fallback when sources are missing', () => {
    expect(PAGE).toMatch(/sources\?\.length \? trackedRows === 0 : data\.scheduler\?\.willDoWork === false/);
  });

  it('states the tracked count from the same derivation the table shows', () => {
    // The sentence used to print `scheduler.trackedRows`, a second independent
    // number. One page, one count.
    expect(PAGE).not.toMatch(/data\.scheduler\.trackedRows \?\? 0\} products are linked/);
    expect(PAGE).toMatch(/\{trackedRows\}<\/strong> products are linked/);
  });
});
