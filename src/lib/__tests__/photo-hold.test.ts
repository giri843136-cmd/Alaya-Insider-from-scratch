import Database from 'better-sqlite3';
import {applyPhotoHold,previewPhotoHold,PhotoAction} from '../photo-hold';
let db:Database.Database;
beforeEach(()=>{
  db=new Database(':memory:');
  db.exec(`CREATE TABLE products(global_market_scope TEXT DEFAULT 'worldwide',id TEXT PRIMARY KEY,name TEXT,slug TEXT,primary_image TEXT,gallery_images TEXT,
    status TEXT,deleted_at TEXT,click_count INTEGER,updated_at TEXT);
    CREATE TABLE activity_logs(id TEXT,user_id TEXT,action TEXT,entity_type TEXT,entity_id TEXT,details TEXT)`);
  const add=db.prepare("INSERT INTO products(id,name,slug,primary_image,gallery_images,status,deleted_at,click_count,updated_at) VALUES(?,?,?,?,?,?,?,0,'initial')");
  const url=(id:number)=>'https://img.tatacliq.com/images/MP'+id+'_437Wx649H_01.jpeg';
  for(let i=0;i<30;i++)add.run('row'+i,'example','dress-mp'+(100000+i),url(900000+i),'[]','published',null);
  add.run('own','own','own-mp400001',url(900040),JSON.stringify([url(400001)]),'published',null);
  add.run('match','match','match-mp400002',url(400002),'[]','published',null);
  add.run('draft','draft','draft-mp400003',url(900041),'[]','draft',null);
  add.run('deleted','deleted','deleted-mp400004',url(900042),'[]','published','removed');
});
afterEach(()=>db.close());
const preview=(action:PhotoAction,batch='')=>previewPhotoHold(db,action,batch,'owner');
const apply=(p:ReturnType<typeof preview>,save=jest.fn())=>applyPhotoHold(db,p.action,p.batch,'owner',p.token,save);
test('pilot, restore and full hold preserve existing drafts, gallery and deleted rows',()=>{
  const p=preview('pilot');
  expect(p.count).toBe(25);
  const save=jest.fn();
  const result=apply(p,save);
  expect(JSON.parse(save.mock.calls[0][0]).entries).toHaveLength(25);
  expect(apply(preview('undo',result.batch)).after).toBe(32);
  expect(preview('hold').batches).toHaveLength(0);
  const all=apply(preview('hold'));
  expect(all.after).toBe(2);
  db.exec("UPDATE products SET updated_at='edited' WHERE id='row0'");
  expect(apply(preview('undo',all.batch)).count).toBe(29);
  expect(db.prepare("SELECT id FROM products WHERE status='draft' ORDER BY id").all()).toEqual([{id:'draft'},{id:'row0'}]);
});
test('failed recovery, changed evidence and changed user abort',()=>{
  const p=preview('hold');
  expect(()=>apply(p,jest.fn(()=>{throw Error('disk');}))).toThrow('disk');
  expect(preview('hold')).toEqual(p);
  expect(()=>applyPhotoHold(db,'hold','','another',p.token,jest.fn())).toThrow();
  db.exec("UPDATE products SET status='draft' WHERE id='row0'");
  expect(()=>apply(p)).toThrow();
  expect(preview('hold').count).toBe(29);
});

test('generic photo-hold undo cannot republish a scoped US-only draft',()=>{
 const batch=apply(preview('hold')).batch;
 db.prepare("UPDATE products SET global_market_scope='us_only' WHERE id='row0'").run();
 const held=preview('undo',batch);expect(held.count).toBe(29);
 apply(held);
 expect(db.prepare("SELECT status,global_market_scope FROM products WHERE id='row0'").get()).toEqual({status:'draft',global_market_scope:'us_only'});
});
