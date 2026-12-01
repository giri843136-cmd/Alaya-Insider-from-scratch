/**
 * A 404 THAT A VISITOR CAN ACTUALLY READ — without JavaScript.
 *
 * THE PROBLEM (owner ask, 2026-12-01: "make sure my website passes all questions").
 *
 * When a page component calls `notFound()`, Next 16.4.6 answers status 404 but
 * ships this as the whole response:
 *
 *     <html id="__next_error__">…<body><div hidden></div></body>
 *
 * The styled 404 exists only inside the RSC payload, so it appears after
 * hydration. A crawler gets the right status and `noindex`; a visitor without
 * JavaScript (or on a connection where the bundle never arrives) gets a blank
 * page. Unmatched URLs — ones that never match a route at all — render the 404
 * fine, which is why this looked like "some 404s work and some don't".
 *
 * The framework bug is upstream and open: vercel/next.js #99793, #100596,
 * #99287 (reproduced here on 16.4.6 with a four-line route). 16.5 exists only as
 * a release candidate, and moving the shop onto an RC is a worse trade than
 * answering the request ourselves.
 *
 * THE ANSWER. For a URL that names a public resource that does not exist, the
 * proxy can say so before Next renders anything: one indexed lookup, then this
 * page, with a real 404 status. Same status, same `noindex`, same links as
 * `src/app/not-found.tsx`, but present in the server HTML.
 *
 * Two rules keep this honest:
 *   1. It only fires when the resource is CERTAINLY absent. A path that might
 *      redirect (a flat legacy category URL, a case variant) is left to the
 *      page, because a false 404 here would break a working link.
 *   2. It never echoes the requested URL back into the HTML.
 *
 * Keep the copy and links here in step with `src/app/not-found.tsx`.
 */

const LINKS: Array<[string, string, string]> = [
  ['The catalogue', 'Every product, one grid', '/products'],
  ['Departments', 'Fifteen shelves to browse', '/categories'],
  ['The Journal', 'Buying guides and notes', '/journal'],
  ['Search', 'Look for something specific', '/search'],
];

export function notFoundHtml(): string {
  const rows = LINKS.map(
    ([label, note, href]) => `
        <li><a href="${href}"><span class="l">${label}</span><span class="n">${note}</span></a></li>`,
  ).join('');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, follow">
<title>Page not found — Alaya Insider</title>
<style>
  :root { --accent:#2d2b3d; --ink:#1b1926; --ink-muted:#57536a; --line:#e9e4dc; --ivory:#f8f6f3; }
  * { box-sizing: border-box; }
  body { margin:0; background:#fff; color:var(--ink); font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Inter,Helvetica,Arial,sans-serif; }
  .wrap { max-width:1040px; margin:0 auto; padding:64px 24px 96px; display:grid; gap:48px; }
  @media (min-width:960px) { .wrap { grid-template-columns:1.05fr .65fr; align-items:end; } }
  .eyebrow { font-size:10px; font-weight:600; letter-spacing:.18em; text-transform:uppercase; color:#9a8f7d; }
  .num { font-family:Georgia,"Times New Roman",serif; font-size:clamp(5rem,17vw,10rem); line-height:.78; letter-spacing:-.055em; color:#e2dbcf; margin:20px 0 0; }
  h1 { font-family:Georgia,"Times New Roman",serif; font-size:clamp(2rem,4.4vw,3.4rem); line-height:1.02; letter-spacing:-.03em; color:var(--accent); margin:24px 0 0; max-width:20ch; }
  p.lead { margin:16px 0 0; max-width:46ch; font-size:14px; line-height:1.7; color:var(--ink-muted); }
  .actions { margin-top:32px; display:flex; flex-wrap:wrap; gap:12px; }
  .btn { display:inline-block; padding:12px 20px; border-radius:8px; font-size:14px; text-decoration:none; border:1px solid transparent; }
  .btn-primary { background:var(--accent); color:#fff; }
  .btn-outline { background:#fff; border-color:#d9d2c7; color:var(--accent); }
  nav { border-top:1px solid var(--line); padding-top:24px; }
  @media (min-width:960px) { nav { border-top:0; border-left:1px solid var(--line); padding:0 0 0 32px; } }
  nav p { margin:0; font-size:10px; font-weight:600; letter-spacing:.18em; text-transform:uppercase; color:#b08d57; }
  ul { list-style:none; margin:8px 0 0; padding:0; }
  li + li { border-top:1px solid var(--line); }
  li a { display:flex; justify-content:space-between; align-items:center; gap:16px; padding:16px 0; text-decoration:none; }
  .l { font-family:Georgia,"Times New Roman",serif; font-size:17px; color:var(--ink); }
  .n { font-size:11.5px; color:var(--ink-muted); }
  footer { margin-top:8px; font-size:11.5px; color:#8b8595; }
</style>
</head>
<body>
  <div class="wrap">
    <div>
      <span class="eyebrow">Error 404</span>
      <p class="num" aria-hidden="true">404</p>
      <h1>This page has moved on.</h1>
      <p class="lead">The link may be old, or the product may have left the catalogue. Everything below is still where we left it.</p>
      <div class="actions">
        <a class="btn btn-primary" href="/">Back to the homepage</a>
        <a class="btn btn-outline" href="/products">Browse the catalogue</a>
      </div>
    </div>
    <nav aria-label="Suggested pages">
      <p>Try instead</p>
      <ul>${rows}</ul>
    </nav>
  </div>
  <div class="wrap" style="padding-top:0"><footer>© Alaya Insider</footer></div>
</body>
</html>`;
}

/** The response itself: 404, noindex, never cached. */
export function notFoundHeaders(): Record<string, string> {
  return {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store, no-cache, must-revalidate',
    'CDN-Cache-Control': 'no-store',
    'Surrogate-Control': 'no-store',
    'X-Robots-Tag': 'noindex, follow',
    'X-Alaya-404': 'proxy',
  };
}
