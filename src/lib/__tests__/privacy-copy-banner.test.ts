/**
 * TASK 18 unit 5 (owner rulings 2026-09-24, this session):
 *
 * 1. BANNER REMOVED (owner chose "remove"): the CookieConsent component is
 *    deleted and unmounted. Its claim ("we use cookies … analyze site
 *    traffic") described capabilities the site does not have — Set-Cookie on
 *    an anonymous page load is 0 and the banner controlled no tracker. The
 *    overstatement is the compliance defect; removal was ruled, not assumed.
 * 2. POLICY COPY PUBLISHED VERBATIM (owner pasted the final text): the
 *    privacy-policy page carries the click-data, cookies, and affiliate-links
 *    paragraphs EXACTLY as supplied, plus the owner-approved session-cookie
 *    line. The cookie-policy page carries the same disclosure (it is the
 *    cookie-specific page). NOTHING about returns, shipping or price
 *    accuracy is written — owner-authored only (standing rule).
 *
 * Guarded at the rendered-HTML level: these pages are CMS rows, so the seed
 * and any admin edit path are what the guard pins.
 */
import fs from 'fs';
import path from 'path';

// The owner's final copy, pasted in chat 2026-09-24. QUOTED VERBATIM — the
// test fails if the pages ever drift from it.
const OWNER_CLICK = 'Click data. When you click a shopping link we record that the click happened: the product, the page you clicked from, and your country. We do not store your IP address and we do not use click tracking to follow you across sites. To prevent automated abuse we keep a one-way, non-reversible summary of the request for up to 60 seconds, and abuse counters built from it are deleted within 180 days. All click records are deleted after 180 days.';
const OWNER_COOKIES = 'Cookies. If you sign in to the admin area we set one session cookie, which is required for that sign-in and is removed when you sign out. We set no cookies for visitors who are not signed in to the admin area, and we set no advertising or cross-site tracking cookies for anyone.';
const OWNER_AFFILIATE = 'Affiliate links. Some links on this site are affiliate links, including links to Amazon. If you click one and buy something, we may earn a commission at no additional cost to you. We do not see your order, your payment details or your personal information.';
const SESSION_COOKIE_LINE = 'When you sign in as an administrator, the site sets a single login cookie that lasts 7 days; it is deleted when you sign out.';
// Owner directive (decision 1, 2026-09-24): the one first-party localStorage
// use (admin token copy, admin-auth-context.tsx) gets one honest sentence.
const LOCALSTORAGE_SENTENCE = 'If you use the admin area, the site also keeps a copy of your login token in your browser\'s local storage until you sign out; visitors get no local storage entries.';

// Normalize whitespace + unescape HTML entities so verbatim comparison works
// against HTML-rendered CMS content.
function norm(html: string): string {
  return html
    .replace(/\\'/g, "'") // TS source escapes — the DB/rendered value has a real apostrophe
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&mdash;/g, '—')
    .replace(/\s+/g, ' ')
    .trim();
}

describe('TASK 18 unit 5: the cookie banner is GONE (owner ruling: remove)', () => {
  const root = path.join(__dirname, '..', '..', '..');

  test('CookieConsent.tsx no longer exists and is not mounted anywhere', () => {
    expect(fs.existsSync(path.join(root, 'src', 'components', 'public', 'CookieConsent.tsx'))).toBe(false);
    const layout = fs.readFileSync(path.join(root, 'src', 'app', 'layout.tsx'), 'utf8');
    expect(layout).not.toContain('CookieConsent');
  });

  test('no rendered surface claims cookie usage or traffic analysis by cookies anymore', () => {
    // Excludes schema.ts CMS seed rows: the owner-authored COOKIE page copy
    // is about cookies BY NAME ("we set one session cookie", "no advertising
    // or cross-site tracking cookies") — that is disclosure, not the banner
    // claim. The banned pattern is the banner's own marketing sentence.
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, e.name);
        if (e.isDirectory()) walk(full);
        else if (/\.(tsx|ts)$/.test(e.name) && !/\.test\.tsx?$/.test(e.name)) {
          const src = fs.readFileSync(full, 'utf8');
          if (/we use cookies to (improve|analyze)/i.test(src)) offenders.push(path.relative(root, full));
        }
      }
    };
    walk(path.join(root, 'src'));
    // The ONLY allowed occurrence is the seed-refresh 'from' string in
    // schema.ts — the exact old template text the migration replaces; it is
    // never rendered (any prod row carrying it gets refreshed at boot).
    expect(offenders.every((f) => f.endsWith('src\\lib\\schema.ts') || f.endsWith('src/lib/schema.ts'))).toBe(true);
    // And the banner component is deleted.
    expect(fs.existsSync(path.join(root, 'src', 'components', 'public', 'CookieConsent.tsx'))).toBe(false);
  });
});

