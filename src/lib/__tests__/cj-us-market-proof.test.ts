import {createHash} from 'node:crypto';
import {cjUsImageBasename,validateCjUsProof} from '../cj-us-market-proof';
const now=Date.parse('2027-01-01T12:00:00Z');
const row={sku:'CJ-7889430-25838937222',name:'Exact Pumpkin',currency:'USD',current_price:19.99,global_affiliate_url:'https://www.dpbolvw.net/click-101934675-8765432?url='+encodeURIComponent('https://abracadabranyc.com/products/exact-pumpkin?variant=25838937222'),global_affiliate_network:'CJ Affiliate',global_store_label:'Abracadabra NYC'};
const proof={version:'alaya-cj-us-source-v1',program_id:'7889430',source_product_id:'25838937222',source_title:row.name,
 merchant_url:'https://abracadabranyc.com/products/exact-pumpkin?variant=25838937222',tracking_url:row.global_affiliate_url,image_url:'https://cdn.shopify.com/s/files/1/1199/8814/files/exact-pumpkin.jpg?v=123456',
 currency:'USD',effective_price:19.99,availability:'in_stock',source_archive_sha256:'a'.repeat(64),source_row_sha256:'b'.repeat(64),source_record_number:12,
 source_retrieved_at:'2027-01-01T11:50:00Z',provider_modified_at:'2027-01-01T10:00:00Z',program_observed_at:'2027-01-01T11:00:00Z',
 source_last_updated:'2026-12-31T10:00:00-08:00',media_id:'01234567-89ab-cdef-0123-456789abcdef',original_sha256:'c'.repeat(64),operator_attested:true};
const rawFields=Array<string>(87).fill('');
Object.assign(rawFields,{0:'Abracadabra NYC',1:'https://abracadabranyc.com/',2:'Shopify Feed via ExportFeed',3:proof.source_last_updated,4:proof.source_product_id,5:proof.source_title,6:'A simple fictional seasonal decoration for display.',7:proof.tracking_url,9:proof.image_url,12:'in_stock',15:'19.99 USD',25:'Example Brand',42:'123456'});
const rawRecord=Buffer.from(rawFields.map(v=>'"'+v.replace(/"/g,'""')+'"').join(',')+'\n');
Object.assign(proof,{source_header_sha256:'3cbb0db1767aefe60b9bdbe8b0ec445498aabe908df6c206bfe9cee6f58e534d',source_record_base64:rawRecord.toString('base64'),source_row_sha256:createHash('sha256').update(rawRecord).digest('hex'),physical_line_end:12});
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
 ['raw row corrupted',{source_record_base64:'Yg=='}],
 ['wrong header',{source_header_sha256:'d'.repeat(64)}],
 ['wrong tracking',{tracking_url:'https://www.dpbolvw.net/click-1-2'}],
 ['unknown image bytes',{original_sha256:'bad'}],
 ['no source permission attestation',{operator_attested:false}],
])('rejects %s',(_label,patch)=>expect(validateCjUsProof(JSON.stringify({...proof,...patch}),row,now).proof).toBeNull());
test('rejects identity reassignment and unsupported currency',()=>{
 expect(validateCjUsProof(JSON.stringify(proof),{...row,sku:'CJ-7889430-123'},now).proof).toBeNull();
 expect(validateCjUsProof(JSON.stringify(proof),{...row,currency:'INR'},now).proof).toBeNull();
});
