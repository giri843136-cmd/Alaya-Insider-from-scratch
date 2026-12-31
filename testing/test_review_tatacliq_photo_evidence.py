"""Synthetic tests; no supplier files, credentials or production data needed."""
import csv
import datetime as dt
import hashlib
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest

SCRIPT = Path(__file__).resolve().parents[1] / "scripts" / "review-tatacliq-photo-evidence.py"
spec = importlib.util.spec_from_file_location("photo_review", SCRIPT)
review = importlib.util.module_from_spec(spec)
spec.loader.exec_module(review)

A = "MP000000000000001"
B = "MP000000000000002"
C = "MP000000000000003"
PID = "00000000-0000-4000-8000-000000000001"
URL = "https://img.tatacliq.com/images/i99//437Wx649H/" + B + "_437Wx649H_example.jpeg"
NOW = dt.datetime(2026, 12, 31, 11, 0, tzinfo=dt.timezone.utc)
DAY = NOW.date().isoformat()

def product_url(sku):
    return "https://www.tatacliq.com/example-shirt/p-" + sku.lower()

def feed_row(sku, code, color="Navy"):
    return dict(campaign_id="10240", product_id=sku, name="Example Shirt", brand="Example",
                color=color, google_product_category="Apparel > Shirts", product_code=code,
                image_url=URL, url=product_url(sku))

def candidate(**overrides):
    return dict(expected_sku=A, supplier_photo_id=B, site_product_id=PID, site_slug="example-shirt-"+A.lower(),
                supplier_product_name="Example Shirt",supplier_brand="Example",supplier_color="Navy",
                variant_product_code="CODE-1",photo_sibling_product_code="CODE-2",supplier_photo_url=URL,
                verified_listing_url=product_url(A),sibling_listing_url=product_url(B),source_feed_number="1",
                confirmed_sibling_feed_number="1",source_feed_date=DAY,sibling_feed_date=DAY,**overrides)

def site_row(**overrides):
    row = dict(product_id=PID,slug="example-shirt-"+A.lower(),sku=A,name="Example Shirt",
               brand="Example",category_id="cat",subcategory_id="sub",category="Shirts",
               subcategory="Tops",colour="Navy",sync_source="tatacliq",image_source="supplier-permissioned",
               primary_image=URL,gallery_sha256=hashlib.sha256(b"[]").hexdigest(),updated_at="2026-12-31T10:00:00Z",
               expected_mp_id=A,recorded_photo_id=B,live_sku_count="1")
    row.update(overrides)
    row["state_sha256"]=review.digest([row[field] for field in review.STATE_FIELDS])
    return row

class PhotoEvidenceTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        self.addCleanup(self.temp.cleanup)
    def feed(self, rows, extra_color=None):
        file = self.root/"feed.csv"
        fields=list(review.REQUIRED_FEED)
        if extra_color is not None:
            fields.append("color")
        with file.open("w", newline="", encoding="utf-8") as stream:
            writer=csv.writer(stream)
            writer.writerow(fields)
            for i,row in enumerate(rows):
                writer.writerow([row[k] for k in review.REQUIRED_FEED]+([extra_color[i]] if extra_color is not None else []))
        raw=file.read_bytes()
        return {1: (dict(feed=1,supplier_campaign="10240",provider_date=DAY,sha256=hashlib.sha256(raw).hexdigest(),bytes=len(raw),
                         parsed_records=len(rows),valid_mp_records=len(rows)),file)}
    def scan(self, rows, c=None, extra_color=None):
        c=c or candidate()
        m=self.feed(rows,extra_color)
        needed,keys=review.candidate_keys([c])
        records,ambiguous,report=review.scan_sources(m,needed,keys)
        return (records,ambiguous,m,report)
    def write_site(self, row, revision=17, captured=NOW):
        f=self.root/"snapshot.json"
        f.write_text(json.dumps(dict(schema="alaya-supplier-photo-evidence-v1",revision=revision,
                                     captured_at=captured.isoformat(),count=1,rows=[row])))
        return f
    def test_source_pair_is_review_only_without_site_snapshot(self):
        c=candidate()
        r,a,m,_=self.scan([feed_row(A,"CODE-1"),feed_row(B,"CODE-2")])
        result,previews=review.review([c],r,a,m,None)
        self.assertEqual(result["source_pair_passed"],1)
        self.assertEqual(result["current_binding_reviewable"],0)
        p=previews[0]
        self.assertEqual(p["status"],"source_only_no_current_site_snapshot")
        self.assertEqual(p["source_proof"]["expected"]["file_sha256"],m[1][0]["sha256"])
        self.assertEqual(p["source_proof"]["sibling"]["csv_record"],2)
        self.assertIsNone(p["site_binding"])
        self.assertEqual(result["production_mutations"],0)
    def test_current_binding_can_be_reviewed_but_taxonomy_is_never_assumed(self):
        r,a,m,_=self.scan([feed_row(A,"CODE-1"),feed_row(B,"CODE-2")])
        site=review.load_site_snapshot(self.write_site(site_row()),17,NOW)
        report,previews=review.review([candidate()],r,a,m,site)
        self.assertEqual(report["current_binding_reviewable"],1)
        self.assertEqual(previews[0]["status"],"current_binding_matches_taxonomy_review_required")
        self.assertEqual(previews[0]["site_binding"]["revision"],17)
    def test_changed_url_sku_or_source_and_unknown_colour_fail_closed(self):
        for field,value,expected in [("primary_image",URL.replace("example","different"),"current_site_identity_source_or_photo_changed"),
                                     ("sku",C,"current_site_identity_source_or_photo_changed"),
                                     ("sync_source","ajio","current_site_identity_source_or_photo_changed"),
                                     ("live_sku_count","2","current_site_duplicate_or_missing_sku"),
                                     ("image_source","owner-generated","current_site_identity_source_or_photo_changed"),
                                     ("name","Another Shirt","current_site_title_or_brand_differs"),
                                     ("colour","","current_site_colour_unconfirmed_or_differs")]:
            with self.subTest(field=field):
                site=review.load_site_snapshot(self.write_site(site_row(**{field:value})),17,NOW)
                self.assertEqual(review.site_match(candidate(),site),(expected,None))
    def test_stale_wrong_revision_and_tampered_snapshot_refused(self):
        with self.assertRaisesRegex(ValueError,"stale"):
            review.load_site_snapshot(self.write_site(site_row(),captured=NOW-dt.timedelta(minutes=16)),17,NOW)
        with self.assertRaisesRegex(ValueError,"different"):
            review.load_site_snapshot(self.write_site(site_row(),revision=16),17,NOW)
        row=site_row()
        row["primary_image"]="https://example.invalid/edited"
        with self.assertRaisesRegex(ValueError,"changed"):
            review.load_site_snapshot(self.write_site(row),17,NOW)
    def test_duplicate_colour_columns_require_agreement(self):
        r,a,m,stats=self.scan([feed_row(A,"CODE-1"),feed_row(B,"CODE-2")],extra_color=["Navy","Navy"])
        self.assertEqual(stats["duplicate_colour_header_segments"],1)
        self.assertIsNotNone(review.source_proof(candidate(),r,a,m)[0])
        r,a,m,_=self.scan([feed_row(A,"CODE-1"),feed_row(B,"CODE-2")],extra_color=["Red","Navy"])
        self.assertIn(A,a)
        self.assertEqual(review.source_proof(candidate(),r,a,m)[1],"conflicting_or_malformed_source_record")
    def test_different_styles_colours_or_codes_never_match(self):
        for override in [{"color":"Red"},{"brand":"Other"},{"name":"Other Shirt"},{"google_product_category":"Shoes"},{"product_code":"CODE-1"}]:
            b=feed_row(B,"CODE-2");b.update(override)
            r,a,m,_=self.scan([feed_row(A,"CODE-1"),b])
            self.assertIsNone(review.source_proof(candidate(),r,a,m)[0],override)
    def test_conflicting_duplicate_and_candidate_duplicates_refused(self):
        r,a,m,_=self.scan([feed_row(A,"CODE-1"),feed_row(B,"CODE-2"),feed_row(A,"CODE-3")])
        self.assertIn(A,a)
        self.assertIsNone(review.source_proof(candidate(),r,a,m)[0])
        r,a,m,_=self.scan([feed_row(A,"CODE-1"),feed_row(B,"CODE-2")])
        result,_=review.review([candidate(),candidate()],r,a,m,None)
        self.assertEqual(result["classification"]["duplicate_expected_sku_or_product_id"],2)
    def test_claimed_listing_and_exact_url_must_match_original(self):
        c=candidate()
        c["verified_listing_url"]=product_url(A)+"?unrecorded=1"
        r,a,m,_=self.scan([feed_row(A,"CODE-1"),feed_row(B,"CODE-2")],c)
        self.assertEqual(review.source_proof(c,r,a,m)[1],"source_listing_or_date_not_confirmed_in_claimed_segment")
        self.assertIsNone(review.photo_id(URL.replace("img.tatacliq.com","img.tatacliq.com.evil.invalid")))
        self.assertIsNone(review.photo_id(URL+"?x=1"))
        self.assertIsNone(review.listing_path(product_url(A)+"/unrelated",A))
    def test_hash_mismatch_aborts_complete_preview(self):
        m=self.feed([feed_row(A,"CODE-1"),feed_row(B,"CODE-2")])
        m[1][1].write_bytes(m[1][1].read_bytes().replace(b"Example Shirt",b"Changed Shirt"))
        needed,requested=review.candidate_keys([candidate()])
        with self.assertRaisesRegex(ValueError,"hash"):
            review.scan_sources(m,needed,requested)
    def test_manifest_requires_every_segment_and_recent_date(self):
        m=self.feed([feed_row(A,"CODE-1"),feed_row(B,"CODE-2")])
        audit=self.root/"audit.json"; mapping=self.root/"map.json"
        audit.write_text(json.dumps(dict(feed_segments=1,physical_source_manifest=[m[1][0]])))
        mapping.write_text(json.dumps({"1":str(m[1][1])}))
        self.assertEqual(len(review.read_manifest(audit,mapping,NOW)),1)
        mapping.write_text("{}")
        with self.assertRaises((ValueError, KeyError)):
            review.read_manifest(audit,mapping,NOW)
        mapping.write_text(json.dumps({"1":str(m[1][1])}))
        with self.assertRaisesRegex(ValueError,"older"):
            review.read_manifest(audit,mapping,NOW+dt.timedelta(days=3))

if __name__ == "__main__":
    unittest.main()
