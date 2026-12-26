import {atelierPhotos} from '../discovery/atelier-photos';
import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {indexPhotoPage} from '../discovery/photo-sync';
import {getImageIndex,invalidateImageIndex} from '../discovery/vector-index';
import {LOCAL_IMAGE_MODEL} from '../discovery/provider';
import {fetchRemoteImage} from '../image-intake';
import {atelierFile} from '../atelier-assets';
import {fittingFiles} from '../fitted-outfit';

let mockDb:Database.Database;
jest.mock('../db',()=>({__esModule:true,default:()=>mockDb}));
jest.mock('../image-intake',()=>({fetchRemoteImage:jest.fn()}));
beforeEach(()=>{
  mockDb=new Database(':memory:');
  mockDb.exec(`CREATE TABLE products(id TEXT PRIMARY KEY,slug TEXT UNIQUE,name,primary_image,gallery_images,
    status DEFAULT 'published',deleted_at);
    CREATE TABLE catalogue_revision(revision); INSERT INTO catalogue_revision VALUES(1);
    CREATE TABLE discovery_cache(kind,subject,provider,model,dim,vector,inputs,created_at,PRIMARY KEY(kind,subject,provider,model))`);
  invalidateImageIndex();
});
afterEach(()=>{mockDb.close();jest.resetAllMocks();});
const index=()=>getImageIndex('local',LOCAL_IMAGE_MODEL).products.map(p=>p.slug);
const insert=(key:string,url:string)=>mockDb.prepare('INSERT INTO products(id,slug,name,primary_image) VALUES (?,?,?,?)').run(key,key,key,url);
test('a new image, replacement and archive take effect even after the index warmed up',async()=>{
  expect(index()).toEqual([]);
  insert('a','/images/products/bo-beosound-a1.jpg');
  expect((await indexPhotoPage(mockDb)).indexed).toBe(1);
  mockDb.exec('UPDATE catalogue_revision SET revision=revision+1');
  expect(index()).toEqual(['a']);
  mockDb.exec("UPDATE products SET primary_image='/images/products/muji-humidifier.jpg';UPDATE catalogue_revision SET revision=revision+1");
  expect(index()).toEqual([]);
  expect((await indexPhotoPage(mockDb)).indexed).toBe(1);
  expect((await indexPhotoPage(mockDb)).indexed).toBe(0);
  invalidateImageIndex();
  expect(index()).toEqual(['a']);
  mockDb.exec("UPDATE products SET deleted_at='today';UPDATE catalogue_revision SET revision=revision+1");
  expect(index()).toEqual([]);
});
test('walks past conflicting photos, unapproved sites and unavailable photos to a permitted supplier',async()=>{
  insert('a-mp1234567','https://img.tatacliq.com/MP7654321_file.jpeg');
  insert('b','https://not-approved.invalid/file.jpg');
  insert('c','https://img.tatacliq.com/bad.jpg');
  insert('d','https://img.tatacliq.com/good.jpg');
  const fetch=jest.mocked(fetchRemoteImage);
  fetch.mockResolvedValueOnce({ok:false,reason:'not available'}).mockResolvedValueOnce({
    ok:true,bytes:fs.readFileSync('public/images/products/bo-beosound-a1.jpg'),mime:'image/jpeg'
  });
  const first=await indexPhotoPage(mockDb,'',2);
  expect(first.next).toBe('b');
  expect(fetch).not.toHaveBeenCalled();
  expect((await indexPhotoPage(mockDb,first.next)).indexed).toBe(1);
  expect(index()).toEqual(['d']);
  await indexPhotoPage(mockDb);
  expect(fetch).toHaveBeenCalledTimes(2);
});
test('asset discovery is limited to the operator directory and one coherent rig',()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'rig-check-'));
  try{
    fs.mkdirSync(path.join(root,'products'));
    fs.writeFileSync(path.join(root,'products','a.glb'),Buffer.alloc(24));
    expect(atelierFile('products','a',root)).toBeTruthy();
    expect(atelierFile('products','../a',root)).toBeNull();
    expect(atelierFile('../','a',root)).toBeNull();
    const items=['a','b'].map(slug=>({slug,name:slug,image:'',role:'dress' as const,shade:''}));
    expect(fittingFiles(items,false,['@a','b'])).toEqual([]);
    expect(fittingFiles(items,false,['@a','@b'])).toHaveLength(3);
  }finally{fs.rmSync(root,{recursive:true,force:true});}
});

import {supplierSlice,validSubmission} from '../discovery/supplier-index';
test('trusted importer only offers approved images, rechecks replacements, and invalidates live results',()=>{
  const source='https://img.tatacliq.com/MP1234567_1.jpg';
  const vector=[1,...Array(62).fill(0)];
  insert('a-mp1234567',source);
  insert('b-mp9999999',source);
  insert('c','https://example.net/other.jpg');
  insert('d','/images/products/sample.jpg');
  const first=supplierSlice(mockDb,'',[]);
  expect(first.pending).toEqual([{slug:'a-mp1234567',source}]);
  expect(index()).toEqual([]);
  const submission={slug:'a-mp1234567',source,vector};
  expect(validSubmission({...submission,vector:[NaN]})).toBe(false);
  expect(validSubmission({...submission,source:'https://img.tatacliq.com.other.net/x'})).toBe(false);
  expect(supplierSlice(mockDb,first.next,[submission]).saved).toBe(1);
  expect(index()).toEqual(['a-mp1234567']);
  expect(supplierSlice(mockDb,'',[]).pending).toEqual([]);
  mockDb.exec("UPDATE products SET primary_image=replace(primary_image,'_1.jpg','_2.jpg')");
  expect(supplierSlice(mockDb,'',[submission]).saved).toBe(0);
  expect(supplierSlice(mockDb,'',[{...submission,source:source.replace('_1','_2'),vector:null}]).pending).toEqual([]);
  mockDb.exec("UPDATE products SET primary_image=replace(primary_image,'_2.jpg','_3.jpg')");
  expect(supplierSlice(mockDb,'',[]).pending).toHaveLength(1);
  mockDb.exec("UPDATE products SET deleted_at='now'");
  expect(supplierSlice(mockDb,'',[{...submission,source:source.replace('_1','_3')}]).saved).toBe(0);
});

