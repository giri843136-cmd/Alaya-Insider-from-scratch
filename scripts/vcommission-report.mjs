#!/usr/bin/env node
/**
 * vCommission publisher report — run by .github/workflows/vcommission-import.yml.
 *
 * Reads VCOMMISSION_API_KEY from the environment. The key is never printed,
 * never written to the artifact, and never placed in a URL that is echoed: the
 * documented endpoint takes it as a query parameter, so the request URL is
 * secret and only the endpoint PATH and the HTTP status are reported.
 *
 * Usage (inside the workflow only):
 *   node scripts/vcommission-report.mjs --action campaigns --out artifacts/x.json
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { listCampaigns, describeCampaigns, vcommissionKey, redactKey } from '../src/lib/vcommission.ts';

const argv = process.argv.slice(2);
const flag = (name, fallback = null) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : fallback;
};

const action = flag('action', 'campaigns');
const out = resolve(flag('out', 'artifacts/vcommission-campaigns.json'));

const key = vcommissionKey();
if (!key) {
  // Explicit, actionable, and free of any credential.
  console.error(
    '[vcommission] VCOMMISSION_API_KEY is not set. Add it as an Environment secret '
    + 'named VCOMMISSION_API_KEY on the `vcommission-import` environment (Settings → '
    + 'Environments). It is never read from a repository variable or a file.',
  );
  process.exit(1);
}

if (action !== 'campaigns' && action !== 'diagnose') {
  console.error(`[vcommission] unknown action "${action}". Expected campaigns or diagnose.`);
  process.exit(2);
}

const result = await listCampaigns(key);

// ── Evidence file ───────────────────────────────────────────────────────────
// The campaign rows only. `rawSample` is included for `diagnose`, redacted.
const evidence = {
  generatedAt: new Date().toISOString(),
  endpoint: result.endpoint,          // PATH only — the URL carries the key
  status: result.status,
  ok: result.ok,
  error: result.error,
  campaignCount: result.campaigns.length,
  campaigns: result.campaigns.map((c) => ({
    id: c.id,
    name: c.name,
    advertiser: c.advertiser,
    status: c.status,
    hasTrackingUrl: Boolean(c.trackingUrl),
    offerLinkCount: c.offerUrls.length,
    countries: c.countries,
  })),
};
if (action === 'diagnose' && result.rawSample !== undefined) {
  // Redact defensively: a key echoed by the server must not reach the artifact.
  evidence.rawSample = JSON.parse(redactKey(JSON.stringify(result.rawSample), key));
}
if (action === 'diagnose') {
  evidence.note =
    'The campaigns endpoint lists ADVERTISERS. Products come from a per-advertiser '
    + 'product feed, imported through the reviewed CSV path (npm run import:admitad '
    + 'or the admin importer). Nothing here is a catalogue.';
}

mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify(evidence, null, 2));

// ── Job summary ─────────────────────────────────────────────────────────────
const lines = [
  '## vCommission publisher campaigns',
  '',
  `- **Result:** ${describeCampaigns(result)}`,
  `- **Endpoint:** \`${result.endpoint}\` (key sent as a query parameter — not shown)`,
  `- **HTTP:** ${result.status || 'no response'}`,
  '',
];

if (!result.ok) {
  lines.push(`**Failure:** ${redactKey(String(result.error || ''), key)}`);
  lines.push('');
  lines.push(
    'A 401/403 means the key is rejected or the account is not approved for the publisher API. '
    + 'A 404 means this path is not available on the account\'s platform version.',
  );
} else if (result.campaigns.length === 0) {
  lines.push('No campaigns are visible to this key. Either no offers are joined, or the key belongs '
    + 'to an account without publisher campaigns yet.');
} else {
  lines.push('| Advertiser | Campaign | Status | Links | Countries |');
  lines.push('| --- | --- | --- | --- | --- |');
  for (const c of result.campaigns.slice(0, 50)) {
    lines.push(
      `| ${c.advertiser || '—'} | ${c.name || c.id} | ${c.status || '—'} `
      + `| ${c.offerUrls.length || (c.trackingUrl ? 1 : 0)} | ${c.countries.join(', ') || '—'} |`,
    );
  }
  if (result.campaigns.length > 50) lines.push(`\n…and ${result.campaigns.length - 50} more (see artifact).`);
  lines.push('');
  lines.push(
    '**These are advertisers, not products.** To import sellable items, take the '
    + 'per-advertiser product feed and run it through `npm run import:admitad` '
    + '(feed → reviewed CSV → admin import). Nothing is published automatically.',
  );
}

writeFileSync(resolve('artifacts/vcommission-summary.md'), lines.join('\n') + '\n');

console.log(lines.join('\n'));
process.exit(result.ok ? 0 : 1);
