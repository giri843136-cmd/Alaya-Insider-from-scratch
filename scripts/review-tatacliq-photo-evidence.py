#!/usr/bin/env python3
"""Read-only review: prove both exact supplier rows, then bind to a fresh site snapshot.

No database connection, network access, imports, image downloads, or writes to
the website. Output is a private review report, never a product import file.
"""
import argparse
import collections
import csv
import datetime as dt
import hashlib
import io
import json
import os
from pathlib import Path
import re
import sys
import unicodedata
from urllib.parse import urlsplit

SKU = re.compile(r"MP\d{15}\Z")
UUID = re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\Z")
HEX = re.compile(r"[0-9a-f]{64}\Z")
CAMPAIGN = "10240"
REQUIRED_FEED = ("campaign_id", "product_id", "name", "brand", "color",
                 "google_product_category", "product_code", "image_url", "url")
REQUIRED_CANDIDATE = ("expected_sku", "supplier_photo_id", "site_product_id",
                     "site_slug", "supplier_product_name", "supplier_brand",
                     "supplier_color", "variant_product_code",
                     "photo_sibling_product_code", "supplier_photo_url",
                     "verified_listing_url", "sibling_listing_url",
                     "source_feed_number", "confirmed_sibling_feed_number",
                     "source_feed_date", "sibling_feed_date")
STATE_FIELDS = ("product_id", "slug", "sku", "name", "brand", "category_id",
                "subcategory_id", "category", "subcategory", "colour",
                "sync_source", "image_source", "primary_image", "gallery_sha256",
                "updated_at", "expected_mp_id", "recorded_photo_id", "live_sku_count")
MAX_CANDIDATES = 75000
MAX_FEEDS = 100

def norm(value):
    return re.sub(r"[^\w]+", " ", unicodedata.normalize("NFKC", value or "").casefold()).strip()

def digest(value):
    return hashlib.sha256(json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode()).hexdigest()

def valid_code(value):
    code = value.strip().upper()
    return code if (re.fullmatch(r"[A-Z0-9][A-Z0-9._/\-]{2,127}", code)
                    and code not in {"NA", "N/A", "NONE", "NULL", "UNKNOWN", "000"}) else ""

def split_https(value, hosts, no_query=False):
    if not isinstance(value, str) or len(value) > 4096 or re.search(r"[\s\\\x00-\x1f]", value):
        return None
    try:
        parts = urlsplit(value)
        if (parts.scheme != "https" or parts.hostname not in hosts or parts.username is not None
                or parts.password is not None or parts.port is not None or parts.fragment
                or (no_query and parts.query)):
            return None
        return parts
    except ValueError:
        return None

def listing_path(value, sku):
    parts = split_https(value, {"tatacliq.com", "www.tatacliq.com"})
    if parts and re.search(r"/p-" + re.escape(sku.lower()) + r"/?\Z", parts.path.lower()):
        return parts.path.rstrip("/")
    return None

def photo_id(value):
    parts = split_https(value, {"img.tatacliq.com"}, no_query=True)
    if not parts:
        return None
    match = re.fullmatch(r"(MP\d{15})_[a-zA-Z0-9_-]+\.(?:jpe?g|webp|png)",
                         parts.path.rsplit("/", 1)[-1], re.I)
    return match.group(1).upper() if match else None

