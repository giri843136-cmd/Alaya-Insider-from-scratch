'use client';
import {useState} from 'react';
import {buyingNotes} from '@/lib/buying-notes';
const channels=['Instagram','Pinterest','YouTube','Email'];
export default function Campaigns(){
  const [guide,set]=useState(0);
  const [channel,choose]=useState(0);
  const [status,message]=useState('');
  const g=buyingNotes[guide];
  const url='https://alayainsider.com/buying-guides/'+g.slug+'?'+new URLSearchParams({utm_source:channels[channel].toLowerCase(),utm_medium:['social','social','video','email'][channel],utm_campaign:g.slug});
  const script=[
    [g.title,'Film the two measurements side by side. Show the calculator result, then zoom in on the detail that can change the decision.',g.caution,'Find the free calculator at the link in our bio.'],
    [g.title,'Save this before you shop. '+g.method,'Open the free calculator and compare your measurements.'],
    [g.title,'Start with a close-up of the tape measure. Work through this example on screen.',g.example,g.closing,'Try your own numbers using the guide below.'],
    [g.title,g.intro,g.method,g.caution,'Try the calculator before you order.']
  ][channel].join('\n\n')+'\n\nOur guide includes affiliate links. We may earn a commission on purchases.\n'+url;
  return <details className="mb-6 rounded-xl border bg-white p-5 text-sm">
    <summary className="cursor-pointer font-semibold">Buying guide campaign drafts</summary>
    <div className="my-3 flex flex-wrap gap-3">
      <select aria-label="Buying guide" className="max-w-full rounded border p-2" value={guide} onChange={e=>{set(+e.target.value);message('');}}>{buyingNotes.map((v,i)=><option key={v.slug} value={i}>{v.title}</option>)}</select>
      <select aria-label="Campaign channel" className="rounded border p-2" value={channel} onChange={e=>{choose(+e.target.value);message('');}}>{channels.map((v,i)=><option value={i} key={v}>{v}</option>)}</select>
    </div>
    <textarea aria-label="Campaign draft" className="h-60 w-full rounded border p-3" readOnly value={script}/>
    <button className="mr-3 min-h-11 underline" onClick={async()=>{try{await navigator.clipboard.writeText(script);message('Copied');}catch{message('Select and copy the draft above.');}}}>Copy draft</button>
    <span role="status">{status}</span>
    <p>Review directions, disclosure and link placement before posting. No messages are sent from this panel.</p>
  </details>;
}
