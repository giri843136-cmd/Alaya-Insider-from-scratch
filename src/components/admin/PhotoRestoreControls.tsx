'use client';
import {useState} from 'react';
import Image from 'next/image';
import {useAuth,writeAdmin,adminFetch} from '@/lib/admin-auth-context';
import type {previewPhotoRestore} from '@/lib/photo-restore';
import {PHOTO_RESTORE_ATTESTATION} from '@/lib/photo-restore-attestation';

type Input=Parameters<typeof previewPhotoRestore>[1];
type Prepared=Omit<Input,'operator_attestation'|'rows'>&{rows:Omit<Input['rows'][number],'media_id'>[]};
type Preview=ReturnType<typeof previewPhotoRestore>;
const endpoint='/api/admin/catalogue/photo-restore';
const button='rounded border bg-white px-3 py-2 disabled:opacity-50';
async function request(input:object) {
  return writeAdmin(endpoint,{method:'POST',headers:{'Content-Type':'application/json','x-alaya-photo-restore':'1'},body:JSON.stringify(input)});
}
function selectedName(row:Prepared['rows'][number]){
  const url=row.target?.fields?.at(-2);
  if(typeof url!=='string'||!/^https:\/\/img\.tatacliq\.com\//.test(url))throw new Error('Missing literal Tata CLiQ original.');
  const name=new URL(url).pathname.split('/').pop()||'';
  if(!/^MP\d{15}_[a-zA-Z0-9_-]+\.(?:jpe?g|png|webp)$/i.test(name))throw new Error('Missing valid source filename.');
  return name;
}
async function fileHash(file:File){
  const digest=await crypto.subtle.digest('SHA-256',await file.arrayBuffer());
  return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
}
export default function PhotoRestoreControls({onChanged}:{onChanged:()=>void}){
  const {user}=useAuth();
  const [prepared,setPrepared]=useState<Prepared|null>(null);
  const [files,setFiles]=useState<File[]>([]);
  const [attested,setAttested]=useState(false);
  const [confirmed,setConfirmed]=useState(false);
  const [snapshot,setSnapshot]=useState<Input|null>(null);
  const [preview,setPreview]=useState<Preview|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [message,setMessage]=useState('');
  const [holdBatch,setHoldBatch]=useState('');
  const [holdIds,setHoldIds]=useState('');
  if(!user?.permissions.all)return null;
  function clearPreview(){setSnapshot(null);setPreview(null);setConfirmed(false);setMessage('');setError('');}
  async function downloadHeld(){
    if(busy)return;
    setBusy(true);setError('');setMessage('');
    try{
      const ids=holdIds.trim().split(/[\s,]+/).filter(Boolean);
      const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
      if(!uuid.test(holdBatch.trim())||ids.length<1||ids.length>10||ids.some(id=>!uuid.test(id)))
        throw new Error('Supply the hold batch UUID and 1–10 exact product UUIDs.');
      const params=new URLSearchParams({hold_batch:holdBatch.trim(),ids:ids.join(',')});
      const response=await adminFetch(endpoint+'?'+params.toString(),{cache:'no-store'});
      if(!response.ok)throw new Error('Held draft evidence not verified; no snapshot produced.');
      const url=URL.createObjectURL(await response.blob());
      const link=document.createElement('a');link.href=url;link.download='alaya-held-photo-restore-snapshot.json';
      document.body.appendChild(link);link.click();link.remove();window.setTimeout(()=>URL.revokeObjectURL(url),1000);
      setMessage('Draft snapshot downloaded. It expires in 15 minutes. Complete the private source review before staging.');
    }catch(e){setError(e instanceof Error?e.message:'Could not export held snapshot.');}
    finally{setBusy(false);}
  }
  async function readManifest(file:File|undefined){
    clearPreview();setPrepared(null);setAttested(false);setFiles([]);
    if(!file)return;
    try{
      if(file.size>256*1024)throw new Error('Manifest must be under 256 KB.');
      const data=JSON.parse(await file.text()) as Prepared;
      if(!data||!Number.isSafeInteger(data.revision)||typeof data.captured_at!=='string'||
        !Array.isArray(data.rows)||!data.rows.length||data.rows.length>10)throw new Error('Use a current 1–10 product review manifest.');
      for(const row of data.rows){
        selectedName(row);
        if(!row.state?.product_id||typeof row.state.slug!=='string'||typeof row.state.name!=='string'||
          !/^[a-f0-9]{64}$/.test(row.original_sha256)||row.taxonomy_reviewed!==true||row.original_visual_match!==true)
          throw new Error('Each row requires exact identity, original hash, taxonomy and visual review.');
      }
      setPrepared(data);
    }catch(e){setError(e instanceof Error?e.message:'Invalid manifest.');}
  }
  async function stage(){
    if(!prepared||!attested||busy)return;
    clearPreview();setBusy(true);
    try{
      // Validate every chosen original before any upload. Reuse only the same
      // exact filename and matching original SHA. No remote fetching here.
      const byName=new Map<string,File>();
      for(const file of files){
        if(byName.has(file.name)||file.size<1||file.size>5*1024*1024)throw new Error('Duplicate or oversized original file.');
        byName.set(file.name,file);
      }
      const wanted=new Map<string,string>();
      for(const row of prepared.rows){
        const name=selectedName(row),hash=row.original_sha256;
        if(wanted.has(name)&&wanted.get(name)!==hash)throw new Error('Conflicting hashes for one original.');
        wanted.set(name,hash);
      }
      if(wanted.size!==byName.size)throw new Error('Choose exactly the originals required by the manifest.');
      for(const [name,hash] of wanted){
        const file=byName.get(name);
        if(!file||await fileHash(file)!==hash)throw new Error('Original missing or SHA-256 mismatch: '+name);
      }
      const uploaded=new Map<string,string>();
      for(const [name] of wanted){
        const form=new FormData();
        form.append('file',byName.get(name)!);
        form.append('source','supplier-permissioned');
        const record=await writeAdmin('/api/admin/upload',{method:'POST',body:form});
        if(!record?.id||record.source!=='supplier-permissioned'||typeof record.url!=='string'||!record.url.startsWith('/api/uploads/'))
          throw new Error('Upload is not recorded as permissioned. No catalogue changes made.');
        uploaded.set(name,record.id);
      }
      const input:Input={hold_batch:prepared.hold_batch,revision:prepared.revision,captured_at:prepared.captured_at,operator_attestation:PHOTO_RESTORE_ATTESTATION,
        rows:prepared.rows.map(row=>({...row,media_id:uploaded.get(selectedName(row))!}))};
      const result:Preview=await request({...input,action:'preview'});
      if(!result?.token||!Array.isArray(result.entries)||result.entries.length!==input.rows.length)
        throw new Error('Incomplete server preview. No catalogue changes made.');
      setSnapshot(input);setPreview(result);
      setMessage('Originals staged. Inspect each server-verified preview; no product has changed.');
    }catch(e){setError((e instanceof Error?e.message:'Review failed.')+' Any successful staging uploads remain in the media library; products are untouched.');}
    finally{setBusy(false);}
  }
  async function apply(){
    if(!snapshot||!preview||!confirmed||busy)return;
    setBusy(true);setError('');setMessage('');
    try{
      const result=await request({...snapshot,action:'apply',token:preview.token,confirm:'RESTORE REVIEWED ORIGINALS'});
      setMessage(result.count+' reviewed originals restored. '+(result.status==='draft'?'Listings remain drafts; publication requires separate review. ':'')+'Recovery batch: '+result.operation);
      setPrepared(null);setFiles([]);setAttested(false);setConfirmed(false);setPreview(null);setSnapshot(null);
      onChanged();
    }catch(e){setPreview(null);setSnapshot(null);setConfirmed(false);setError((e instanceof Error?e.message:'Apply failed.')+' Refresh the catalogue and verify before retrying.');}
    finally{setBusy(false);}
  }
  return <section className="my-3 rounded-lg border bg-stone-50 p-3 text-sm">
    <h3 className="font-semibold">Restore reviewed supplier originals (1–10)</h3>
    <p className="my-2">Use a fresh private source review manifest and unmodified authorised Tata CLiQ files. The existing mismatched external photo guard remains in place. Staging does not edit products.</p>
    <details className="my-2 rounded border p-2">
      <summary className="cursor-pointer">Export exact photo-held draft snapshot</summary>
      <p className="my-2 text-xs">Only untouched drafts from an authenticated photo-hold manifest and active ledger qualify. Restoration will keep them as drafts. Do not use bulk hold rollback to publish repaired listings.</p>
      <label className="block">Hold batch UUID<input className="block w-full rounded border p-1" disabled={busy} value={holdBatch} onChange={e=>setHoldBatch(e.target.value)}/></label>
      <label className="block">Product UUIDs (1–10, comma or newline separated)<textarea className="block w-full rounded border p-1" rows={3} disabled={busy} value={holdIds} onChange={e=>setHoldIds(e.target.value)}/></label>
      <button type="button" className={button} disabled={busy} onClick={downloadHeld}>Download held draft snapshot</button>
    </details>
    <label className="my-2 block">Prepared review manifest (JSON)
      <input className="block max-w-full" type="file" accept=".json,application/json" disabled={busy}
        onChange={e=>{const f=e.target.files?.[0];e.target.value='';void readManifest(f);}}/>
    </label>
    {prepared&&<>
      <p>{prepared.rows.length} targets · revision {prepared.revision} · {prepared.hold_batch?'Photo-held drafts (will stay drafts)':'Published listings'}</p>
      <ul className="my-2 list-disc pl-5 break-words">{prepared.rows.map(row=><li key={row.state.product_id}>{row.state.name} · {selectedName(row)}</li>)}</ul>
      <label className="my-2 block">Exact original files (JPEG/PNG/WebP)
        <input className="block max-w-full" type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={busy}
          onChange={e=>{setFiles(Array.from(e.target.files||[]));clearPreview();setAttested(false);e.target.value='';}}/>
      </label>
      <p>{files.length} files selected</p>
      <label className="my-2 flex gap-2"><input type="checkbox" checked={attested} disabled={busy} onChange={e=>{setAttested(e.target.checked);clearPreview();}}/>{PHOTO_RESTORE_ATTESTATION}</label>
      <button type="button" disabled={busy||!attested||!files.length||!!preview} className={button} onClick={stage}>Stage originals and preview</button>
    </>}
    <p role="status" className="my-2 break-words">{busy?'Working…':message}</p>
    {error&&<p role="alert" className="break-words text-red-700">{error}</p>}
    {preview&&<div className="my-3">
      <h4 className="font-semibold">Review exact current products and staged originals</h4>
      {preview.entries.map(row=><div key={row.state.product_id} className="my-2 flex gap-3 border-t pt-2">
        <Image src={row.new_primary} alt={row.state.name} width={100} height={120} unoptimized className="h-28 w-24 object-contain"/>
        <div className="min-w-0 break-words text-xs"><strong>{row.state.name}</strong>
          <p>{row.state.sku} · {row.state.brand} · {row.state.colour}</p>
          <p>Old: {row.state.primary_image}</p><p>New: {row.new_primary}</p>
          <p>Current status: {row.status} (unchanged by restore) · Edit: {row.state.updated_at}</p>
          <p>Original SHA-256: {row.original_sha256}</p>
        </div>
      </div>)}
      <label className="my-2 flex gap-2"><input type="checkbox" checked={confirmed} disabled={busy} onChange={e=>setConfirmed(e.target.checked)}/>I visually inspected every staged original and approve only these exact replacements.</label>
      <button type="button" disabled={busy||!confirmed} className="rounded bg-stone-900 px-3 py-2 text-white disabled:opacity-50" onClick={apply}>Restore {preview.entries.length} reviewed originals</button>
    </div>}
  </section>;
}

