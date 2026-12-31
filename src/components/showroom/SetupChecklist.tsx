'use client';
import {useCallback,useState,useSyncExternalStore} from 'react';
import Link from 'next/link';
import styles from './Photo.module.css';

export const setupPlans = {
  phone:{
    title:'Complete your smartphone setup',
    fields:['Exact brand, model and generation','Charging connector','Manufacturer charging wattage and protocol','Screen dimensions and camera layout'],
    items:[
      ['Phone case','phone case','Check the exact model and camera and button cut-outs.'],
      ['Screen protector','screen protector','Match its dimensions, edge shape and sensor positions.'],
      ['Charging cable','usb c cable','Choose both connector ends and rated power/data capability.'],
      ['Wall charger','phone charger','Check supported protocol, wattage and plug type.'],
      ['Power bank','power bank','Check output, connector and manufacturer requirements.'],
      ['Earbuds','wireless earbuds','Check device pairing and supported features.'],
    ],
  },
  washer:{
    title:'Complete your laundry setup',
    fields:['Exact washing machine model and type','Appliance weight and installation clearances','Inlet fitting and drain hose dimensions','Manufacturer-approved stand and detergent type'],
    items:[
      ['Anti-vibration pads','anti vibration pads','Only use pads that the manufacturer permits.'],
      ['Inlet hose','washing machine inlet hose','Confirm fitting type, pressure and length.'],
      ['Drain hose','washing machine drain hose','Confirm diameter, routing and drain height.'],
      ['Detergent','laundry detergent','Choose the formula and dose for your machine type.'],
      ['Drum cleaner','washing machine cleaner','Match the machine’s recommended care cycle and cleaner.'],
      ['Laundry stand','washing machine stand','Check dimensions, load capacity and manufacturer approval.'],
    ],
  },
} as const;
export type SetupKind=keyof typeof setupPlans;
type Entry={value:string;checked:boolean};
type Notes=Record<string,Entry>;
function readNotes(raw:string):Notes{
  try{
    const data=JSON.parse(raw) as unknown;
    if(!data||typeof data!=='object'||Array.isArray(data))return {};
    const result:Notes={};
    for(const [k,v] of Object.entries(data)){
      if(!/^[0-3]$/.test(k)||!v||typeof v!=='object')continue;
      result[k]={value:typeof v.value==='string'?v.value.slice(0,160):'',checked:v.checked===true};
    }
    return result;
  }catch{return {};}
}

export default function SetupChecklist({kind}:{kind:SetupKind}){
  const plan=setupPlans[kind];
  const key='alaya.setup.notes.'+kind;
  const subscribe=useCallback((notify:()=>void)=>{
    window.addEventListener('storage',notify);
    window.addEventListener(key,notify);
    return ()=>{window.removeEventListener('storage',notify);window.removeEventListener(key,notify);};
  },[key]);
  const read=useCallback(()=>{try{return localStorage.getItem(key)||'';}catch{return '';}},[key]);
  const raw=useSyncExternalStore(subscribe,read,()=>'');
  const [session,setSession]=useState<Notes|null>(null);
  const [message,setMessage]=useState('');
  const notes=session??readNotes(raw);
  function save(next:Notes){
    try{localStorage.setItem(key,JSON.stringify(next));window.dispatchEvent(new Event(key));setSession(null);setMessage('Saved on this device.');}
    catch{setSession(next);setMessage('Storage unavailable. Your changes will last for this visit.');}
  }
  function edit(index:number,field:Partial<Entry>){
    save({...notes,[index]:{value:notes[index]?.value||'',checked:notes[index]?.checked||false,...field}});
  }
  return <section className={styles.setup} aria-label={plan.title}>
    <header>
      <span className="section-eyebrow">Plan around your own device</span>
      <h2>{plan.title}</h2>
      <p>These are shopping and installation checks, not a verified compatibility list. Use your manufacturer’s manual and the retailer’s exact variant information before buying.</p>
    </header>
    <details>
      <summary>My model and compatibility notes</summary>
      <div className={styles.setupFields}>
        {plan.fields.map((field,i)=><div className={styles.setupField} key={field}>
          <label>{field}<input type="text" maxLength={160} value={notes[i]?.value||''} placeholder="Enter confirmed details" onChange={e=>edit(i,{value:e.target.value})}/></label>
          <label className={styles.setupCheck}><input aria-label={'I reviewed '+field} type="checkbox" checked={notes[i]?.checked||false} onChange={e=>edit(i,{checked:e.target.checked})}/>I reviewed this detail</label>
        </div>)}
      </div>
      <p className={styles.setupNote}>Notes stay on this device; ALAYA does not transmit them or certify fit.</p>
      <button type="button" className="underline" onClick={()=>save({})}>Clear my notes</button>
      <p role="status" className={styles.setupNote}>{message}</p>
    </details>
    <div className={styles.setupItems}>
      {plan.items.map(([label,term,note])=><article key={label}>
        <h3>{label}</h3><p>{note}</p>
        <Link href={'/search?'+new URLSearchParams({q:term})} prefetch={false}>Find {label.toLowerCase()} ↗</Link>
      </article>)}
    </div>
    <p className={styles.setupNote}>Search results depend on current published products. No availability or compatibility is inferred.</p>
  </section>;
}