describe('TASK 18 unit 5: the policy pages carry the owner copy VERBATIM', () => {
  const read = (p: string) => fs.readFileSync(path.join(__dirname, '..', '..', '..', p), 'utf8');

  // Hermetic DB for the PROD DELIVERY test (schema.ts imports the real uuid
  // ESM package, so the harness mocks it and points DATABASE_PATH at a
  // scratch file).
  process.env.NODE_ENV = 'test';
  process.env.DATABASE_PATH = require('os').tmpdir() + `/privacy-copy-${Date.now()}.db`;
  jest.mock('uuid', () => ({
    v4: () => `u-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`,
  }));
  jest.mock('@/lib/init', () => ({ ensureDbReady: () => {} }));
  function db() {
    return (require('@/lib/db')).default();
  }

  test('the privacy-policy seed contains the three paragraphs + session-cookie line, word for word', () => {
    const schema = read('src/lib/schema.ts');
    // The owner's paragraphs each begin with a label ("Click data.", ...).
    // The page renders each label as its section heading; the BODY must be
    // verbatim, and the label words must be present as headings.
    const bodies = [
      OWNER_CLICK.slice('Click data.'.length),
      OWNER_COOKIES.slice('Cookies.'.length),
      OWNER_AFFILIATE.slice('Affiliate links.'.length),
      SESSION_COOKIE_LINE,
    ];
    for (const body of bodies) {
      expect(norm(schema).includes(norm(body))).toBe(true);
    }
    for (const heading of ['<h2>Click data</h2>', '<h2>Cookies</h2>', '<h2>Affiliate links</h2>']) {
      expect(schema).toContain(heading);
    }
    // The one honest localStorage sentence (owner directive, decision 1):
    expect(norm(schema).includes(norm(LOCALSTORAGE_SENTENCE))).toBe(true);
    // The old template disclaimer must be gone from the privacy page copy.
    // Window: the privacy seed only (up to the next page seed — the terms
    // page legitimately still carries the template disclaimer).
    const whole = norm(schema);
    const privacyIdx = whole.indexOf("slug: 'privacy-policy'");
    const privacyEnd = whole.indexOf("slug: 'terms'");
    const privacySlice = whole.slice(privacyIdx, privacyEnd);
    expect(privacySlice.includes('This is a template. Please review and customize with legal counsel before launching.')).toBe(false);
  });

  test('the cookie-policy seed carries the same cookie + click disclosure', () => {
    const schema = norm(read('src/lib/schema.ts'));
    const idx = schema.indexOf('cookie-policy');
    const slice = schema.slice(idx, idx + 4000);
    // Same convention: the lead-in labels are headings, bodies verbatim.
    expect(slice.includes(norm(OWNER_COOKIES.slice('Cookies.'.length)))).toBe(true);
    expect(slice.includes(norm(OWNER_CLICK.slice('Click data.'.length)))).toBe(true);
  });

  test('nothing about returns, shipping or price accuracy was authored by the agent', () => {
    const schema = read('src/lib/schema.ts');
    for (const banned of [/returns policy/i, /shipping policy/i, /price accuracy/i]) {
      expect(banned.test(schema)).toBe(false);
    }
  });

  test('PROD DELIVERY: the seed refresh updates a template-only row and never an owner-edited row', async () => {
    require('@/lib/schema').initializeDatabase(); // create tables first
    const { seedPages } = require('@/lib/schema');
    const d = db();
    // Simulate prod: a pre-existing privacy row with the OLD template text.
    d.prepare(`INSERT OR IGNORE INTO pages (id, slug, title, content) VALUES ('pg-priv-old', 'privacy-policy', 'Privacy Policy', ?)`)
      .run('<h2>Privacy Policy</h2><p>This privacy policy describes how Alaya Insider collects, uses, and protects your information.</p><p>This is a template. Please review and customize with legal counsel before launching.</p>');
    // An owner-edited row that must NEVER be touched.
    d.prepare(`INSERT OR IGNORE INTO pages (id, slug, title, content) VALUES ('pg-cookie-owner', 'cookie-policy', 'Cookie Policy', ?)`)
      .run('<h2>Cookie Policy</h2><p>My own hand-edited cookie text.</p>');

    seedPages(); // the refresh runs inside seedPages

    const privacy = d.prepare(`SELECT content FROM pages WHERE slug = 'privacy-policy'`).get() as any;
    expect(privacy.content).toContain('Click data');
    expect(privacy.content).toContain('one-way, non-reversible summary of the request for up to 60 seconds');
    expect(privacy.content).not.toContain('This is a template');

    const cookie = d.prepare(`SELECT content FROM pages WHERE slug = 'cookie-policy'`).get() as any;
    expect(cookie.content).toBe('<h2>Cookie Policy</h2><p>My own hand-edited cookie text.</p>'); // untouched

    // DECISION 1 ADDENDUM: a row already carrying the c791187 copy (no
    // localStorage sentence) is upgraded by the second-stage refresh.
    d.prepare(`INSERT OR IGNORE INTO pages (id, slug, title, content) VALUES ('pg-priv-c791187', 'privacy-policy-c79', 'Privacy Policy', ?)`)
      .run(`<h2>Privacy Policy</h2><p>This privacy policy describes how Alaya Insider collects, uses, and protects your information.</p><h2>Click data</h2><p>When you click a shopping link we record that the click happened: the product, the page you clicked from, and your country. We do not store your IP address and we do not use click tracking to follow you across sites. To prevent automated abuse we keep a one-way, non-reversible summary of the request for up to 60 seconds, and abuse counters built from it are deleted within 180 days. All click records are deleted after 180 days.</p><h2>Cookies</h2><p>If you sign in to the admin area we set one session cookie, which is required for that sign-in and is removed when you sign out. We set no cookies for visitors who are not signed in to the admin area, and we set no advertising or cross-site tracking cookies for anyone.</p><p>When you sign in as an administrator, the site sets a single login cookie that lasts 7 days; it is deleted when you sign out.</p><h2>Affiliate links</h2><p>Some links on this site are affiliate links, including links to Amazon. If you click one and buy something, we may earn a commission at no additional cost to you. We do not see your order, your payment details or your personal information.</p>`);
    seedPages();
    const upgraded = d.prepare(`SELECT content FROM pages WHERE slug = 'privacy-policy-c79'`).get() as any;
    expect(upgraded.content).toContain("browser's local storage");
    expect(upgraded.content).toContain('visitors get no local storage entries');
    expect(upgraded.content).toContain('one-way, non-reversible summary'); // rest of the copy intact

    // Idempotence: a second run changes nothing further (and throws nothing).
    seedPages();
    const privacy2 = d.prepare(`SELECT content FROM pages WHERE slug = 'privacy-policy'`).get() as any;
    expect(privacy2.content).toBe(privacy.content);
  });
});
