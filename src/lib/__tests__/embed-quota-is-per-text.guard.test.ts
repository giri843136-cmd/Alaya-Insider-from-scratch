/**
 * THE EMBEDDING QUOTA IS COUNTED PER TEXT, NOT PER REQUEST.
 *
 * This is the actual reason the index could never finish, and it survived seven
 * rounds of fixes because it looks like a transient throttle.
 *
 * Google's quota metric for embeddings is `embed_content_free_tier_requests`, and
 * `batchEmbedContents` spends ONE unit per text in the batch. So a single 100-item
 * call consumes the entire free tier's minute (100 RPM) in one round trip — the
 * next call is refused. Batching saves round trips; it buys no extra texts.
 *
 * Observed on production: 420,000 rows examined, 2,100 missing found, ZERO stored,
 * and the refusal was reported as "throttled: 0" because the counter was dropped.
 *
 * At ~1,000 requests/day, 57,000 products cannot be indexed on a free key at all.
 * No amount of retrying changes that, so the code has to say it rather than loop.
 */
import fs from 'node:fs';
import path from 'node:path';

const REPO = path.join(__dirname, '..', '..', '..');
const read = (rel: string) => fs.readFileSync(path.join(REPO, rel), 'utf8');

const provider = () => read('src/lib/discovery/provider.ts');

describe('embedding requests are paced the way the quota counts them', () => {
  it('a batch can never exceed one minute of the allowance', () => {
    const src = provider();
    // Pacing in texts is pointless if a single batch is larger than the budget.
    expect(src).toMatch(/const PACED_BATCH = Math\.min\(GEMINI_BATCH_MAX, EMBED_RPM\)/);
    expect(src).toMatch(/EMBED_RPM = 100/);
    // And the batches must actually be built at the paced size.
    expect(src).toMatch(/i \+= PACED_BATCH/);
  });

  it('paces against a rolling minute, counting texts', () => {
    const src = provider();
    expect(src).toMatch(/spentInWindow \+= texts/);
    expect(src).toMatch(/60_000/);
    // The window must be spent in TEXTS, not in calls — that is the whole bug.
    expect(src).toMatch(/await pace\(items\.length\)/);
  });

  it('THE WINDOW SURVIVES THE CALL — a per-call reset still overran', () => {
    const src = provider();
    // Local state meant every invocation believed it had the full minute. The
    // backfill calls this once per slice, so the limit was applied per call and the
    // second slice of every run still blew through it: production showed 1,700 rows
    // found and 1,700 refused.
    expect(src).toMatch(/const paceState:/);
    expect(src).toMatch(/paceState\.spent = spentInWindow/);
    // Keyed, so two different keys cannot starve each other.
    expect(src).toMatch(/paceState\.keyId !== keyId/);
  });

  it("WAITS OUT the delay Google names — reading it was not enough", () => {
    const src = provider();
    // Production: 100 found, 100 refused, twice in a row. The delay was parsed into
    // a log line and never acted on, so every attempt inside Google's stated window
    // earned another 429 and spent more of the same exhausted quota.
    expect(src).toMatch(/blockedUntil/);
    expect(src).toMatch(/paceState\.blockedUntil = until/);
    // The pacer must check it BEFORE spending.
    const pace = src.slice(src.indexOf('const pace = async'));
    expect(pace.indexOf('blockedUntil')).toBeGreaterThan(-1);
    expect(pace.indexOf('blockedUntil')).toBeLessThan(pace.indexOf('spentInWindow + texts'));
  });

  it("reads Google's own retry delay instead of guessing", () => {
    const src = provider();
    expect(src).toMatch(/export function retryDelayMs/);
    // RetryInfo.retryDelay is a "47s" style string inside error.details.
    expect(src).toMatch(/retryDelay/);
    expect(src).toMatch(/error\?\.details/);
    // A 429 must be inspected for the delay.
    expect(src).toMatch(/if \(status === 429\)/);
  });

  it('a refusal reports the wait it was given, not silence', () => {
    const src = provider();
    expect(src).toMatch(/Google asks for/);
  });

  it('the run names the refill, and does not forecast against observed progress', () => {
    const runner = read('src/lib/discovery/backfill-runner.ts');
    // A previous version of this message declared "~56 more days" while the panel
    // in the SAME view showed the count climbing 1,453 -> 1,553. Forewarning a wall
    // that the evidence contradicts is worse than saying nothing: it tells the owner
    // to stop waiting when waiting is exactly what works.
    expect(runner).toMatch(/refills every minute/);
    expect(runner).toMatch(/Nothing to press/);
    expect(runner).not.toMatch(/more days at that ceiling/);
    // It must still be honest that quota is the limiter, not call it a fault.
    expect(runner).toMatch(/not a fault in your catalogue/);
  });
});

describe('the admin panel can actually save the key it asks for', () => {
  it('save-key accepts the field name the page sends', () => {
    const route = read('src/app/api/admin/discovery/route.ts');
    const page = read('src/app/admin/discovery/page.tsx');
    // The page sends `{ action, key }`. The route read `body.apiKey`, so every paste
    // returned "That does not look like a Google API key." — a save that never saved,
    // leaving discovery on the local model while the UI implied a key was set.
    expect(page).toMatch(/act\('save-key', \{ key: keyInput\.trim\(\) \}/);
    expect(route).toMatch(/body\?\.apiKey \?\? body\?\.key/);
  });
});
