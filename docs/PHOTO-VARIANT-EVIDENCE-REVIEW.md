# Tata CLiQ shared-photo variant evidence review (read-only)

## Why this is separate from photo repair

The current storefront/import guards reject photos whose supplier filename ID
disagrees with a listing's MP ID. Keep those guards. An official retailer feed
can legitimately assign the identical image URL to multiple sizes, but a
different photo ID by itself proves neither a correct photo nor a wrong one.
The three individually verified local-gallery repairs did not require changing
the global rules.

This workflow does **not** enable a mismatched image, download any photos,
change an offer, write a database, submit an import, or mark a product
approved. It is a two-stage private review. The catalogue's existing safe-image
and supplier-permission gates remain untouched.

## Step 1: Re-check the original evidence, not just a spreadsheet claim

Run the standard-library Python 3.10+ tool with the private original supplier
CSV files, prior source audit manifest and candidate CSV. Never commit raw
supplier feeds, candidate files, path maps, site exports, or proof output to Git.

```sh
python scripts/review-tatacliq-photo-evidence.py \
  --audit /private/source-audit.json \
  --feed-map /private/feed-file-map.json \
  --candidates /private/candidate-review.csv \
  --details /private/new-proof-review.jsonl
```

The file map is a private JSON object keyed by source segment number, with
values pointing to the original local CSV files. The audit manifest must list
all numbered source segments and their provider dates, original byte counts
and SHA-256 digests. The tool checks the bytes **as it parses them**, rejects
missing, duplicate, damaged, stale or future-dated source segments, and never
sends any data to a network endpoint. It cannot independently authenticate a
fabricated audit manifest: the operator must obtain manifest and files via
the approved supplier channel and preserve them.

The candidate CSV is a *claim*, not evidence. The tool looks up both exact MP
IDs in all the hashed source segments, requires the same normalized title,
brand, colour, supplier category and exact permitted HTTPS image URL, different
nonempty supplier variant codes, and the exact original listing addresses in
the claimed segments/dates. Both listing URLs must identify their own SKU.
The sibling's own MP ID must match the shared photo filename exactly. It
refuses conflicting or malformed relevant records, duplicate target SKU/UUID,
spoofed hosts, missing required columns, URL/identity changes and contradictory duplicate
colour columns. Each accepted pair has source file hashes, record numbers and
digests of the relevant actual row fields. Duplicate `color` columns are accepted
only when both values agree for that row. Source-only results are never
labelled currently bound to the site, visually verified, or publishable.

## Step 2: Compare to an exact, fresh site snapshot

After approval and deployment of this **read-only** code, an authorized
products-and-analytics admin can open the Full marketplace photo repair queue
in Admin Analytics, and use **Download variant evidence snapshot (JSON)**.
The snapshot contains only the published supplier-photo mismatch rows. Bounded
keyset pages scan up to 1,500 product IDs using the primary index in individual read transactions, refusing
a changed revision or expired 15-minute capture before the next page. The browser
assembles the complete original JSON schema only after every page succeeds.
Each review row has exact product UUID, slug, SKU, primary URL, source,
recorded provenance, name/brand/colour/category, live SKU uniqueness, edit version, gallery digest
and state digest. No affiliate destinations, tracking identifiers, prices,
or user records are exported. The route is admin gated, private/no-store and
has bounded page/response sizes and a safe maximum combined row count; it
rejects rather than silently truncating. SKU counts are grouped once per
page and looked up in a map, avoiding a quadratic SQLite join. A production-size
synthetic fixture covers scan bounds and duplicate SKUs outside the current page.

Independently observe the live catalogue revision from `/api/version`, check
it agrees with the downloaded snapshot, and verify it is still the same after
the review. Within 15 minutes of capture, run the same command with:

```sh
  --site-snapshot /private/alaya-variant-photo-evidence-snapshot.json \
  --expected-revision CURRENT_OBSERVED_INTEGER \
  --details /private/new-state-bound-proof-review.jsonl
```

Any stale or mismatched snapshot revision, expired capture, duplicate or
altered state digest, duplicate current live SKU, exact UUID/slug/SKU/source/image mismatch, or uncertain
name/brand/colour/category is refused. An absent row (including a repaired or
withdrawn listing) is **not** a match. There is no inferred local category
mapping: the retailer category and our catalogue taxonomy must be reviewed
by an operator. Even a successful current binding is *reviewable only*.
The snapshot hash is a consistency token, not a secret signature. A later,
separately authorized apply workflow would need to re-read and compare the
current revision and the entire state digest/edit token atomically, verify
supplier permission and image delivery, and reject any changed record. That
write path is deliberately not implemented here.

## Measured independent source-only dry run

31 Dec 2026, original 17 supplier segments: 1,317,091 parsed records,
1,298,128 valid marketplace IDs (not deduplicated); 25,319 previously
identified pair claims. Re-reading and hashing the actual files with stricter
column/row checks confirmed **25,125** source pairs and refused **194**
ambiguous or malformed source records. One segment had two colour columns.
All three already repaired pilot SKUs passed this stricter source check.
That leaves **25,122** pending source-evidence candidates and **16,038**
unresolved out of the original 41,163 ID conflicts. These figures are source
evidence, **not** confirmation of live site state or image appearance. No
current-format snapshot was available at the time of this source-only run.
Zero products changed.

## Tests

```sh
python -m unittest testing/test_review_tatacliq_photo_evidence.py -v
npm test -- --runInBand src/lib/__tests__/supplier-photo-evidence-snapshot.test.ts src/lib/__tests__/photo-evidence-download.test.ts src/lib/__tests__/photo-repair-queue.test.ts src/lib/__tests__/mp-id.test.ts
```

Synthetic fixtures cover independent source matching and malformed/ambiguous
records, exact addresses, hashes, repeated colours, changed IDs/URLs/source,
missing colour, expired/mismatched snapshot revision, state changes, read-only
admin authorization, no private affiliate data, and preservation of existing
strict mismatch guards. No actual supplier rows are in the tests.
