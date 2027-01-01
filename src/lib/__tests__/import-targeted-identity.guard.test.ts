/**
 * Large-catalogue single-shot memory safety. The observed 900 MiB limit is
 * never changed. Reported RSS is controlled ONLY in route-gate tests to replay
 * the measured serving baseline; actual native RSS measurements are a separate
 * benchmark. Real SQLite catalogue, parser, preview and apply run here.
 */
import Database from 'better-sqlite3';
import * as importApply from '@/lib/import-apply';
import {buildIdentityMaps,buildTargetedIdentityMaps,estimateImportMiB,estimateTargetedImportMiB,safeTargetedChunkSize,targetedTransactionReserveMiB} from '@/lib/import-apply';
import {normalizeTitleKey} from '@/lib/product-import';

const SECRET='targeted-identity-test-secret-1234567890';
const tmpDbPath=require('os').tmpdir()+`/alaya-targeted-identity-${Date.now()}.db`;
process.env.AUTH_SECRET=SECRET;
process.env.NODE_ENV='test';
process.env.DATABASE_PATH=tmpDbPath;
process.env.ADMIN_SEED_PASSWORD='test-admin-seed-password-123';
const holder:{auth:string|null}={auth:null};
jest.mock('next/headers',()=>({headers:jest.fn(async()=>({get:(k:string)=>k.toLowerCase()==='authorization'?holder.auth:null})),cookies:jest.fn(async()=>({get:()=>undefined}))}));
jest.mock('@/lib/init',()=>({ensureDbReady:()=>{}}));
jest.mock('uuid',()=>({v4:()=>`u-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`}));
let route:typeof import('@/app/api/admin/products/import/route');
const dbh=()=>new Database(tmpDbPath);
const LIMIT=900, BASELINE=806.4, MIB=1024*1024, CATALOGUE=60671;
function snapshot(){
 const d=dbh();
 try{return {products:(d.prepare('SELECT COUNT(*) n FROM products').get() as {n:number}).n,logs:(d.prepare('SELECT COUNT(*) n FROM activity_logs').get() as {n:number}).n,brands:(d.prepare('SELECT COUNT(*) n FROM brands').get() as {n:number}).n};}
 finally{d.close();}
}
async function call(csv:string,preview=false){
 const response=await route.POST(new Request('http://localhost/api/admin/products/import'+(preview?'?preview=1':''),{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({csv})}) as never);
 return {status:response.status,body:await response.json()};
}
beforeAll(async()=>{
 const {initializeDatabase,seedRoles,seedAdmin}=await import('@/lib/schema');
 initializeDatabase();seedRoles();seedAdmin();
 const d=dbh();d.prepare("UPDATE users SET updated_at='2026-01-01 00:00:00' WHERE username='admin'").run();
 const admin=d.prepare("SELECT id,email FROM users WHERE username='admin'").get() as {id:string;email:string};
 d.exec("INSERT INTO brands(id,name,slug) VALUES('target-brand','Targeted Brand','targeted-brand');INSERT INTO categories(id,name,slug,parent_id) VALUES('target-category','Targeted Category','targeted-category',NULL)");
 const add=d.prepare("INSERT INTO products(id,name,slug,status,deleted_at,brand_id,category_id,india_affiliate_url,us_affiliate_url,affiliate_url,global_affiliate_url) VALUES(?,?,?,?,?,'target-brand','target-category',?,?,?,?)");
 d.transaction(()=>{
  add.run('alive1','Known Title — Alpha','known-alpha','published',null,'https://amazon.in/dp/B000000001','','','');
  add.run('alive2','Known Title Alpha','known-alpha-duplicate','draft',null,'https://amazon.in/dp/B000000001','','','');
  add.run('alive3','Exact US Product','exact-us','published',null,'','https://amazon.com/gp/product/B000000002','','');
  add.run('dead1','Binned Product','binned-product','archived','2026-01-01','','','https://amazon.in/dp/B000000003','');
  add.run('legacy1','Legacy Link Product','legacy-link','published',null,'','','https://amazon.in/dp/B000000004','https://amazon.com/dp/B000000005');
  for(let i=5;i<CATALOGUE;i++){
   const asin='B'+String(i+100).padStart(9,'0');
   const direct='https://merchant.example/products/synthetic-'+i;
   add.run('fixture-'+i,'Synthetic Product Regular Fit Variant '+i,'synthetic-'+i,i%17===0?'archived':'published',i%17===0?'2026-01-01':null,i%7===0?'https://amazon.in/dp/'+asin:'',i%11===0?'https://amazon.com/dp/'+asin:'',direct,direct);
  }
 })();
 d.close();
 holder.auth='Bearer '+require('jsonwebtoken').sign({id:admin.id,email:admin.email,role:'super_admin'},SECRET,{expiresIn:'1h'});
 route=await import('@/app/api/admin/products/import/route');
},60000);
const targets=[
 {name:'KNOWN TITLE ALPHA',slug:'known-alpha',india_asin:'B000000001',us_asin:''},
 {name:'Exact US Product',slug:'exact-us',india_asin:'',us_asin:'B000000002'},
 {name:'Binned Product',slug:'binned-product',india_asin:'B000000003',us_asin:''},
 {name:'Legacy Link Product',slug:'legacy-link',india_asin:'B000000005',us_asin:''},
 {name:'Unseen new title',slug:'new-title',india_asin:'',us_asin:''},
];
test('bounded maps retain precisely the requested first-owner keys, including archived and legacy aliases in a 60,671-row DB',()=>{
 const d=dbh();
 try{
  const full=buildIdentityMaps(d),bounded=buildTargetedIdentityMaps(d,{rows:targets});
  for(const row of targets){
   const title=normalizeTitleKey(row.name);
   expect(bounded.aliveByTitle.get(title)).toEqual(full.aliveByTitle.get(title));
   expect(bounded.deletedByTitle.get(title)).toEqual(full.deletedByTitle.get(title));
   expect(bounded.deletedBySlug?.get(row.slug)).toEqual(full.deletedBySlug?.get(row.slug));
   for(const side of ['aliveByIndiaAsin','deletedByIndiaAsin'] as const)expect(bounded[side].get(row.india_asin)).toEqual(full[side].get(row.india_asin));
   for(const side of ['aliveByUsAsin','deletedByUsAsin'] as const)expect(bounded[side].get(row.us_asin)).toEqual(full[side].get(row.us_asin));
  }
  expect(bounded.aliveByTitle.get('known title alpha')?.id).toBe('alive1');
  expect(bounded.deletedBySlug?.get('binned-product')?.id).toBe('dead1');
  expect(bounded.aliveByIndiaAsin.get('B000000005')?.id).toBe('legacy1');
  const size=(x:ReturnType<typeof buildIdentityMaps>)=>Object.values(x).reduce((n,m)=>n+(m?.size||0),0);
  expect(size(full)).toBeGreaterThan(60000);
  expect(size(bounded)).toBeLessThanOrEqual(7*targets.length);
  expect(()=>buildTargetedIdentityMaps(d,{rows:Array.from({length:251},()=>targets[0])})).toThrow(/bounded SQLite/);
 }finally{d.close();}
});
test('conservative bounded budget fits measured 806.4 MiB only when headroom exists; legacy estimate stays unchanged',()=>{
 const legacy=estimateImportMiB(68,CATALOGUE),target=estimateTargetedImportMiB(68,CATALOGUE);
 expect(legacy).toBe(98.4);expect(BASELINE+legacy).toBeGreaterThan(LIMIT);
 expect(target).toBeGreaterThan(60);expect(BASELINE+target).toBeLessThan(LIMIT);
 expect(targetedTransactionReserveMiB(68,CATALOGUE)).toBeGreaterThan(30);
 const safe=safeTargetedChunkSize(CATALOGUE,LIMIT,BASELINE);
 expect(safe).toBeGreaterThanOrEqual(68);expect(safe).toBeLessThanOrEqual(250);
 expect(BASELINE+estimateTargetedImportMiB(safe,CATALOGUE)).toBeLessThanOrEqual(LIMIT);
 expect(safeTargetedChunkSize(CATALOGUE,LIMIT,890)).toBe(0);
 expect(estimateTargetedImportMiB(251,CATALOGUE)).toBe(Infinity);
});
function creates(n:number){
 const header='name,category,brand,sku,slug,status,current_price,currency,global_affiliate_url';
 return header+'\n'+Array.from({length:n},(_,i)=>`Fresh Bounded Item ${i},Targeted Category,${i===0?'New Bounded Brand':'Targeted Brand'},bounded-${i},bounded-${i},draft,125,INR,https://merchant.example/products/bounded-${i}`).join('\n')+'\n';
}
function memorySpy(read:()=>number){
 const actual=process.memoryUsage.bind(process);
 return jest.spyOn(process,'memoryUsage').mockImplementation(()=>({...actual(),rss:Math.round(read()*MIB)}));
}
test('real preview then apply 68 creates at replayed production RSS without exceeding 900 MiB, with exact counts and brands',async()=>{
 process.env.IMPORT_MEM_BUDGET_MIB=String(LIMIT);
 const spy=memorySpy(()=>BASELINE);
 try{
  const before=snapshot(),csv=creates(68);
  const pre=await call(csv,true);expect(pre.status).toBe(200);expect(pre.body.counts['would-insert']).toBe(68);expect(pre.body.counts['would-update']).toBe(0);
  expect(pre.body.brandsCreated).toEqual(['New Bounded Brand']);expect(snapshot()).toEqual(before);
  const apply=await call(csv);expect(apply.status).toBe(200);expect(apply.body.created).toBe(68);expect(apply.body.updated).toBe(0);expect(apply.body.failed).toBe(0);
  expect(snapshot()).toEqual({products:before.products+68,logs:before.logs+68,brands:before.brands+1});
 }finally{spy.mockRestore();delete process.env.IMPORT_MEM_BUDGET_MIB;}
},30000);
test('runtime RSS spike and higher baseline still refuse before writes, and explicit batch retains old full guard',async()=>{
 process.env.IMPORT_MEM_BUDGET_MIB=String(LIMIT);
 const before=snapshot();
 let spy=memorySpy(()=>890);
 try{const high=await call(creates(68));expect(high.status).toBe(413);expect(high.body.error).toMatch(/pre-flight memory budget/);expect(snapshot()).toEqual(before);}
 finally{spy.mockRestore();}
 let calls=0;spy=memorySpy(()=>++calls<=2?BASELINE:890);
 try{const spike=await call(creates(68));expect(spike.status).toBe(413);expect(spike.body.error).toMatch(/stopped before writes/);expect(snapshot()).toEqual(before);}
 finally{spy.mockRestore();}
 spy=memorySpy(()=>BASELINE);
 try{
  const response=await route.POST(new Request('http://localhost/api/admin/products/import?batch=1',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({csv:creates(68)})}) as never);
  expect(response.status).toBe(413);expect(snapshot()).toEqual(before);
 }finally{spy.mockRestore();}
 // The cached statement must be released after mid-scan refusal. The next
 // independent accepted preview and apply use the same DB/statement safely.
 spy=memorySpy(()=>802.7);
 try{
  const fresh='name,category,brand,sku,slug,status,global_affiliate_url\nFresh After Memory Refusal,Targeted Category,Targeted Brand,after-refusal,after-refusal,draft,https://merchant.example/products/after-refusal\n';
  const preview=await call(fresh,true);expect(preview.status).toBe(200);expect(preview.body.counts['would-insert']).toBe(1);expect(snapshot()).toEqual(before);
  const accepted=await call(fresh);expect(accepted.status).toBe(200);expect(accepted.body.created).toBe(1);expect(accepted.body.failed).toBe(0);
  expect(snapshot()).toEqual({products:before.products+1,logs:before.logs+1,brands:before.brands});
 }finally{spy.mockRestore();delete process.env.IMPORT_MEM_BUDGET_MIB;}
},30000);
test('targeted preview/apply preserves live ASIN update, title-only adoption, archived slug restoration and title ambiguity',async()=>{
 process.env.IMPORT_MEM_BUDGET_MIB=String(LIMIT);
 const spy=memorySpy(()=>802.7);
 const before=snapshot();
 try{
  const csv='name,category,brand,india_asin,slug,status,current_price\nKnown Title Alpha Updated,Targeted Category,Targeted Brand,B000000001,,draft,199\nBinned Product,Targeted Category,Targeted Brand,B000000003,binned-product,draft,299\nLegacy Link Product,Targeted Category,Targeted Brand,,,draft,399\nExact US Product,Targeted Category,Targeted Brand,B999999999,,draft,499\n';
  const preview=await call(csv,true);expect(preview.status).toBe(200);
  // The original full-map path is still intact. Re-run the exact same
  // rollback-only preview through it with sufficient measured RSS headroom.
  spy.mockRestore();
  const oldRss=memorySpy(()=>100);
  const fullPath=jest.spyOn(importApply,'supportsTargetedIdentity').mockReturnValue(false);
  try{
   const legacy=await call(csv,true);expect(legacy.status).toBe(200);
   expect(preview.body.counts).toEqual(legacy.body.counts);
   expect(preview.body.rowNumbers).toEqual(legacy.body.rowNumbers);
   expect(preview.body.rows).toEqual(legacy.body.rows);
   expect(snapshot()).toEqual(before);
  }finally{fullPath.mockRestore();oldRss.mockRestore();}
  // The legacy preview calls the rescued no-key row "malformed-row" even
  // though the actual row outcome succeeds. Do not change that label here.
  const replay=memorySpy(()=>802.7);
  try{
  expect(preview.body.counts['would-update']).toBe(2);expect(preview.body.counts['title-ambiguity']).toBe(1);expect(preview.body.counts['malformed-row']).toBe(1);
  expect(preview.body.rows.find((r:{line:number})=>r.line===4)).toMatchObject({ok:true,updated:true,productId:'legacy1'});
  expect(snapshot()).toEqual(before);
  const applied=await call(csv);expect(applied.status).toBe(200);expect(applied.body.updated).toBe(3);expect(applied.body.created).toBe(0);expect(applied.body.failed).toBe(1);
  const d=dbh();
  try{
   expect(d.prepare("SELECT name FROM products WHERE id='alive1'").get()).toEqual({name:'Known Title Alpha Updated'});
   expect(d.prepare("SELECT deleted_at FROM products WHERE id='dead1'").get()).toEqual({deleted_at:null});
   expect(d.prepare("SELECT current_price FROM products WHERE id='legacy1'").get()).toEqual({current_price:399});
   expect(d.prepare("SELECT name FROM products WHERE id='alive2'").get()).toEqual({name:'Known Title Alpha'});
  }finally{d.close();}
  }finally{replay.mockRestore();}
 }finally{spy.mockRestore();delete process.env.IMPORT_MEM_BUDGET_MIB;}
},30000);
