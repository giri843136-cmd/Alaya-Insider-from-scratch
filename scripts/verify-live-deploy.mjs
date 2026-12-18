#!/usr/bin/env node
/**
 * Read-only post-deploy live verification CLI for ALAYA INSIDER.
 *
 * Usage:
 *   node scripts/verify-live-deploy.mjs --url https://alayainsider.com --sha <40-hex> [--cookie <cookie>]
 *
 * Guarantees:
 *   - Strictly GET / read-only requests with `redirect: 'manual'`.
 *   - Never follows outbound `/go/*` affiliate redirects to retailer sites.
 */
function argValue(flag) {
  const idx = process.argv.indexOf(flag);
  return idx !== -1 && idx + 1 < process.argv.length ? process.argv[idx + 1] : null;
}

function record(results, name, pass, detail) {
  results.push({ name, status: pass ? 'PASS' : 'FAIL', detail });
}

function stripTags(html) {
  return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

function extractRails(html) {
  const sections = [];
  const sectionRe = /<section\b([^>]*)>([\s\S]*?)<\/section>/gi;
  let m;
  while ((m = sectionRe.exec(html)) !== null) {
    const attrs = m[1];
    const block = m[2];
    const railMatch = attrs.match(/data-home-rail="([^"]+)"/i);
    const headingMatch = block.match(/<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/i);
    const heading = railMatch ? railMatch[1] : headingMatch ? stripTags(headingMatch[1]) : 'section';
    const isProductDiscoverySection =
      Boolean(railMatch) ||
      /One considered choice at a time|More from this edit|The Alaya Edit|featured|trending|most clicked/i.test(
        `${heading} ${block.slice(0, 600)}`,
      );
    if (!isProductDiscoverySection) continue;
    const slugs = new Set();
    const linkRe = /href="\/product\/([^"?#/]+)"/gi;
    let lm;
    while ((lm = linkRe.exec(block)) !== null) {
      slugs.add(lm[1]);
    }
    if (slugs.size > 0) {
      sections.push({ heading, slugs: [...slugs] });
    }
  }
  return sections;
}

async function fetchGet(url, headers = {}) {
  const res = await fetch(url, {
    method: 'GET',
    redirect: 'manual',
    headers: { 'user-agent': 'alaya-verify-live-deploy/1.0', ...headers },
  });
  const text = await res.text();
  return { status: res.status, text };
}

