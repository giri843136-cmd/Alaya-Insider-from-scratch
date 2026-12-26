'use client';
import {useState} from 'react';
import type {AdSettings} from '@/lib/adsense';

export default function AdvertisingSettings({settings,configuration,update}:{settings:Record<string,string>;configuration:AdSettings|null;update:(key:string,value:string)=>void}){
  const [view,setView]=useState<'desktop'|'phone'>('desktop');
  const mode=settings.adsense_mode??'verification';
  const left=settings.adsense_left_slot??configuration?.left??'';
  const right=settings.adsense_right_slot??configuration?.right??'';
  const confirmed=settings.adsense_policy_ready==='1';
  return <section className="rounded-lg border border-gray-100 bg-white p-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-sm font-semibold text-gray-700">Advertising · desktop side rails</h2>
      <span className="rounded-full bg-stone-100 px-3 py-1 text-xs font-medium text-stone-700">{configuration?.active?'Manual rails enabled':'Verification only · no live ad requests'}</span>
    </div>
    <p className="mt-2 max-w-2xl text-xs leading-relaxed text-gray-600">Two clearly separated 160 × 600 slots on desktop screens at least 1440 × 760. No ads on phones, product-detail pages, search, comparisons, the outfit builder, legal pages or admin. No fake ad placeholders are shown to customers.</p>
    <div className="my-4 flex items-center gap-2 text-xs">
      <button type="button" aria-pressed={view==='desktop'} onClick={()=>setView('desktop')} className="rounded border px-3 py-2">Desktop preview</button>
      <button type="button" aria-pressed={view==='phone'} onClick={()=>setView('phone')} className="rounded border px-3 py-2">Phone preview</button>
      <span className="text-gray-500">Illustration only; no ad network is called.</span>
    </div>
    <div aria-label={view==='desktop'?'Desktop layout preview':'Phone layout preview'} className="overflow-hidden rounded-lg border bg-stone-100 p-3">
      <div className={view==='desktop'?'grid grid-cols-[minmax(52px,1fr)_minmax(0,5fr)_minmax(52px,1fr)] gap-2':'mx-auto max-w-[210px]'}>
        {view==='desktop'&&<div className="flex min-h-44 flex-col items-center justify-center rounded border border-dashed border-stone-400 bg-white p-1 text-center text-[9px] text-stone-600">ADVERTISEMENTS<span>160 × 600</span></div>}
        <div className="rounded bg-[#fcfaf6] p-2">
          <div className="rounded border border-[#ded5c8] bg-white p-2 text-center text-xs font-semibold">ALAYA INSIDER</div>
          <div className="my-2 flex min-h-14 flex-col justify-center rounded bg-[#e9dfd0] p-2 text-xs text-[#493b2b]">Curated living<span className="mt-1 text-[10px]">Shopping and recommendations</span></div>
          <div className="grid grid-cols-2 gap-2 md:grid-cols-4">{[1,2,3,4].map(i=><div key={i} className="rounded border bg-white p-1"><div className="aspect-square rounded bg-[#eee6d9]"/><div className="my-1 h-1 rounded bg-stone-300"/><div className="h-1 w-2/3 rounded bg-stone-200"/></div>)}</div>
        </div>
        {view==='desktop'&&<div className="flex min-h-44 flex-col items-center justify-center rounded border border-dashed border-stone-400 bg-white p-1 text-center text-[9px] text-stone-600">ADVERTISEMENTS<span>160 × 600</span></div>}
      </div>
    </div>
    <div className="mt-5 grid max-w-2xl gap-4 md:grid-cols-2">
      <div><label className="mb-1 block text-xs text-gray-600" htmlFor="ad-publisher">Existing publisher account</label><input id="ad-publisher" readOnly value={configuration?.client??''} className="w-full rounded border bg-gray-50 p-2 text-xs" /></div>
      <div><label className="mb-1 block text-xs text-gray-600" htmlFor="ad-mode">Serving mode</label><select id="ad-mode" className="w-full rounded border p-2 text-xs" value={mode} onChange={e=>update('adsense_mode',e.target.value)}><option value="verification">Verification only (recommended until ready)</option><option value="manual_rails" disabled={!configuration?.policyUpdated}>Enable two manual desktop rails</option></select></div>
      <div><label className="mb-1 block text-xs text-gray-600" htmlFor="ad-left">Left display ad slot ID</label><input id="ad-left" inputMode="numeric" value={left} onChange={e=>update('adsense_left_slot',e.target.value)} className="w-full rounded border p-2 text-sm" placeholder="Numeric data-ad-slot" /></div>
      <div><label className="mb-1 block text-xs text-gray-600" htmlFor="ad-right">Right display ad slot ID</label><input id="ad-right" inputMode="numeric" value={right} onChange={e=>update('adsense_right_slot',e.target.value)} className="w-full rounded border p-2 text-sm" placeholder="Different numeric data-ad-slot" /></div>
    </div>
    <div className="mt-4 rounded border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-900">
      <strong>Required before activation:</strong> create two fixed display ad units in AdSense, disable Auto ads and overlays, configure a Google-certified consent management platform, and update/approve the privacy and cookie policies to disclose advertising and consent accurately. Analytics consent is not advertising consent.
      {!configuration?.policyUpdated&&<p className="mt-2 font-medium">Activation is blocked: the published policy wording still needs review.</p>}
      <label className="mt-3 flex items-start gap-2"><input type="checkbox" checked={confirmed} onChange={e=>update('adsense_policy_ready',e.target.checked?'1':'0')} /><span>I confirm the advertising policies and required consent management are ready, and Auto ads are disabled.</span></label>
    </div>
    <p className="mt-3 text-xs text-gray-500">Save Settings to apply changes. Verification metadata and ads.txt remain available with serving disabled.</p>
  </section>;
}
