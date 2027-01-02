'use client';
import { dailyClickCsv } from '@/lib/click-report';
import Campaigns from './Campaigns';
import Priority from './Priority';
import Link from 'next/link';
import { adminFetch } from '@/lib/admin-auth-context';
import PhotoRepairQueue from '@/components/admin/PhotoRepairQueue';
import GrowthWorklist from '@/components/admin/GrowthWorklist';
import { useState, useEffect } from 'react';

export default function AdminAnalytics() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    adminFetch('/api/admin/analytics')
      .then(async r => {
        if (!r.ok) throw new Error('Unable to load analytics');
        return r.json();
      })
      .then(d => { setData(d); setLoading(false); })
      .catch(() => { setLoadError('Could not load analytics data.'); setLoading(false); });
  }, []);

  if (loading) return <div className="text-gray-500 text-sm">Loading analytics...</div>;
  if (loadError) return <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">{loadError}</div>;

  const stats = data?.stats || {};
  const csv = dailyClickCsv(data?.clicksByDay ?? []);
  const maxDailyClicks = Math.max(1, ...((data?.clicksByDay || []).map((x: any) => Number(x.clicks) || 0)));

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-xl font-semibold text-gray-800">Analytics</h1>
        <p className="mt-1 text-xs text-gray-500">Outbound retailer click activity (all dates bucketed in India Standard Time).</p>
      </div>

      <p className="mb-4 text-sm">Google Analytics {data.analyticsConfigured ? 'has a measurement ID. Confirm event delivery in GA4 Realtime.' : 'has no valid measurement ID. The click totals below come from Alaya’s own records.'} <Link href="/admin/settings" className="underline">Analytics settings</Link></p>
      <Campaigns/>
      {data?.health && <Priority/>}
      {data?.gaps && <section className="mb-5 rounded-xl border bg-white p-5">
        <h2 className="font-semibold">Searches without products</h2>
        <p className="my-2 text-xs text-gray-600">Last 30 days, ranked by missed searches. Earlier records included guide and category matches.</p>
        {!data.gaps.searches.length && <p className="text-sm">No empty searches recorded in this window.</p>}
        {data.gaps.searches.map((s:{term:string;misses:number;attempts:number}) =>
          <div className="flex items-center justify-between gap-4 border-t py-2 text-sm" key={s.term}>
            <Link prefetch={false} href={'/products?search='+encodeURIComponent(s.term)} className="break-all underline">{s.term}</Link>
            <span className="shrink-0">{s.misses} of {s.attempts} empty</span>
          </div>)}
        {data.gaps.photos && <details className="mt-4 border-t pt-3">
          <summary className="cursor-pointer font-medium">Supplier photo ID conflicts ({data.gaps.photos.conflicts})</summary>
          <p className="my-2 text-xs text-gray-600">Up to 15 published listings by click count. The primary file differs from the listing ID. A matching gallery image may already be visible to shoppers.</p>
          {data.gaps.photos.examples.map((p:{id:string;name:string;expected:string;actual:string}) =>
            <div className="border-t py-2 text-sm" key={p.id}>
              <Link href={'/admin/products/'+encodeURIComponent(p.id)} className="underline">{p.name}</Link>
              <p className="text-xs">Listing {p.expected} · Current file {p.actual}</p>
            </div>)}
        </details>}
        {data.gaps.photos && <PhotoRepairQueue />}
      </section>}
      {data?.health && <GrowthWorklist />}
      {data?.health?.coverage?.length > 0 && <details className="mb-4 rounded-xl border border-stone-200 bg-white p-4">
        <summary className="cursor-pointer font-semibold">Department coverage and drafts</summary>
        <p className="my-3 text-sm">Counts use the primary department. Deleted and archived items are excluded. Check the listing and retailer before publishing.</p>
        <div className="overflow-auto">
          <table className="w-full text-left text-sm">
            <thead><tr><th>Department</th><th>Published</th><th>Drafts</th><th>Review</th></tr></thead>
            <tbody>{data.health.coverage.map((row:{name:string;slug:string;live:number;drafts:number;example:string|null}) =>
              <tr key={row.slug} className="border-t">
                <td className="py-3 pr-2">{row.name}</td>
                <td>{row.live ? <Link className="underline" href={'/products?category='+encodeURIComponent(row.slug)}>{row.live.toLocaleString()}</Link> : 'Empty'}</td>
                <td>{row.drafts}</td>
                <td>{row.example ? <Link className="underline" href={'/admin/products/'+encodeURIComponent(row.example)}>Review draft</Link> : <Link className="underline" href="/admin/products/new">Add product</Link>}</td>
              </tr>)}
            </tbody>
          </table>
        </div>
      </details>}
      {data?.health && <details className="mb-6 rounded-xl border border-stone-200 bg-white p-5">
        <summary className="cursor-pointer font-semibold">Catalogue quality and retailer checks</summary>
        <div className="grid grid-cols-2 gap-3 py-4 md:grid-cols-4">
          {Object.entries(data.health.summary).map(([key,value])=><div key={key} className="rounded-lg bg-stone-50 p-3 text-xs capitalize">
            {key.replaceAll('_',' ')}<strong className="mt-1 block text-xl">{Number(value).toLocaleString()}</strong>
          </div>)}
        </div>
        <p className="text-xs text-stone-600">Published products only. Missing destinations are listings without a configured active shopping link. Retailer issues come from recorded feed checks.</p>
        {['review','duplicates'].map(key=><section key={key} className="mt-4">
          <h2 className="font-medium">{key==='review'?'Recent retailer issues':'Possible duplicates by title and brand'}</h2>
          {!data.health[key].length && <p className="text-xs">No records to show.</p>}
          {data.health[key].map((row:any,index:number)=><div key={row.id+index} className="mt-2 flex justify-between gap-3 border-t pt-2 text-sm">
            <Link className="underline" href={'/admin/products/'+encodeURIComponent(row.id)}>{row.name}</Link>
            <span>{row.copies ? row.copies+' listings' : row.last_result}</span>
          </div>)}
        </section>)}
        <p className="mt-4 text-xs">Up to 12 results each. Check variants before merging or archiving.</p>
      </details>}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        {[
          { label: 'Total Clicks', value: stats.totalClicks },
          { label: 'Clicks Today', value: stats.clicksToday },
          { label: 'Last 7 days (rolling)', value: stats.clicksWeek },
          { label: 'Last 30 days (rolling)', value: stats.clicksMonth },
        ].map((s, i) => (
          <div key={i} className="bg-white rounded-lg border border-gray-100 p-5">
            <p className="text-xs text-gray-400 uppercase tracking-wider mb-1">{s.label}</p>
            <p className="text-2xl font-semibold text-gray-800">{s.value ?? 0}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Clicks by Day */}
        <div className="bg-white rounded-lg border border-gray-100 p-5">
          <h2 className="text-sm font-semibold text-gray-700 mb-4">Outbound clicks by date</h2>
          <p className="mb-3 text-xs text-gray-600">Rolling 30 days, grouped by Indian date. Only dates with clicks appear. The first and last days can be partial. These are site clicks across all networks, not confirmed orders.</p>
          {csv && <a download="alaya-outbound-clicks-ist.csv" className="mb-3 inline-block py-2 text-sm underline"
            href={'data:text/csv;charset=utf-8,' + encodeURIComponent(csv)}>Download daily clicks by market (CSV)</a>}
          {data?.clicksByDay?.length ? (
            <div className="space-y-1">
              {data.clicksByDay.map((d: any) => (
                <div key={d.date} className="flex items-center gap-3 text-sm">
                  <span className="w-24 text-gray-400 text-xs">{d.date}</span>
                  <div className="flex-1 bg-gray-100 rounded-full h-4 overflow-hidden">
                    <div className="bg-accent h-full rounded-full" style={{ width: `${Math.min(100, ((Number(d.clicks) || 0) / maxDailyClicks) * 100)}%` }} />
                  </div>
                  <span className="text-xs text-gray-500 w-8 text-right">{d.clicks}</span>
                </div>
              ))}
            </div>
          ) : <p className="text-sm text-gray-400">No click data yet</p>}
        </div>

        {/* Top Products */}
        <div className="bg-white rounded-lg border border-gray-100 p-5">
          <h2 className="text-sm font-semibold text-gray-700 mb-4">Top Products by Clicks</h2>
          {data?.topProducts?.length ? (
            <div className="space-y-3">
              {data.topProducts.slice(0, 10).map((p: any, i: number) => (
                <div key={i} className="flex items-center justify-between text-sm">
                  <span className="text-gray-700">{p.name}</span>
                  <span className="text-xs text-gray-400">{p.click_count}</span>
                </div>
              ))}
            </div>
          ) : <p className="text-sm text-gray-400">No data yet</p>}
        </div>

        {/* Top Searches */}
        <div className="bg-white rounded-lg border border-gray-100 p-5">
          <h2 className="text-sm font-semibold text-gray-700 mb-4">Top Search Terms</h2>
          {data?.topSearches?.length ? (
            <div className="space-y-2">
              {data.topSearches.map((s: any, i: number) => (
                <div key={i} className="flex items-center justify-between text-sm">
                  <span className="text-gray-700">&ldquo;{s.query}&rdquo;</span>
                  <span className="text-xs text-gray-400">{s.count} searches</span>
                </div>
              ))}
            </div>
          ) : <p className="text-sm text-gray-400">No searches yet</p>}
        </div>

        {/* Top Categories */}
        <div className="bg-white rounded-lg border border-gray-100 p-5">
          <h2 className="text-sm font-semibold text-gray-700 mb-4">Top Categories</h2>
          {data?.topCategories?.length ? (
            <div className="space-y-2">
              {data.topCategories.map((c: any, i: number) => (
                <div key={i} className="flex items-center justify-between text-sm">
                  <span className="text-gray-700">{c.name}</span>
                  <span className="text-xs text-gray-400">{c.product_count} products</span>
                </div>
              ))}
            </div>
          ) : <p className="text-sm text-gray-400">No data yet</p>}
        </div>
      </div>

      {/* TASK 18 — "What&apos;s earning" (last 30 days): the decision-support panel.
          Answers, in order: which product earns (store split), which page
          earns, which hour (UTC) earns, which device earns. Store split lives
          inside the product rows and the by-store totals below. */}
      <h2 className="text-lg font-semibold text-gray-800 mt-10 mb-4">{`What's earning`} <span className="text-xs font-normal text-gray-400">(outbound clicks, last 30 days)</span></h2>
      <p className="mb-3 text-xs text-stone-600">These are retailer clicks, not confirmed purchases or commissions.</p>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-lg border border-gray-100 p-5">
          <h3 className="text-sm font-semibold text-gray-700 mb-4">Products sending the most retailer clicks</h3>
          {data?.earning?.topProducts30d?.length ? (
            <div className="space-y-2">
              {data.earning.topProducts30d.map((p: any, i: number) => (
                <div key={i} className="flex items-center justify-between text-sm">
                  <span className="text-gray-700">{i + 1}. {p.name}</span>
                  <span className="text-xs text-gray-400">{p.clicks} clicks ({p.global_clicks} US / {p.india_clicks} IN)</span>
                </div>
              ))}
            </div>
          ) : <p className="text-sm text-gray-400">No clicks recorded yet</p>}
        </div>

        <div className="bg-white rounded-lg border border-gray-100 p-5">
          <h3 className="text-sm font-semibold text-gray-700 mb-4">Pages that send the clicks</h3>
          {data?.earning?.bySourcePage?.length ? (
            <div className="space-y-2">
              {data.earning.bySourcePage.map((r: any, i: number) => (
                <div key={i} className="flex items-center justify-between text-sm">
                  <span className="text-gray-700">{r.source_page}</span>
                  <span className="text-xs text-gray-400">{r.clicks}</span>
                </div>
              ))}
            </div>
          ) : <p className="text-sm text-gray-400">No clicks recorded yet</p>}
        </div>

        <div className="bg-white rounded-lg border border-gray-100 p-5">
          <h3 className="text-sm font-semibold text-gray-700 mb-4">Clicks by hour (IST)</h3>
          {(data?.earning?.byHourIst ?? data?.earning?.byHourUtc)?.length ? (
            <div className="space-y-1">
              {(data.earning.byHourIst ?? data.earning.byHourUtc).map((r: any, i: number) => (
                <div key={i} className="flex items-center gap-3 text-sm">
                  <span className="w-16 text-gray-400 text-xs">{String(r.hour).padStart(2, '0')}:00</span>
                  <div className="flex-1 bg-gray-100 rounded-full h-3 overflow-hidden">
                    <div className="bg-accent h-full rounded-full" style={{ width: `${Math.min(100, (r.clicks / Math.max(...(data.earning.byHourIst ?? data.earning.byHourUtc).map((x: any) => x.clicks))) * 100)}%` }} />
                  </div>
                  <span className="text-xs text-gray-500 w-8 text-right">{r.clicks}</span>
                </div>
              ))}
            </div>
          ) : <p className="text-sm text-gray-400">No clicks recorded yet</p>}
        </div>

        <div className="bg-white rounded-lg border border-gray-100 p-5">
          <h3 className="text-sm font-semibold text-gray-700 mb-4">By regional log and device</h3>
          <div className="grid grid-cols-2 gap-6">
            <div>
              <p className="text-xs text-gray-400 uppercase tracking-wider mb-2">Region (mirror log)</p>
              {data?.earning?.byStore?.length ? (
                <div className="space-y-1.5">
                  {data.earning.byStore.map((r: any, i: number) => (
                    <div key={i} className="flex items-center justify-between text-sm">
                      <span className="text-gray-700">{r.store === 'us' ? 'US' : 'India/default'}</span>
                      <span className="text-xs text-gray-400">{r.clicks}</span>
                    </div>
                  ))}
                </div>
              ) : <p className="text-sm text-gray-400">No data yet</p>}
            </div>
            <div>
              <p className="text-xs text-gray-400 uppercase tracking-wider mb-2">Device</p>
              {data?.earning?.byDevice?.length ? (
                <div className="space-y-1.5">
                  {data.earning.byDevice.map((r: any, i: number) => (
                    <div key={i} className="flex items-center justify-between text-sm">
                      <span className="text-gray-700 capitalize">{r.device}</span>
                      <span className="text-xs text-gray-400">{r.clicks}</span>
                    </div>
                  ))}
                </div>
              ) : <p className="text-sm text-gray-400">No data yet</p>}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
