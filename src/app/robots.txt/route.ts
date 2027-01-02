/**
 * /robots.txt — served by a route handler instead of the metadata API.
 *
 * WHY NOT `app/robots.ts`: the Next metadata route cannot emit custom
 * directives, and this file has to carry a Content-Signal line. Search
 * access stays exactly as it was — the same allow/disallow list, the same
 * sitemap — because those checks are already passing and nothing here narrows
 * them.
 *
 * CONTENT SIGNALS (contentsignals.org): a robots.txt group may declare what
 * the publisher allows its content to be used for. Three signals, three
 * separate answers, which is the point of the mechanism:
 *
 *   search=yes     index it, show it in results                → the site's whole purpose
 *   ai-input=yes   use it to answer a question (grounding,
 *                  assistant citations, AI search)             → wanted: AI visibility
 *   ai-train=no    use it as training data for a model         → NOT granted
 *
 * ai-train=no is the conservative default for a site that monetises through
 * affiliate links: an assistant may quote us and link to us, but the corpus is
 * not free training data. Flip that one word to `ai-train=yes` to allow it —
 * it is a business decision, not a technical one.
 */
import { SITE_URL } from '@/lib/structured-data';

export const dynamic = 'force-dynamic';

export function GET() {
  const body = [
    '# Alaya Insider — public content is open to search engines and to AI',
    '# assistants answering with citations. Training use is not granted.',
    '',
    'User-Agent: *',
    'Allow: /',
    'Disallow: /admin/',
    'Disallow: /api/',
    'Disallow: /go/',
    'Content-Signal: search=yes, ai-input=yes, ai-train=no',
    '',
    `Sitemap: ${SITE_URL}/sitemap.xml`,
    `Sitemap: ${SITE_URL}/sitemap-buying-guides.xml`,
    `Sitemap: ${SITE_URL}/sitemap-best.xml`,
    `# Agent index: ${SITE_URL}/llms.txt`,
    '',
  ].join('\n');

  return new Response(body, {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
    },
  });
}
