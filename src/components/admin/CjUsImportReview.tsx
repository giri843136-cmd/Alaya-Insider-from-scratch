'use client';
import {useState} from 'react';
import {writeAdmin} from '@/lib/admin-auth-context';
type Item={sku:string;slug:string;name:string;market:string;merchant:string;category:string;subcategory?:string;brand:string;source_price_usd:number;image:string;source_observed_at:string};
type Preview={revision:number;token:string;products:Item[]};
const endpoint='/api/admin/catalogue/cj-us-publish';
export default function CjUsImportReview(){
 const [original,setOriginal]=useState<File|null>(null),[sourceImage,setSourceImage]=useState(''),[originalSha,setOriginalSha]=useState(''),[attested,setAttested]=useState(false),[media,setMedia]=useState<{id:string;url:string}|null>(null);
 const [csv,setCsv]=useState(''),[preview,setPreview]=useState<Preview|null>(null),[confirmed,setConfirmed]=useState(false),[busy,setBusy]=useState(false),[note,setNote]=useState('');
 async function stage(){
  if(!original||!attested||busy)return;
  setBusy(true);setNote('');setMedia(null);
  try{
   const u=new URL(sourceImage);
   if(u.protocol!=='https:'||u.hostname!=='cdn.shopify.com'||u.username||u.password||u.port||u.hash||!/^\/s\/files\/1\/1199\/8814\/(files|products)\/[^/]+\.(jpe?g|png|webp)$/i.test(u.pathname)||!/^($|\?v=\d+)$/.test(u.search)||decodeURIComponent(u.pathname.split('/').pop()||'')!==original.name)throw new Error('Use the literal reviewed merchant original filename and exact approved source path.');
   if(original.size<1||original.size>5*1024*1024||!crypto.subtle)throw new Error('A small original and secure browser hash are required.');
   const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await original.arrayBuffer()))).map(b=>b.toString(16).padStart(2,'0')).join('');
   if(hash!==originalSha.trim().toLowerCase())throw new Error('Original file SHA-256 does not match reviewed evidence.');
   const form=new FormData();form.set('file',original);form.set('source','supplier-permissioned');
   const result=await writeAdmin('/api/admin/upload',{method:'POST',body:form});
   if(result.source!=='supplier-permissioned'||typeof result.id!=='string'||typeof result.url!=='string')throw new Error('Original did not register as supplier-permissioned.');
   setMedia({id:result.id,url:result.url});setAttested(false);
  }catch(error){setNote(error instanceof Error?error.message:'Could not stage original.');}
  finally{setBusy(false);}
 }
 async function choose(file:File|undefined){
  setPreview(null);setConfirmed(false);setNote('');setCsv('');
  if(!file)return;if(file.size>160*1024){setNote('Review file too large. Select at most ten products.');return;}
  setCsv(await file.text());
 }
 async function run(action:'preview'|'apply'){
  if(!csv||busy||action==='apply'&&(!preview||!confirmed))return;
  setBusy(true);setNote('');
  try{
   const response=await writeAdmin(endpoint,{method:'POST',headers:{'Content-Type':'application/json','x-alaya-cj-us-review':'1'},body:JSON.stringify({action,csv,...(action==='apply'&&preview?{token:preview.token,revision:preview.revision,confirm:'PUBLISH REVIEWED US-ONLY PRODUCTS'}:{})})});
   if(action==='preview'){setPreview(response as Preview);setConfirmed(false);}
   else{setNote(`Published ${response.products?.length||0} reviewed US-only products. Recovery batch: ${response.batch||''}`);setPreview(null);setConfirmed(false);setCsv('');}
  }catch(error){setNote(error instanceof Error?error.message:'Could not complete source review.');setPreview(null);setConfirmed(false);}
  finally{setBusy(false);}
 }
 return <section className="rounded-lg border border-blue-200 bg-blue-50 p-4 space-y-3">
  <h2 className="font-semibold text-gray-900">Verified CJ US-only source import (owner only)</h2>
  <p className="text-sm text-gray-700">Review 1–10 exact, new items from the approved Abracadabra NYC feed. Stage the original supplier-permissioned image in Admin Media first. Use a prepared private proof CSV with the exact raw source row, current programme/archive proof, matching local image ID and SHA-256. No India offer, no automatic price conversion, no generic CSV publication.</p>
  <details className="bg-white rounded border p-3 space-y-2">
   <summary className="text-sm font-semibold cursor-pointer">Stage one exact downloaded original</summary>
   <p className="text-xs text-gray-700">The file must already be downloaded from the approved current merchant source. This step does not create a product or retrieve a remote image.</p>
   <label className="block text-xs">Literal source image URL<input className="block border rounded p-1 w-full" value={sourceImage} onChange={e=>{setSourceImage(e.target.value);setAttested(false);}} disabled={busy}/></label>
   <label className="block text-xs">Reviewed original SHA-256<input className="block border rounded p-1 w-full" value={originalSha} onChange={e=>{setOriginalSha(e.target.value);setAttested(false);}} disabled={busy}/></label>
   <input aria-label="Select exact original product photo" type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={e=>{setOriginal(e.target.files?.[0]||null);setAttested(false);}}/>
   <label className="flex gap-2 text-xs"><input type="checkbox" checked={attested} disabled={busy} onChange={e=>setAttested(e.target.checked)}/>I checked this exact creative is authorised in joined programme 7889430 and matches the current literal product variant.</label>
   <button type="button" disabled={!attested||!original||busy} onClick={()=>void stage()} className="rounded bg-blue-700 text-white px-2 py-1 disabled:opacity-50 text-xs">Stage reviewed original</button>
   {media&&<p className="text-xs break-all">Registered media ID: {media.id}<br/>Local URL: {media.url}<br/>Use these exact values in the private source proof CSV.</p>}
  </details>
  <input aria-label="Choose private source review CSV" type="file" accept=".csv,text/csv" disabled={busy} onChange={e=>void choose(e.target.files?.[0])} className="block text-sm w-full"/>
  <button type="button" disabled={!csv||busy} onClick={()=>void run('preview')} className="rounded bg-blue-700 px-3 py-2 text-sm text-white disabled:opacity-50">Preview exact new listings</button>
  {preview&&<div className="space-y-3">
    <p className="text-sm font-semibold">No products have been written. Review all {preview.products.length} planned listings.</p>
    <ul className="space-y-2">{preview.products.map(i=><li key={i.sku} className="flex gap-3 items-center bg-white rounded border p-2">
      {/* Local verified media only, no external tracking or impression retrieval. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={i.image} alt={i.name} width={56} height={56} className="w-14 h-14 object-contain"/>
      <div className="text-sm"><p className="font-semibold">{i.name}</p><p>{i.sku} · {i.brand} · {i.category}{i.subcategory?' / '+i.subcategory:''}</p><p>United States only · USD {i.source_price_usd} · supplier feed dated {i.source_observed_at}</p></div>
    </li>)}</ul>
    <label className="flex gap-2 text-sm"><input type="checkbox" checked={confirmed} disabled={busy} onChange={e=>setConfirmed(e.target.checked)}/>I reviewed the current authorised source, exact product/photo matches, US-only eligibility and verified current recovery backup.</label>
    <button type="button" disabled={!confirmed||busy} onClick={()=>void run('apply')} className="rounded bg-blue-800 px-3 py-2 text-sm text-white disabled:opacity-50">Publish reviewed US-only products</button>
  </div>}
  {note&&<p role="status" className="text-sm text-gray-800">{note}</p>}
 </section>;
}