async function main() {
  const urlArg = argValue('--url');
  const expectedSha = (argValue('--sha') || '').trim().toLowerCase();
  const cookie = argValue('--cookie') || process.env.ALAYA_ADMIN_COOKIE || '';
  const bearer = argValue('--token') || process.env.ALAYA_ADMIN_TOKEN || '';

  if (!urlArg || !expectedSha) {
    console.error(
      'Usage: node scripts/verify-live-deploy.mjs --url <baseUrl> --sha <expectedCommitSha> [--cookie <session>] [--token <bearer>]',
    );
    process.exit(2);
  }

  const base = urlArg.replace(/\/+$/, '');
  const results = [];

  // 1. Unauthenticated /api/admin/build must answer 401 and leak no marker
  const unauthBuild = await fetchGet(`${base}/api/admin/build`);
  const leaksMarker = /"marker"\s*:\s*\{|"sha"\s*:\s*"[0-9a-f]{40}"/i.test(unauthBuild.text);
  record(
    results,
    'admin_build_unauth_401',
    unauthBuild.status === 401 && !leaksMarker,
    `status=${unauthBuild.status} leaksMarker=${leaksMarker}`,
  );

  // 1b. Deployed SHA verification: authenticated /api/admin/build if creds passed, plus public /api/version
  const verRes = await fetchGet(`${base}/api/version`);
  let versionSha = '';
  try {
    versionSha = String(JSON.parse(verRes.text)?.sha || '').toLowerCase();
  } catch {
    versionSha = '';
  }
  let adminSha = null;
  let adminBuildStatus = null;
  if (cookie || bearer) {
    const authHeaders = {};
    if (cookie) authHeaders['cookie'] = cookie;
    if (bearer) authHeaders['authorization'] = `Bearer ${bearer}`;
    const authBuild = await fetchGet(`${base}/api/admin/build`, authHeaders);
    adminBuildStatus = authBuild.status;
    try {
      adminSha = String(JSON.parse(authBuild.text)?.marker?.sha || '').toLowerCase();
    } catch {
      adminSha = '';
    }
  }
  const shaOk =
    verRes.status === 200 &&
    Boolean(versionSha) &&
    (versionSha === expectedSha || versionSha.startsWith(expectedSha) || expectedSha.startsWith(versionSha)) &&
    (adminSha === null || (adminBuildStatus === 200 && adminSha === expectedSha));
  record(
    results,
    'deploy_sha_match',
    shaOk,
    `expected=${expectedSha} versionStatus=${verRes.status} versionSha=${versionSha || 'none'}${adminSha !== null ? ` adminBuildStatus=${adminBuildStatus} adminSha=${adminSha}` : ''}`,
  );

  // 2. Homepage 200, no U+FFFD, and no repeated product slug across discovery rails (Trending / Most clicked / Featured)
  const home = await fetchGet(`${base}/`);
  const hasReplacementChar = home.text.includes('\uFFFD');
  const rails = extractRails(home.text);
  const seen = new Map();
  const duplicates = [];
  for (const rail of rails) {
    for (const slug of rail.slugs) {
      if (seen.has(slug)) {
        duplicates.push(`${slug} (${seen.get(slug)} & ${rail.heading})`);
      } else {
        seen.set(slug, rail.heading);
      }
    }
  }
  record(
    results,
    'homepage_clean_and_deduped',
    home.status === 200 && !hasReplacementChar && duplicates.length === 0,
    `status=${home.status} hasFFFD=${hasReplacementChar} railsChecked=${rails.length} repeatedSlugs=${duplicates.length > 0 ? duplicates.join('; ') : 'none'}`,
  );

  // 3. /collections 200 and zero "0 products" cards
  const cols = await fetchGet(`${base}/collections`);
  const zeroProdMatches = cols.text.match(/\b0\s+products?\b/gi) || [];
  record(
    results,
    'collections_non_empty',
    cols.status === 200 && zeroProdMatches.length === 0,
    `status=${cols.status} zeroProductLabels=${zeroProdMatches.length}`,
  );

  // 4. robots.txt (200 + Disallow /admin) & sitemap.xml (200 + XML)
  const robots = await fetchGet(`${base}/robots.txt`);
  const disallowsAdmin = /Disallow:\s*\/admin\/?/i.test(robots.text);
  record(
    results,
    'robots_txt',
    robots.status === 200 && disallowsAdmin,
    `status=${robots.status} disallowsAdmin=${disallowsAdmin}`,
  );

  const sitemap = await fetchGet(`${base}/sitemap.xml`);
  const validXml = /<(urlset|sitemapindex)\b/i.test(sitemap.text);
  record(
    results,
    'sitemap_xml',
    sitemap.status === 200 && validXml,
    `status=${sitemap.status} validXml=${validXml}`,
  );

  // 5. Not-found product returns 404
  const notFound = await fetchGet(`${base}/product/nonexistent-live-verify-slug-9f8e7d6c`);
  record(
    results,
    'missing_product_404',
    notFound.status === 404,
    `status=${notFound.status}`,
  );

  for (const r of results) {
    console.log(`[${r.status}] ${r.name}: ${r.detail}`);
  }
  const allPassed = results.every((r) => r.status === 'PASS');
  console.log(JSON.stringify({ ok: allPassed, baseUrl: base, expectedSha, results }, null, 2));
  process.exit(allPassed ? 0 : 1);
}

main().catch((err) => {
  console.error(err?.message || String(err));
  process.exit(1);
});