test('recovers only existing exact supplier filenames and drops stale matches after an import',async()=>{
  mockDb.exec('ALTER TABLE catalogue_revision ADD COLUMN singleton INTEGER DEFAULT 1');
  const a='https://img.tatacliq.com/images/i2/437Wx649H/MP000000012345678_437Wx649H_123.jpeg';
  const b=a.replace('12345678','87654321');
  insert('dress-mp000000012345678',b);
  insert('sibling-mp000000087654321',a);
  const {photoResolver,listingPhoto}=require('../supplier-photo-lookup');
  const {supplierSlice}=require('../discovery/supplier-index');
  const {indexCoverage}=require('../discovery/vector-index');
  const first=supplierSlice(mockDb,'',[]);
  expect(first.pending).toEqual([{slug:'dress-mp000000012345678',source:a},{slug:'sibling-mp000000087654321',source:b}]);
  const results=first.pending.map((x:{slug:string;source:string})=>({...x,vector:new Array(63).fill(.1)}));
  expect(supplierSlice(mockDb,'',results).saved).toBe(2);
  expect(index().sort()).toEqual(['dress-mp000000012345678','sibling-mp000000087654321']);
  expect(indexCoverage().image.indexed).toBe(2);
  const row=mockDb.prepare("SELECT * FROM products WHERE slug LIKE 'dress-%'").get() as {slug:string;primary_image:string};
  expect(row.primary_image).toBe(b);
  const resolve=photoResolver(mockDb);
  expect(resolve(row)).toBe(a);
  const project = listingPhoto(mockDb);
  expect(project(row).primary_image).toBe(a);
  expect(row.primary_image).toBe(b);
  mockDb.exec("UPDATE products SET status='draft' WHERE slug LIKE 'sibling-%';UPDATE catalogue_revision SET revision=revision+1");
  expect(resolve(row)).toBe('');
  expect(project(row).primary_image).toBe('');
  expect(photoResolver(mockDb)(row)).toBe('');
  expect(supplierSlice(mockDb,'',results).saved).toBe(0);
  expect(index()).toEqual([]);
  expect(indexCoverage().image.indexed).toBe(0);
});

test('recovers exact gallery-only evidence and never guesses a supplier URL',()=>{
  const {photoResolver,listingPhoto}=require('../supplier-photo-lookup');
  const correct='https://img.tatacliq.com/MP000000001234567_300Wx400H_01.jpeg';
  const wrong='https://img.tatacliq.com/MP000000007654321_300Wx400H_01.jpeg';
  insert('target-mp000000001234567',wrong);
  insert('source','/local/cover.jpg');
  mockDb.prepare('UPDATE products SET gallery_images=? WHERE slug=?').run(JSON.stringify([correct]),'source');
  const target=mockDb.prepare("SELECT * FROM products WHERE slug LIKE 'target-%'").get() as {slug:string;primary_image:string;gallery_images:string};
  const photo=listingPhoto(mockDb);
  expect(photo(target).primary_image).toBe(correct);
  expect(photo({...target,primary_image:''}).primary_image).toBe(correct);
  expect(photoResolver(mockDb)({slug:'missing-mp000000099999999',primary_image:wrong})).toBe('');
  // No mutation and no resurrection after the only exact source is withdrawn.
  expect(mockDb.prepare("SELECT primary_image FROM products WHERE slug LIKE 'target-%'").get()).toEqual({primary_image:wrong});
  mockDb.exec("UPDATE products SET status='draft' WHERE slug='source'");
  expect(photo(target).primary_image).toBe('');
  expect(photoResolver(mockDb)({slug:'target-mp000000001234567',primary_image:'',gallery_images:JSON.stringify([correct])})).toBe(correct);
});

test('starter photos match only the current published source and local descriptor space',()=>{
  const [slug,source]=atelierPhotos[0];
  insert(slug,source);
  expect(index()).toEqual([slug]);
  expect(getImageIndex('other','different').products).toHaveLength(0);
  mockDb.prepare('UPDATE products SET primary_image=?').run('/images/replaced.webp');
  invalidateImageIndex();
  expect(index()).toEqual([]);
  mockDb.prepare("UPDATE products SET primary_image=?,status='draft'").run(source);
  invalidateImageIndex();
  expect(index()).toEqual([]);
});

test('all starter descriptors have 63 finite normalised values and unique products',()=>{
  expect(new Set(atelierPhotos.map(([slug])=>slug)).size).toBe(atelierPhotos.length);
  for(const [,,encoded] of atelierPhotos){
    const bytes=Buffer.from(encoded,'base64');
    expect(bytes.length).toBe(63*4);
    expect(Math.hypot(...Array.from({length:63},(_,i)=>bytes.readFloatLE(4*i)))).toBeCloseTo(1,5);
  }
});
