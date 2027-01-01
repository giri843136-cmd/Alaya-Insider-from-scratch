import Database from 'better-sqlite3';
import {createHash} from 'node:crypto';
import {validateCjUsMedia} from '../cj-us-market-media';
import {openServedMedia} from '../media-serve';
jest.mock('../media-serve',()=>({openServedMedia:jest.fn()}));
const user='owner',now=Date.parse('2027-01-01T12:00:00Z'),media='01234567-89ab-cdef-0123-456789abcdef',filename=media+'.jpg',url='/api/uploads/'+filename;
const bytes=Buffer.from([255,216,255,1,2,3]);
const digest=createHash('sha256').update(bytes).digest('hex');
const base={sku:'CJ-7889430-25838937222',name:'Exact Pumpkin',currency:'USD',current_price:19.99,global_affiliate_url:'https://www.dpbolvw.net/click-101934675-8765432?url='+encodeURIComponent('https://abracadabranyc.com/products/exact-pumpkin?variant=25838937222'),global_affiliate_network:'CJ Affiliate',global_store_label:'Abracadabra NYC',primary_image:url,thumbnail:url,gallery_images:'[]',image_source:'supplier-permissioned'};
const proof={version:'alaya-cj-us-source-v1',program_id:'7889430',source_product_id:'25838937222',source_title:base.name,merchant_url:'https://abracadabranyc.com/products/exact-pumpkin?variant=25838937222',tracking_url:base.global_affiliate_url,image_url:'https://cdn.shopify.com/s/files/1/1199/8814/products/exact-pumpkin.jpg?v=123456',currency:'USD',effective_price:19.99,availability:'in_stock',source_archive_sha256:'a'.repeat(64),source_row_sha256:'b'.repeat(64),source_record_number:12,source_retrieved_at:'2027-01-01T11:50:00Z',provider_modified_at:'2027-01-01T10:00:00Z',program_observed_at:'2027-01-01T11:00:00Z',source_last_updated:'2026-12-31T10:00:00-08:00',media_id:media,original_sha256:digest,operator_attested:true};
const rawFields=Array<string>(87).fill('');
Object.assign(rawFields,{0:'Abracadabra NYC',1:'https://abracadabranyc.com/',2:'Shopify Feed via ExportFeed',3:proof.source_last_updated,4:proof.source_product_id,5:proof.source_title,6:'A simple fictional seasonal decoration for display.',7:proof.tracking_url,9:proof.image_url,12:'in_stock',15:'19.99 USD',25:'Example Brand',42:'123456'});
const rawRecord=Buffer.from(rawFields.map(v=>'"'+v.replace(/"/g,'""')+'"').join(',')+'\n');
Object.assign(proof,{source_header_sha256:'3cbb0db1767aefe60b9bdbe8b0ec445498aabe908df6c206bfe9cee6f58e534d',source_record_base64:rawRecord.toString('base64'),source_row_sha256:createHash('sha256').update(rawRecord).digest('hex'),physical_line_end:12});
const row={...base,global_market_evidence:JSON.stringify(proof)};
let db:Database.Database;
beforeEach(()=>{
 db=new Database(':memory:');
 db.exec('CREATE TABLE media(id TEXT,filename TEXT,original_name TEXT,mime_type TEXT,file_size INTEGER,url TEXT,source TEXT,uploaded_by TEXT)');
 db.prepare('INSERT INTO media VALUES(?,?,?,?,?,?,?,?)').run(media,filename,'exact-pumpkin.jpg','image/jpeg',bytes.length,url,'supplier-permissioned',user);
 (openServedMedia as jest.Mock).mockReturnValue({ok:true,mime:'image/jpeg',buffer:bytes});
});
afterEach(()=>db.close());
test('binds exact verified local original to the authenticated reviewer and source digest',()=>{
 expect(validateCjUsMedia(db,row,user,now)).toEqual([]);
 expect(openServedMedia).toHaveBeenCalledWith(filename);
});
test('refuses external media, different uploader, other gallery and changed bytes',()=>{
 expect(validateCjUsMedia(db,{...row,primary_image:proof.image_url},user,now)).not.toEqual([]);
 expect(validateCjUsMedia(db,row,'another',now)).not.toEqual([]);
 expect(validateCjUsMedia(db,{...row,gallery_images:'["https://example.com/wrong.jpg"]'},user,now)).not.toEqual([]);
 (openServedMedia as jest.Mock).mockReturnValue({ok:true,mime:'image/jpeg',buffer:Buffer.from([255,216,255,1,2,4])});
 expect(validateCjUsMedia(db,row,user,now)).not.toEqual([]);
});
test('refuses mismatched permission or exact source filename',()=>{
 db.prepare("UPDATE media SET source='unverified'").run();
 expect(validateCjUsMedia(db,row,user,now)).not.toEqual([]);
 db.prepare("UPDATE media SET source='supplier-permissioned',original_name='different-pumpkin.jpg'").run();
 expect(validateCjUsMedia(db,row,user,now)).not.toEqual([]);
});
