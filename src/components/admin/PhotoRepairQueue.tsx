'use client';
import PhotoHoldControls from './PhotoHoldControls';
import PhotoRestoreControls from './PhotoRestoreControls';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { adminFetch } from '@/lib/admin-auth-context';
import { collectPhotoEvidenceSnapshot } from '@/lib/photo-evidence-download';
import type { PhotoRepairFilter, PhotoRepairRow, PhotoRepairStatus } from '@/lib/photo-repair-queue';

type Report={summary:Record<PhotoRepairStatus|'marketplace'|'primary_conflicts'|'gallery_conflicts'|'issues',number>;
  items:PhotoRepairRow[];matched:number;page:number;pageSize:number};
const labels:Record<PhotoRepairStatus,string>={
  exact_primary:'Exact supplier primary',local_primary:'Local primary (not ID-verified)',
  own_gallery:'Matching own gallery',catalogue_evidence:'Matching catalogue evidence',
  local_gallery:'Local gallery (not ID-verified)',needs_supplier_photo:'Needs exact supplier photo',
};
const endpoint='/api/admin/catalogue/photo-repair';
export default function PhotoRepairQueue(){
  const [open,setOpen]=useState(false);
  const [filter,setFilter]=useState<PhotoRepairFilter>('all');
  const [page,setPage]=useState(1);
  const [report,setReport]=useState<Report|null>(null);
  const [error,setError]=useState('');
  const [download,setDownload]=useState(false);
  const [evidenceDownload,setEvidenceDownload]=useState(false);
  const [evidenceCount,setEvidenceCount]=useState(0);
  const [version,setVersion]=useState(0);
  useEffect(()=>{
    if(!open)return;
    const controller=new AbortController();
    adminFetch(endpoint+'?filter='+filter+'&page='+page,{signal:controller.signal,cache:'no-store'})
      .then(async response=>{
        if(!response.ok)throw new Error('Could not load photo repair queue.');
        return response.json() as Promise<Report>;
      }).then(result=>{if(!controller.signal.aborted)setReport(result);})
      .catch(()=>{if(!controller.signal.aborted)setError('Could not load photo repair queue. Try again.');});
    return ()=>controller.abort();
  },[open,filter,page,version]);
  const reset=()=>{setReport(null);setError('');};
  const changePage=(value:number)=>{reset();setPage(value);};
  const exportQueue=async()=>{
    setDownload(true);setError('');
    try{
      const response=await adminFetch(endpoint+'?format=csv&filter='+filter,{cache:'no-store'});
      if(!response.ok)throw new Error('Export failed');
      const url=URL.createObjectURL(await response.blob());
      const a=document.createElement('a');
      a.href=url;a.download='alaya-photo-repair-'+filter+'.csv';
      document.body.appendChild(a);a.click();a.remove();
      window.setTimeout(()=>URL.revokeObjectURL(url),1000);
    }catch{setError('CSV export failed. Please try again.');}
    finally{setDownload(false);}
  };
  const exportVariantEvidence=async()=>{
    setEvidenceDownload(true);setEvidenceCount(0);setError('');
    try{
      const snapshot=await collectPhotoEvidenceSnapshot(
        query=>adminFetch(endpoint+'?'+query.toString(),{cache:'no-store'}),
        setEvidenceCount,
      );
      const url=URL.createObjectURL(new Blob([JSON.stringify(snapshot)],{type:'application/json'}));
      const a=document.createElement('a');
      a.href=url;a.download='alaya-variant-photo-evidence-snapshot.json';
      document.body.appendChild(a);a.click();a.remove();
      window.setTimeout(()=>URL.revokeObjectURL(url),1000);
    }catch{setError('Variant evidence snapshot could not be completed. No partial file was saved and no products were changed.');}
    finally{setEvidenceDownload(false);}
  };
  return <details className="mt-4 border-t pt-3" onToggle={event=>setOpen(event.currentTarget.open)}>
    <summary className="cursor-pointer font-medium">Full marketplace photo repair queue</summary>
    <p className="my-2 text-xs text-stone-600">
      Scans published marketplace IDs, not a sample. Existing supplier filenames are matched exactly;
      local assets are not independently ID-verified. This checks catalogue evidence, not whether a remote image loads.
      Scanning alone makes no changes. Products with matching photos in another listing may already display the correct image to shoppers.
    </p>
    {open&&<div>
      <PhotoRestoreControls onChanged={()=>{reset();setPage(1);setVersion(v=>v+1);}}/>
      <PhotoHoldControls onChanged={()=>{reset();setPage(1);setVersion(v=>v+1);}}/>
      <div className="my-3 flex flex-wrap items-center gap-2 text-sm">
        <label htmlFor="photo-repair-filter">Show</label>
        <select id="photo-repair-filter" value={filter} onChange={e=>{reset();setFilter(e.target.value as PhotoRepairFilter);setPage(1);}} className="rounded border p-2">
          <option value="all">All repair issues</option>
          <option value="needs_supplier_photo">Needs exact supplier photo</option>
          <option value="existing_evidence">Existing exact photo evidence</option>
          <option value="gallery_conflict">Conflicting gallery IDs</option>
        </select>
        <button type="button" onClick={()=>{reset();setVersion(v=>v+1);}} className="rounded border px-3 py-2">Refresh</button>
        <button type="button" disabled={!report||download||!report.matched} onClick={exportQueue} className="rounded border px-3 py-2 disabled:opacity-50">
          {download?'Exporting…':'Download all matching rows (CSV)'}
        </button>
        <button type="button" disabled={!report||evidenceDownload} onClick={exportVariantEvidence} className="rounded border px-3 py-2 disabled:opacity-50">
          {evidenceDownload?'Exporting evidence… '+evidenceCount.toLocaleString()+' rows':'Download variant evidence snapshot (JSON)'}
        </button>
      </div>
      <p className="my-2 text-xs text-stone-600">The evidence snapshot reads bounded pages at one catalogue revision, binding each current SKU, supplier image URL and edit version for offline source comparison. It never approves or displays a mismatched photo.</p>
      {error&&<p role="alert" className="my-2 text-sm text-red-700">{error}</p>}
      {!report&&!error&&<p role="status" className="my-3 text-sm">Scanning published marketplace listings…</p>}
      {report&&<>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
          {[
            ['Marketplace listings',report.summary.marketplace],['Repair issues',report.summary.issues],
            ['Needs supplier photo',report.summary.needs_supplier_photo],['Existing exact evidence',report.summary.own_gallery+report.summary.catalogue_evidence],
            ['Exact primary',report.summary.exact_primary],['Local primary or gallery',report.summary.local_primary+report.summary.local_gallery],
            ['Wrong primary IDs',report.summary.primary_conflicts],['Wrong gallery IDs',report.summary.gallery_conflicts],
          ].map(([label,value])=><div className="rounded bg-stone-50 p-2 text-xs" key={label}>{label}<strong className="block text-lg">{Number(value).toLocaleString()}</strong></div>)}
        </div>
        <p className="my-3 text-xs">Conflict counts can overlap. The queue is ordered by recorded product clicks, then listing ID.</p>
        {!report.items.length&&<p className="my-3 text-sm">No matching issues on this page.</p>}
        {!!report.items.length&&<div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead><tr><th className="p-2">Listing</th><th className="p-2">Expected / recorded IDs</th><th className="p-2">Repair status</th></tr></thead>
            <tbody>{report.items.map(row=><tr className="border-t" key={row.id}>
              <td className="p-2"><Link href={'/admin/products/'+encodeURIComponent(row.id)} className="underline">{row.name}</Link></td>
              <td className="p-2"><span className="block">Expected: {row.expectedId}</span><span className="block">Primary: {row.primaryId||'None recorded'}</span>
                {!!row.galleryConflictIds.length&&<span className="block text-red-700">Gallery: {row.galleryConflictIds.join(', ')}</span>}</td>
              <td className="p-2">{labels[row.status]}{row.evidence&&<span className="block break-all text-stone-500">Source: {row.evidence.sourceSlug}</span>}</td>
            </tr>)}</tbody>
          </table>
        </div>}
        <div className="mt-4 flex items-center justify-between gap-2 text-xs">
          <button type="button" disabled={page<=1} onClick={()=>changePage(page-1)} className="rounded border px-3 py-2 disabled:opacity-50">Previous</button>
          <span>Page {page} of {Math.max(1,Math.ceil(report.matched/report.pageSize))} · {report.matched.toLocaleString()} rows</span>
          <button type="button" disabled={page*report.pageSize>=report.matched} onClick={()=>changePage(page+1)} className="rounded border px-3 py-2 disabled:opacity-50">Next</button>
        </div>
      </>}
    </div>}
  </details>;
}

