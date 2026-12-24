import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

export const dynamic = 'force-dynamic';

// Serve an independent canvas document without loading the storefront's React shell.
// Use only the nonce issued by our existing page proxy. Never cache it across visits.
export async function GET(request: Request) {
  const nonce = request.headers.get('x-nonce');
  const policy = request.headers.get('content-security-policy');
  if (!nonce || !/^[A-Za-z0-9+/]{32}$/.test(nonce) || !policy?.includes(`'nonce-${nonce}'`)) {
    return new Response('Open this page in a browser.', { status: 406 });
  }
  const template = await readFile(
    join(process.cwd(), 'src/app/(public)/looks/maison-edit/index.html'), 'utf8'
  );
  return new Response(template.replace('__PAGE_NONCE__', nonce), {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'private, no-store',
      'X-Robots-Tag': 'noindex, follow',
    },
  });
}
