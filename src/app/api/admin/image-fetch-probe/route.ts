import { NextRequest, NextResponse } from 'next/server';
import { getAuthUser } from '@/lib/auth';
import { isSupplierImageUrl } from '@/lib/image-intake';

/**
 * "CAN THIS SERVER ACTUALLY FETCH A SUPPLIER PHOTOGRAPH?" — a one-product probe.
 *
 * WHY THIS EXISTS (2026-12-11). The catalogue displays Tata CLiQ photographs as
 * links to `img.tatacliq.com`, so a shopper's browser does the fetching. Filling
 * in the galleries the supplier's own listing page exposes (7 views on one
 * product, 3 on another) would instead make THIS SERVER fetch them — 56,769
 * pages and tens of thousands of images. Before spending hours on that, one
 * question has to be answered where it matters, on the production host:
 *
 *   does the supplier's CDN answer 200 to this server, or 403?
 *
 * `docs/SUPPLIER-IMAGE-403-2026-12-11.md` records 403 from hotlink protection:
 * the edge checks `Referer` and `User-Agent`, a browser sends both, our importer
 * sent neither. That finding is from a different host and a different day. The
 * sandbox this code was written in cannot reach the CDN at all, so the answer
 * cannot be obtained here and must not be assumed.
 *
 * This route asks, from the machine that would do the work, and reports the
 * status code it got. It fetches ONE image and reads at most a few bytes of it —
 * enough to know whether the door opens, nothing more. It writes nothing.
 *
 *   POST { url?: string }  → { ok, status, bytes, contentType, verdict, … }
 *
 * `ok: true` means the door is open and a gallery backfill is possible.
 * `ok: false` with `403` means it must stay a browser-side link forever.
 */

export const runtime = 'nodejs';
export const maxDuration = 60;

/** A real Tata CLiQ listing photograph, used when the caller names none. */
const SAMPLE = 'https://img.tatacliq.com/images/i11/437Wx649H/MP000000017807786_437Wx649H_202306021613181.jpeg';

export async function POST(req: NextRequest) {
  const user = await getAuthUser();
  if (!user || !(user.permissions.all || user.permissions.products)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: { url?: unknown } = {};
  try {
    body = await req.json();
  } catch {
    /* an empty body is fine — the sample is the point of the probe */
  }
  const url = typeof body.url === 'string' && body.url.trim() ? body.url.trim() : SAMPLE;

  // The probe must not become a way to make the server fetch arbitrary hosts.
  if (!isSupplierImageUrl(url)) {
    return NextResponse.json(
      {
        error:
          'That is not a host this site has permission to fetch from. Paste an img.tatacliq.com (or another permitted supplier CDN) image URL.',
        permitted: true,
        probed: url,
      },
      { status: 400 },
    );
  }

  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);

  /** Ask the CDN, optionally with the headers a browser sends. */
  const attempt = async (headers: Record<string, string>) => {
    try {
      const res = await fetch(url, { headers, redirect: 'follow', signal: controller.signal });
      // Read a few bytes only: the question is "may I have this?", not "give me
      // all of it". A 4 MB photo must not be pulled into a probe.
      let bytes = 0;
      if (res.body) {
        const reader = res.body.getReader();
        const first = await reader.read();
        bytes = first.value ? first.value.byteLength : 0;
        await reader.cancel().catch(() => undefined);
      }
      return {
        status: res.status,
        contentType: res.headers.get('content-type') || '',
        declaredBytes: Number(res.headers.get('content-length') || 0),
        bytesRead: bytes,
      };
    } catch (e: unknown) {
      return { status: 0, error: (e as Error).message, contentType: '', declaredBytes: 0, bytesRead: 0 };
    }
  };

  // 1. Exactly what the importer sends today.
  const asImporter = await attempt({ 'user-agent': 'AlayaInsiderImport/1.0 (+https://alayainsider.com)' });
  // 2. What a browser sends — the shape the 403 note says the edge wants.
  const asBrowser = await attempt({
    'user-agent':
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0 Safari/537.36',
    referer: 'https://www.tatacliq.com/',
    accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
  });
  clearTimeout(timer);

  const isImage = (r: { status: number; contentType: string }) =>
    r.status === 200 && /^image\//i.test(r.contentType);

  let verdict: string;
  let ok: boolean;
  if (isImage(asImporter)) {
    ok = true;
    verdict =
      'The CDN answers this server exactly as the importer asks. Gallery backfill is possible without any header change.';
  } else if (isImage(asBrowser)) {
    ok = true;
    verdict =
      'The CDN refuses the importer but accepts a browser-shaped request (Referer + desktop User-Agent). ' +
      'Gallery backfill is possible, and the importer must send those headers first.';
  } else if (asImporter.status === 403 || asBrowser.status === 403) {
    ok = false;
    verdict =
      'Both shapes were refused with 403. This host may not fetch the supplier\'s photographs, so they must stay ' +
      'browser-side links. Galleries cannot be filled from this server.';
  } else if (asImporter.status === 0) {
    ok = false;
    verdict =
      'The request did not complete from this host (no HTTP status at all). That is a network egress problem, ' +
      'not a permission problem.';
  } else {
    ok = false;
    verdict = `Unexpected answer (status ${asImporter.status}). Nothing can be concluded beyond "not now".`;
  }

  return NextResponse.json({
    ok,
    verdict,
    probed: url,
    tookMs: Date.now() - started,
    asImporter,
    asBrowser,
    note:
      'One image, a few bytes of it, nothing written. Run this before any gallery backfill: it answers on the ' +
      'production host what no other machine can answer for it.',
  });
}
