// Isolated render regression. No access to production, network or project DB.
const assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript'),{DatabaseSync}=require('node:sqlite'), React=require('react'),{renderToStaticMarkup}=require('react-dom/server')
const path='src/app/(public)/category/[...slug]/page.tsx'
const source=fs.readFileSync(process.argv[2]||path,'utf8')
const compiled=ts.transpileModule(source,{fileName:'page.tsx',compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX},reportDiagnostics:true})
assert.equal(compiled.diagnostics.length,0)
const db=new DatabaseSync(':memory:')
db.exec(`CREATE TABLE categories(id INTEGER PRIMARY KEY, slug TEXT, parent_id INTEGER, name TEXT, description TEXT, image TEXT,sort_order INTEGER);
INSERT INTO categories VALUES (1,'fashion',NULL,'Fashion','','',0),(2,'empty',NULL,'Empty','','',0),(3,'test',NULL,'Test','','',0);
CREATE TABLE brands(id INTEGER,name TEXT,slug TEXT);
CREATE TABLE products(id INTEGER PRIMARY KEY,slug TEXT,name TEXT,brand_id INTEGER,category_id INTEGER,subcategory_id INTEGER,status TEXT,deleted_at TEXT,is_featured INTEGER,created_at TEXT);
WITH RECURSIVE seq(n) AS (VALUES(1) UNION ALL SELECT n+1 FROM seq WHERE n<54349)
INSERT INTO products SELECT n,'p-'||n,'Test '||n,NULL,1,NULL,'published',NULL,0,'2026-01-01' FROM seq;
INSERT INTO products VALUES(60000,'a','A',NULL,1,NULL,'draft',NULL,1,NULL),(60001,'b','B',NULL,1,NULL,'published','deleted',1,NULL),(60002,'c','C',NULL,3,NULL,'published',NULL,1,NULL);`)
const mod={},fail=()=>{throw new Error('not-found')},noop=()=>null
const stubs={default:noop,lookupCategoryRedirect:noop,ensureDbReady:noop,hasLiveProduct:()=>true,getLiveCategoryIndex:()=>({}),getPromotableCategorySlugs:()=>new Set(['fashion','test']),getCspNonce:noop,headers:noop,resolveVisitorStore:()=>({store:'in'}),getSiteIdentity:noop,jsonLdGraph:n=>n,breadcrumbNode:noop,collectionPageNode:(_,o)=>o,safeJsonLd:JSON.stringify,canonicalFor:p=>'https://alayainsider.com'+p,canonicalMeta:(_,u)=>({alternates:{canonical:u}}),ogMeta:o=>({openGraph:o}),notFound:fail}
let current=[]
const dependencies={'react/jsx-runtime':require('react/jsx-runtime'),'@/lib/db':{default:()=>db},'next/link':{default:({href,children})=>React.createElement('a',{href},children)},'@/components/public/ProductCard':{default:({product})=>React.createElement('article',null,product.id)},'@/lib/amazon-price':{enrichProductsWithLivePrice:async rows=>{assert(rows.length<=24);current=rows.map(r=>r.id);return rows}}}
new Function('exports','require',compiled.outputText)(mod,k=>k.startsWith("react")?dependencies[k]:{__esModule:true,...(dependencies[k]||stubs)})
async function page(page,slug='fashion'){
 const props={params:Promise.resolve({slug:[slug]}),searchParams:Promise.resolve({page})}
 const metadata=await mod.generateMetadata(props)
 const html=renderToStaticMarkup(await mod.default(props))
 const n=Number(page||1),path='/category/'+slug+(n===1?'':'?page='+page)
 assert.equal(metadata.alternates.canonical,'https://alayainsider.com'+path)
 assert.equal(metadata.openGraph.url,metadata.alternates.canonical)
 assert.equal((html.match(/<article>/g)||[]).length,current.length)
 const graph=JSON.parse(html.match(/<script[^>]*>(.*?)<\/script>/)[1])[1]
 assert.equal(graph.path,path);assert.equal(graph.products.length,current.length)
 return {html,metadata,ids:current}
}
;(async()=>{
 let one=await page(),two=await page('2'),last=await page('2265')
 assert.deepEqual([...one.ids,...two.ids],Array.from({length:48},(_,i)=>i+1))
 assert.match(one.html,/page=2#catalogue/);assert.match(two.html,/fashion#catalogue/)
 assert.equal(last.ids.length,13);assert.equal(last.ids.at(-1),54349);assert(!last.html.includes('>Next<'))
 for(const q of ['0','-1','1.5','2x',['1','2'],'2266','99999999'])await assert.rejects(page(q),/not-found/)
 assert.equal((await page(undefined,'test')).ids.length,1)
 let empty=await page(undefined,'empty');assert.equal(empty.metadata.robots.index,false);assert.equal(empty.ids.length,0)
 console.log('Passed: isolated SQLite + React rendering, 54,349 published rows, hidden rows excluded, 24 per page, 13 on last page, metadata, links, JSON-LD, invalid pages, empty and single-item departments.')
})().catch(e=>{console.error(e);process.exitCode=1})
