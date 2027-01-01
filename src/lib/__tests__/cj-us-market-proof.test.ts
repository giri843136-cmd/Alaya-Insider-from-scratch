import {cjUsImageBasename,validateCjUsProof} from '../cj-us-market-proof';
const now=Date.parse('2027-01-01T12:00:00Z');
const row={sku:'CJ-7889430-25838937222',name:'Exact Pumpkin',currency:'USD',current_price:19.99,global_affiliate_url:'https://www.dpbolvw.net/click-1234567-8765432'};
const proof={version:'alaya-cj-us-source-v1',program_id:'7889430',source_product_id:'25838937222',source_title:row.name,
 merchant_url:'https://abracadabranyc.com/products/exact-pumpkin',tracking_url:row.global_affiliate_url,image_url:'https://cdn.shopify.com/s/files/1/1199/8814/files/exact-pumpkin.jpg?v=123456',
 currency:'USD',effective_price:19.99,availability:'in_stock',source_archive_sha256:'a'.repeat(64),source_row_sha256:'b'.repeat(64),source_record_number:12,
 source_retrieved_at:'2027-01-01T11:50:00Z',provider_modified_at:'2027-01-01T10:00:00Z',program_observed_at:'2027-01-01T11:00:00Z',
 source_last_updated:'2026-12-31T10:00:00-08:00',media_id:'01234567-89ab-cdef-0123-456789abcdef',original_sha256:'c'.repeat(64),operator_attested:true};
test('accepts exact asserted programme, source fields and merchant image path',()=>{
 expect(validateCjUsProof(JSON.stringify(proof),row,now).errors).toEqual([]);
 expect(cjUsImageBasename(proof.image_url)).toBe('exact-pumpkin.jpg');
});
test.each([
 ['unrelated shared Shopify CDN',{image_url:'https://cdn.shopify.com/s/files/1/0000/1111/files/exact-pumpkin.jpg'}],
 ['encoded traversal',{image_url:'https://cdn.shopify.com/s/files/1/1199/8814/files/%2e%2e/x.jpg'}],
 ['unknown merchant',{merchant_url:'https://different.example/products/exact-pumpkin'}],
 ['unreviewed programme',{program_id:'123'}],
 ['wrong exact variant',{source_title:'Different pumpkin'}],
 ['mismatched price',{effective_price:12}],
 ['stale source',{provider_modified_at:'2026-12-29T10:00:00Z'}],
 ['wrong tracking',{tracking_url:'https://www.dpbolvw.net/click-1-2'}],
 ['unknown image bytes',{original_sha256:'bad'}],
 ['no source permission attestation',{operator_attested:false}],
])('rejects %s',(_label,patch)=>expect(validateCjUsProof(JSON.stringify({...proof,...patch}),row,now).proof).toBeNull());
test('rejects identity reassignment and unsupported currency',()=>{
 expect(validateCjUsProof(JSON.stringify(proof),{...row,sku:'CJ-7889430-123'},now).proof).toBeNull();
 expect(validateCjUsProof(JSON.stringify(proof),{...row,currency:'INR'},now).proof).toBeNull();
});
