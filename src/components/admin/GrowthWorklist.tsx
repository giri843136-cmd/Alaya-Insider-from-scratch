'use client';
import Link from 'next/link';
import {useEffect,useState} from 'react';
import {adminFetch} from '@/lib/admin-auth-context';
import type {GrowthRow,PhotoEvidence} from '@/lib/catalogue-growth';

type Result={summary:Record<string,number>;departments:Array<{department:string;slug:string;eligible:number;selected:number}>;rows:GrowthRow[];limit:number};
const endpoint='/api/admin/catalogue/growth-worklist';
const photoLabels:Record<PhotoEvidence,string>={
  exact_marketplace_evidence:'Matching marketplace ID evidence',
  local_asset_review:'Local asset – identity review needed',
  permitted_link_review:'Permitted link – identity review needed',
  needs_exact_photo:'Needs exact supplier photo',
};
export default function GrowthWorklist(){
  const [open,setOpen]=useState(false),[result,setResult]=useState<Result|null>(null),[error,setError]=useState('');
  const [department,setDepartment]=useState(''),[page,setPage]=useState(1),[version,setVersion]=useState(0),[busy,setBusy]=useState(false);
  useEffect(()=>{
    if(!open)return;
    const controller=new AbortController();
    adminFetch(endpoint,{signal:controller.signal,cache:'no-store'})
      .then(async r=>{if(!r.ok)throw new Error('Worklist unavailable');return r.json() as Promise<Result>;})
      .then(r=>{if(!controller.signal.aborted)setResult(r);})
      .catch(()=>{if(!controller.signal.aborted)setError('Could not build the growth worklist. Refresh to try again.');});
    return ()=>controller.abort();
  },[open,version]);
  const rows=result?.rows.filter(row=>!department||row.departmentSlug===department)??[];
  const totalPages=Math.max(1,Math.ceil(rows.length/25));
  const download=async()=>{
    setBusy(true);setError('');
    try{
      const response=await adminFetch(endpoint+'?format=csv',{cache:'no-store'});
      if(!response.ok)throw new Error('Export failed');
      const url=URL.createObjectURL(await response.blob());
      const a=document.createElement('a');a.href=url;a.download='alaya-growth-worklist.csv';document.body.appendChild(a);a.click();a.remove();
      window.setTimeout(()=>URL.revokeObjectURL(url),1000);
    }catch{setError('The CSV export failed. Please try again.');}
    finally{setBusy(false);}
  };
  return <details className="mb-6 rounded-xl border border-stone-200 bg-white p-5" onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary className="cursor-pointer font-semibold">Growth worklist · first 500 products</summary>
    <p className="my-3 text-xs leading-relaxed text-stone-600">A read-only editorial and commerce review queue, not a sales prediction or product rating. Starts with products receiving real recent retailer clicks, then balances candidates across populated departments. Configured links have not been clicked or verified live; photo identity and editorial quality still need review.</p>
    {open&&<>
      <div className="mb-3 flex flex-wrap items-center gap-2 text-xs">
        <button type="button" className="rounded border px-3 py-2" onClick={()=>{setResult(null);setError('');setPage(1);setDepartment('');setVersion(v=>v+1);}}>Refresh full catalogue</button>
        <button type="button" disabled={!result?.rows.length||busy} onClick={download} className="rounded border px-3 py-2 disabled:opacity-50">{busy?'Exporting…':'Download full worklist (CSV)'}</button>
      </div>
      {error&&<p role="alert" className="my-3 text-sm text-red-700">{error}</p>}
      {!result&&!error&&<p role="status" className="my-3 text-sm">Scanning published catalogue and recent outbound clicks…</p>}
      {result&&<>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[
            ['Published listings',result.summary.published],['Eligible for review',result.summary.eligible],
            ['Matching MP evidence',result.summary.exactEvidence],['Needs exact photo',result.summary.photoGaps],
            ['Local / permitted review',result.summary.localReview+result.summary.permittedReview],
            ['Price checked <24h',result.summary.freshPrice],['Editorial fields present',result.summary.editorialFieldsPresent],
            ['SEO fields present',result.summary.seoFieldsPresent],
          ].map(([label,n])=><div key={label} className="rounded bg-stone-50 p-2 text-xs">{label}<strong className="mt-1 block text-lg">{Number(n).toLocaleString()}</strong></div>)}
        </div>
        <p className="my-3 text-xs text-stone-600">{result.summary.stockExcluded.toLocaleString()} marked out of stock · {result.summary.noDestination.toLocaleString()} without a configured safe active destination · {result.summary.unclassified.toLocaleString()} with no active department. These exclusion counts are disjoint. Field counts are presence checks only, not proof of original research.</p>
        <div className="my-3 grid gap-1 text-xs sm:grid-cols-2">{result.departments.map(d=><button type="button" key={d.slug} onClick={()=>{setDepartment(d.slug);setPage(1);}} className="flex justify-between gap-2 rounded border px-2 py-2 text-left hover:bg-stone-50"><span>{d.department}</span><span className="shrink-0">{d.selected} / {d.eligible.toLocaleString()}</span></button>)}</div>
        <div className="my-3 flex flex-wrap items-center justify-between gap-3 text-sm">
          <label htmlFor="growth-department">Department</label><select id="growth-department" value={department} onChange={e=>{setDepartment(e.target.value);setPage(1);}} className="rounded border p-2 text-xs"><option value="">All departments ({result.rows.length})</option>{result.departments.map(d=><option value={d.slug} key={d.slug}>{d.department} ({d.selected})</option>)}</select>
        </div>
        {rows.length===0?<p className="py-3 text-sm">No eligible listings in this department yet.</p>:<div className="overflow-x-auto">
          <table className="w-full text-left text-xs"><thead><tr><th className="p-2">Listing</th><th className="p-2">Photo / fields</th><th className="p-2">Review priority</th></tr></thead><tbody>
            {rows.slice((page-1)*25,page*25).map(row=><tr key={row.id} className="border-t">
              <td className="p-2"><Link className="font-medium underline" href={'/admin/products/'+encodeURIComponent(row.id)}>{row.name}</Link><p className="mt-1 text-stone-500">{row.department} · {row.brand||'No brand recorded'}</p></td>
              <td className="p-2"><p>{photoLabels[row.photo]}</p><p className="mt-1 text-stone-500">Editorial {row.editorialFields}/4 · SEO {row.seoFields}/2 · {row.freshPrice?'Recent price':'Price needs review'}</p></td>
              <td className="p-2"><p>{row.nextAction}</p><p className="mt-1 text-stone-500">{row.recentClicks} outbound clicks / 30d · {row.destinationCount} configured retailer link{row.destinationCount===1?'':'s'}</p></td>
            </tr>)}
          </tbody></table>
        </div>}
        <div className="mt-4 flex items-center justify-between text-xs">
          <button type="button" disabled={page<=1} className="rounded border px-3 py-2 disabled:opacity-50" onClick={()=>setPage(p=>p-1)}>Previous</button>
          <span>{rows.length} products · page {page} of {totalPages}</span>
          <button type="button" disabled={page>=totalPages} className="rounded border px-3 py-2 disabled:opacity-50" onClick={()=>setPage(p=>p+1)}>Next</button>
        </div>
      </>}
    </>}
  </details>;
}