def expected_slug(slug, sku):
    return isinstance(slug, str) and bool(re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*-" + re.escape(sku.lower()), slug))

def validate_fields(row, fields):
    return all(isinstance(row.get(field), str) for field in fields)

def iso_time(value):
    try:
        parsed = dt.datetime.fromisoformat(value.replace("Z", "+00:00"))
        return parsed if parsed.tzinfo else parsed.replace(tzinfo=dt.timezone.utc)
    except (AttributeError, ValueError):
        return None

def header(reader, fields):
    names = reader.fieldnames or []
    if any(names.count(field) != 1 for field in fields):
        raise ValueError("Missing or duplicate required columns")

class HashingReader(io.RawIOBase):
    """Hash exactly the bytes decoded by CSV; no pre-read/reopen race."""
    def __init__(self, stream):
        self.stream = stream
        self.sha = hashlib.sha256()
        self.count = 0
    def readable(self):
        return True
    def readinto(self, buffer):
        size = self.stream.readinto(buffer)
        if size:
            self.sha.update(memoryview(buffer)[:size])
            self.count += size
        return size

def read_candidates(path):
    with Path(path).open(encoding="utf-8-sig", newline="") as stream:
        reader = csv.DictReader(stream)
        header(reader, REQUIRED_CANDIDATE)
        rows = []
        for row in reader:
            if len(rows) >= MAX_CANDIDATES:
                raise ValueError("Candidate row limit exceeded")
            rows.append({k: row.get(k, "") for k in REQUIRED_CANDIDATE})
        return rows

def read_manifest(audit_path, map_path, now):
    audit = json.loads(Path(audit_path).read_text(encoding="utf-8"))
    mapping = json.loads(Path(map_path).read_text(encoding="utf-8"))
    manifest = audit.get("physical_source_manifest")
    if not isinstance(manifest, list) or not 1 <= len(manifest) <= MAX_FEEDS:
        raise ValueError("Missing/bad source manifest")
    if audit.get("feed_segments") != len(manifest):
        raise ValueError("Source manifest is incomplete")
    result = {}
    seen_paths, seen_hashes = set(), set()
    for entry in manifest:
        number = entry.get("feed")
        if type(number) is not int or number < 1 or number in result or entry.get("supplier_campaign") != CAMPAIGN:
            raise ValueError("Invalid/duplicate source segment")
        expected_hash = entry.get("sha256")
        if not isinstance(expected_hash, str) or not HEX.fullmatch(expected_hash) or expected_hash in seen_hashes:
            raise ValueError("Missing/duplicate file hash")
        if type(entry.get("bytes")) is not int or entry["bytes"] <= 0:
            raise ValueError("Missing file size")
        date = dt.date.fromisoformat(entry["provider_date"])
        age = (now.date() - date).days
        if not 0 <= age <= 2:
            raise ValueError("Source segment is future dated or older than two days")
        path = Path(mapping[str(number)]).resolve(strict=True)
        if path in seen_paths or not path.is_file():
            raise ValueError("Duplicate or invalid file path")
        seen_paths.add(path)
        seen_hashes.add(expected_hash)
        result[number] = (entry, path)
    if set(mapping) != {str(n) for n in result} or set(result) != set(range(1, len(result)+1)):
        raise ValueError("All numbered source segments must be supplied exactly once")
    return result

def scan_sources(manifest, needed, candidate_sites):
    records = {}
    ambiguous = set()
    parsed = valid = duplicate_colour_segments = 0
    # Only relevant identities and the requested exact original listing URLs
    # are held. Entire 1M-row feeds are streamed without retaining descriptions.
    for number, (entry, path) in sorted(manifest.items()):
        segment_parsed = segment_valid = 0
        with path.open("rb") as binary:
            hashed = HashingReader(binary)
            with io.TextIOWrapper(io.BufferedReader(hashed), encoding="utf-8-sig",
                                  errors="strict", newline="") as decoded:
                reader = csv.reader(decoded)
                names = next(reader)
                # One real official segment has two color headers. Never let
                # DictReader silently choose the last contradictory value.
                # Only this recognized duplication is allowed, and each
                # relevant row must agree in both nonempty color cells.
                if any(names.count(field) != 1 for field in REQUIRED_FEED if field != "color") or names.count("color") not in {1,2}:
                    raise ValueError(f"Missing or duplicate required columns in segment {number}")
                positions = {field: [i for i, name in enumerate(names) if name == field]
                             for field in REQUIRED_FEED}
                duplicate_colour_segments += int(len(positions["color"]) == 2)
                for values in reader:
                    if not values:
                        continue
                    segment_parsed += 1
                    row = {field: values[indexes[-1]] if indexes[-1] < len(values) else None
                           for field, indexes in positions.items()}
                    sku = (row.get("product_id") or "").strip().upper()
                    if not SKU.fullmatch(sku):
                        continue
                    if row.get("campaign_id") == CAMPAIGN:
                        segment_valid += 1
                    if sku not in needed:
                        continue
                    if len(values) != len(names) or not validate_fields(row, REQUIRED_FEED) or row["campaign_id"] != CAMPAIGN:
                        ambiguous.add(sku)
                        continue
                    colours = {norm(values[index]) for index in positions["color"]}
                    if len(colours) != 1 or "" in colours:
                        ambiguous.add(sku)
                        continue
                    identity = tuple(norm(row[k]) for k in ("name", "brand", "color", "google_product_category"))
                    code = valid_code(row["product_code"])
                    image = row["image_url"]
                    photo = photo_id(image)
                    url = row["url"]
                    if not all(identity) or not code or not photo or not listing_path(url, sku):
                        ambiguous.add(sku)
                        continue
                    fact = (*identity, code, image, photo)
                    old = records.get(sku)
                    if old and old["fact"] != fact:
                        ambiguous.add(sku)
                        continue
                    if not old:
                        old = records[sku] = {"fact": fact, "proofs": {}}
                    key = (sku, number, url)
                    if key in candidate_sites:
                        old["proofs"][key] = {
                            "feed": number, "provider_date": entry["provider_date"],
                            "file_sha256": entry["sha256"], "csv_record": segment_parsed,
                            "row_sha256": digest([values[index] for field in REQUIRED_FEED for index in positions[field]]),
                        }
            if hashed.sha.hexdigest() != entry["sha256"] or hashed.count != entry["bytes"]:
                raise ValueError(f"Source segment {number} failed byte/hash verification; no preview produced")
        if type(entry.get("parsed_records")) is int and entry["parsed_records"] != segment_parsed:
            raise ValueError(f"Record count mismatch in segment {number}")
        if type(entry.get("valid_mp_records")) is int and entry["valid_mp_records"] != segment_valid:
            raise ValueError(f"Valid SKU count mismatch in segment {number}")
        parsed += segment_parsed
        valid += segment_valid
    return records, ambiguous, {"files": len(manifest), "parsed": parsed, "valid_mp_records": valid,
                                 "relevant_distinct": len(records), "ambiguous_relevant": len(ambiguous),
                                 "duplicate_colour_header_segments": duplicate_colour_segments}

def source_proof(candidate, records, ambiguous, manifest):
    if not validate_fields(candidate, REQUIRED_CANDIDATE):
        return None, "malformed_candidate"
    e, s = candidate["expected_sku"], candidate["supplier_photo_id"]
    if not SKU.fullmatch(e) or not SKU.fullmatch(s) or e == s or not UUID.fullmatch(candidate["site_product_id"]) or not expected_slug(candidate["site_slug"], e):
        return None, "invalid_candidate_identity"
    if e in ambiguous or s in ambiguous:
        return None, "conflicting_or_malformed_source_record"
    a, b = records.get(e), records.get(s)
    if not a or not b:
        return None, "source_pair_missing"
    af, bf = a["fact"], b["fact"]
    if af[:4] != bf[:4] or af[4] == bf[4] or af[5] != bf[5] or af[6] != s or bf[6] != s:
        return None, "pair_not_same_style_colour_category_image_and_distinct_code"
    if (af[:3] != tuple(norm(candidate[k]) for k in ("supplier_product_name", "supplier_brand", "supplier_color"))
        or af[4] != valid_code(candidate["variant_product_code"])
        or bf[4] != valid_code(candidate["photo_sibling_product_code"])
        or candidate["supplier_photo_url"] != af[5]):
        return None, "candidate_differs_from_source"
    try:
        an, bn = int(candidate["source_feed_number"]), int(candidate["confirmed_sibling_feed_number"])
        ad, bd = manifest[an][0]["provider_date"], manifest[bn][0]["provider_date"]
    except (ValueError, KeyError):
        return None, "candidate_segment_missing"
    ak = e, an, candidate["verified_listing_url"]
    bk = s, bn, candidate["sibling_listing_url"]
    if ad != candidate["source_feed_date"] or bd != candidate["sibling_feed_date"] or ak not in a["proofs"] or bk not in b["proofs"]:
        return None, "source_listing_or_date_not_confirmed_in_claimed_segment"
    return {"expected": a["proofs"][ak], "sibling": b["proofs"][bk],
            "supplier_name": candidate["supplier_product_name"],
            "supplier_brand": candidate["supplier_brand"], "supplier_colour": candidate["supplier_color"],
            "supplier_category_normalized": af[3], "supplier_photo_url": af[5],
            "expected_variant_code": af[4], "sibling_variant_code": bf[4],
            "expected_listing_path": listing_path(candidate["verified_listing_url"], e),
            "sibling_listing_path": listing_path(candidate["sibling_listing_url"], s)}, None

def load_site_snapshot(path, expected_revision, now):
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    captured = iso_time(data.get("captured_at"))
    if (data.get("schema") != "alaya-supplier-photo-evidence-v1"
        or type(data.get("revision")) is not int or data["revision"] < 0 or data["revision"] != expected_revision
        or not captured or not dt.timedelta(0) <= now-captured <= dt.timedelta(minutes=15)):
        raise ValueError("Site snapshot stale, future-dated, invalid or different from observed current revision")
    rows = data.get("rows")
    if not isinstance(rows, list) or len(rows) > MAX_CANDIDATES or data.get("count") != len(rows):
        raise ValueError("Site snapshot is truncated or invalid")
    lookup = {}
    for row in rows:
        if (not isinstance(row, dict) or not validate_fields(row, STATE_FIELDS)
            or not HEX.fullmatch(row.get("gallery_sha256", ""))
            or row.get("state_sha256") != digest([row[field] for field in STATE_FIELDS])
            or not UUID.fullmatch(row["product_id"]) or row["product_id"] in lookup):
            raise ValueError("Duplicate, invalid or changed site snapshot row")
        lookup[row["product_id"]] = row
    return {"revision": data["revision"], "captured_at": data["captured_at"], "rows": lookup}

def site_match(c, site):
    if site is None:
        return "source_only_no_current_site_snapshot", None
    row = site["rows"].get(c["site_product_id"])
    if not row:
        return "not_in_current_photo_mismatch_snapshot", None
    if row["live_sku_count"] != "1":
        return "current_site_duplicate_or_missing_sku", None
    edited = iso_time(row["updated_at"])
    captured = iso_time(site["captured_at"])
    if (row["slug"] != c["site_slug"] or row["sku"] != c["expected_sku"]
        or row["expected_mp_id"] != c["expected_sku"] or row["recorded_photo_id"] != c["supplier_photo_id"]
        or row["sync_source"] != "tatacliq" or row["image_source"] != "supplier-permissioned"
        or row["primary_image"] != c["supplier_photo_url"] or not edited or not captured or edited > captured):
        return "current_site_identity_source_or_photo_changed", None
    supplier_title = norm(c["supplier_product_name"])
    with_code = norm(c["supplier_product_name"]+" "+c["variant_product_code"])
    if norm(row["name"]) not in {supplier_title, with_code} or norm(row["brand"]) != norm(c["supplier_brand"]):
        return "current_site_title_or_brand_differs", None
    if not row["colour"] or norm(row["colour"]) != norm(c["supplier_color"]):
        return "current_site_colour_unconfirmed_or_differs", None
    if not row["category_id"] or not row["category"]:
        return "current_site_category_unconfirmed", None
    # Supplier Google categories and local taxonomy names are not automatically
    # equivalent. Exact source pair + current local binding is reviewable only.
    # A later write path must re-read this row and match revision/state token.
    return "current_binding_matches_taxonomy_review_required", {
        "revision": site["revision"], "captured_at": site["captured_at"],
        "state_sha256": row["state_sha256"], "updated_at": row["updated_at"],
        "category": row["category"], "subcategory": row["subcategory"]}

def candidate_keys(candidates):
    needed, requested = set(), set()
    for c in candidates:
        if not validate_fields(c, REQUIRED_CANDIDATE):
            continue
        for sku, feed, url in (("expected_sku","source_feed_number","verified_listing_url"),
                              ("supplier_photo_id","confirmed_sibling_feed_number","sibling_listing_url")):
            if SKU.fullmatch(c[sku]):
                needed.add(c[sku])
                try:
                    requested.add((c[sku], int(c[feed]), c[url]))
                except ValueError:
                    pass
    return needed, requested

def review(candidates, records, ambiguous, manifest, site):
    statuses = collections.Counter()
    previews = []
    sku_counts = collections.Counter(c["expected_sku"] for c in candidates)
    id_counts = collections.Counter(c["site_product_id"] for c in candidates)
    passed_source = 0
    for c in candidates:
        if sku_counts[c["expected_sku"]] != 1 or id_counts[c["site_product_id"]] != 1:
            statuses["duplicate_expected_sku_or_product_id"] += 1
            continue
        proof, failure = source_proof(c, records, ambiguous, manifest)
        if failure:
            statuses[failure] += 1
            continue
        passed_source += 1
        status, binding = site_match(c, site)
        statuses[status] += 1
        # No auto-approval field and no upload/write payload. This is evidence.
        previews.append({"status": status, "product_id": c["site_product_id"],
                         "slug": c["site_slug"], "expected_sku": c["expected_sku"],
                         "supplier_photo_id": c["supplier_photo_id"],
                         "source_proof": proof, "site_binding": binding})
    return {"candidate_rows": len(candidates), "source_pair_passed": passed_source,
            "current_binding_reviewable": statuses["current_binding_matches_taxonomy_review_required"],
            "site_snapshot_checked": site is not None,
            "production_mutations": 0, "classification": dict(statuses),
            "note": "Supplier source evidence is not visual verification, an image-rights grant, taxonomy equivalence or production approval."}, previews

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--audit", required=True, help="Audit JSON containing original segment dates/size/SHA256")
    parser.add_argument("--feed-map", required=True, help="Private JSON object mapping segment numbers to original local CSV files")
    parser.add_argument("--candidates", required=True, help="Review-only candidate CSV")
    parser.add_argument("--site-snapshot", help="Fresh private variant evidence snapshot JSON from admin")
    parser.add_argument("--expected-revision", type=int, help="Current revision observed separately from /api/version")
    parser.add_argument("--details", help="Optional new private JSONL file (never overwrites)")
    args = parser.parse_args()
    now = dt.datetime.now(dt.timezone.utc)
    # Must not accidentally represent an old queue export as current data.
    if bool(args.site_snapshot) != (args.expected_revision is not None):
        parser.error("--site-snapshot and --expected-revision must be supplied together")
    manifest = read_manifest(args.audit, args.feed_map, now)
    candidates = read_candidates(args.candidates)
    site = load_site_snapshot(args.site_snapshot, args.expected_revision, now) if args.site_snapshot else None
    needed, requested = candidate_keys(candidates)
    records, ambiguous, scan = scan_sources(manifest, needed, requested)
    # Large scans can outlive the initial freshness window.
    if site and dt.datetime.now(dt.timezone.utc)-iso_time(site["captured_at"]) > dt.timedelta(minutes=15):
        raise ValueError("Site snapshot expired before review finished; re-export")
    result, previews = review(candidates, records, ambiguous, manifest, site)
    if args.details:
        fd = os.open(args.details, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as stream:
                for row in previews:
                    stream.write(json.dumps(row, ensure_ascii=False, separators=(",", ":"))+"\n")
        except Exception:
            Path(args.details).unlink(missing_ok=True)
            raise
    print(json.dumps({"feed_scan": scan, **result}, indent=2, ensure_ascii=False))

if __name__ == "__main__":
    try:
        main()
    except (ValueError, KeyError, OSError, TypeError, StopIteration, csv.Error) as exc:
        print(f"Review refused: {exc}", file=sys.stderr)
        sys.exit(1)
