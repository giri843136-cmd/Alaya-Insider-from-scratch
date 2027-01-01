'use client';
import {useState} from 'react';
import Link from 'next/link';
import {adminFetch} from '@/lib/admin-auth-context';
import type {priorityAudit} from '@/lib/priority-audit';
import {reconcile} from '@/lib/commission-match';
type Report=ReturnType<typeof priorityAudit>;
const columns='network,transaction_id,status,commission,currency,product_slug';
export default function Priority(){
  const [report,setReport]=useState<Report>();
  const [filter,setFilter]=useState('');
  const [page,setPage]=useState(0);
  const [message,setMessage]=useState('');
  const [statement,setStatement]=useState<ReturnType<typeof reconcile>>();
  const rows=report?.items.filter(p=>filter==='matched'?statement?.byProduct.has(p.slug):!filter||p.flags.includes(filter))||[];
  async function load(){
    setMessage('Checking listings…');
    try{
      const res=await adminFetch('/api/admin/analytics/priority');
      if(!res.ok)throw Error();
      setReport(await res.json());setMessage('');
    }catch{setMessage('Unable to load the review list. Try again.');}
  }
  async function check(file:File){
    setStatement(undefined);setFilter('');setPage(0);setMessage('');
    if(file.size>2000000){setMessage('Choose a CSV under 2 MB.');return;}
    try{
      const {parse}=await import('csv-parse/browser/esm/sync');
      const rows=parse(await file.text(),{columns:true,bom:true,trim:true,skip_empty_lines:true});
      setStatement(reconcile(rows as Record<string,string>[],report!.items.map(p=>p.slug)));
    }catch(e){setMessage(e instanceof Error && e.name==='Error'?e.message:'Invalid CSV. Check the template and field counts.');}
  }
  return <section className="mb-5 rounded-xl border bg-white p-5 text-sm">
    <h2 className="font-semibold">Retailer checks and commission matching</h2>
    <p className="my-2">This list includes missing destinations and sold-out products. It checks up to 500 published listings by lifetime clicks, then views. Use the Growth worklist below for department-balanced editorial picks. A valid URL format or matching photo ID still needs a manual check of the retailer page and exact variant.</p>
    {!report&&<button type="button" className="rounded bg-forest px-4 py-3 text-white" onClick={load}>Check top 500</button>}
    <p role="status">{message}</p>
    {report&&<>
      <details className="my-4 rounded border p-3">
        <summary className="cursor-pointer font-semibold">Recent searches · {report.history.terms} terms · {report.history.misses} of {report.history.attempts} searches empty</summary>
        <p>Top 300 recorded terms over 30 days. Test a phrase against the current catalogue. Older counts may include articles.</p>
        <ul className="max-h-80 overflow-auto">{report.queries.map(q=><li key={q.term} className="break-words py-2">
          <Link prefetch={false} href={'/products?search='+encodeURIComponent(q.term)} className="underline">{q.term}</Link> · {q.misses} of {q.attempts} empty
        </li>)}</ul>
      </details>
      <details className="my-4 rounded border p-3">
        <summary className="cursor-pointer font-semibold">Match a network statement</summary>
        <p className="my-2">Use a final statement with one row per transaction, no customer data. Only approved, paid or confirmed amounts count. Use exact product slugs or the sub-ID the network reports. Processing stays in this tab and replaces the previous file. Totals cover the file, including unmatched rows, independently of the click reporting period.</p>
        <a className="underline" href={'data:text/csv;charset=utf-8,'+encodeURIComponent(columns+'\n')} download="commission-template.csv">Download CSV template</a>
        <input aria-label="Network statement CSV" className="my-3 block max-w-full" type="file" accept=".csv" onChange={e=>{const file=e.target.files?.[0];if(file)void check(file);e.target.value='';}}/>
        {statement&&<p role="status">{statement.amounts.join(' · ')} · {statement.confirmed} confirmed · {statement.excluded} excluded · {statement.unmatched} outside this list or unmatched</p>}
      </details>
      <select className="max-w-full rounded border p-3" aria-label="Filter priority listings" value={filter} onChange={e=>{setFilter(e.target.value);setPage(0);}}>
        <option value="">All {report.items.length} listings</option>
        {statement&&<option value="matched">Statement matches ({statement.byProduct.size})</option>}
        {Object.entries(report.totals).map(([key,count])=><option key={key} value={key}>{key} ({count})</option>)}
      </select>
      <ul>{rows.slice(page*10,page*10+10).map(p=><li key={p.id} className="my-3 border-b pb-3">
        <Link prefetch={false} href={'/admin/products/'+encodeURIComponent(p.id)} className="font-medium underline">{p.name}</Link>
        <p>{p.clicks} clicks · {p.views} views · {p.markets.join(' / ')||'No market'} · <Link prefetch={false} href={'/product/'+encodeURIComponent(p.slug)} className="underline">Open listing</Link></p>
        <p className="text-amber-900">{p.flags.join(' · ')||'Verify exact variant and retailer page'}</p>
        {statement?.byProduct.has(p.slug)&&<p>Statement · {statement.byProduct.get(p.slug)?.join(' + ')}</p>}
      </li>)}</ul>
      <button className="p-3 underline disabled:opacity-40" disabled={!page} onClick={()=>setPage(page-1)}>Previous</button>
      {rows.length?page+1:0} / {Math.ceil(rows.length/10)}
      <button className="p-3 underline disabled:opacity-40" disabled={(page+1)*10>=rows.length} onClick={()=>setPage(page+1)}>Next</button>
    </>}
  </section>;
}
