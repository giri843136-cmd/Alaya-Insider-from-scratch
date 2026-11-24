/**
 * /md/<path> — the markdown twin of a public page.
 *
 * Two ways in, both in this repo:
 *   - an agent asks for it directly:            GET /md/category/electronics
 *   - an agent asks the real URL in markdown:   GET /category/electronics
 *     with `Accept: text/markdown` → middleware rewrites to this handler.
 *
 * Headers are deliberate:
 *   - `Content-Type: text/markdown; charset=utf-8`
 *   - `Vary: Accept`            — the same URL has two representations
 *   - `X-Robots-Tag: noindex`   — the markdown must never compete with the
 *                                 HTML page's canonical
 * A browser never sees this unless it asks for it, and the HTML pages are
 * untouched.
 */
import { ensureDbReady } from '@/lib/init';
import { renderMarkdown } from '@/lib/agent-markdown';

export const dynamic = 'force-dynamic';

const MD_HEADERS: Record<string, string> = {
  'Content-Type': 'text/markdown; charset=utf-8',
  Vary: 'Accept',
  'X-Robots-Tag': 'noindex, follow',
  'Cache-Control': 'public, max-age=60',
};

export async function GET(
  _request: Request,
  ctx: { params: Promise<{ path?: string[] }> },
) {
  const { path } = await ctx.params;
  const pathname = '/' + (path ?? []).join('/');
  ensureDbReady();
  const result = renderMarkdown(pathname === '/' ? '' : pathname);
  if (result.status === 404) {
    return new Response('Not found. This path has no markdown representation.\n', {
      status: 404,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'X-Robots-Tag': 'noindex' },
    });
  }
  return new Response(result.doc.body, { status: 200, headers: MD_HEADERS });
}
