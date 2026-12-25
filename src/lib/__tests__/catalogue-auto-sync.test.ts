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
