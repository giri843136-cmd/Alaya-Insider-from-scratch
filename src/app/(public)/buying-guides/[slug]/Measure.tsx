'use client';
import {useState} from 'react';
import {measurementDifference} from '@/lib/buying-notes';
export default function Measure({labels,unit,result,slug,direction}:{labels:readonly string[];unit:string;result:string;slug:string;direction?:'first-minus-second'}){
  const [values,set]=useState(['','']);
  const [status,notify]=useState('');
  const key='alaya.measure.'+slug;
  const difference=measurementDifference(values[0],values[1],direction);
  const valid=difference!==null;
  return <div className="my-8 rounded-2xl bg-[#eeeadf] p-5 sm:p-8">
    <h2 className="font-display text-2xl">Try your measurements</h2>
    <div className="my-4 grid gap-4 sm:grid-cols-2">{labels.map((label,i)=><label key={label} className="text-sm">{label} ({unit})
      <input type="number" inputMode="decimal" min="0" step="any" value={values[i]} className="mt-2 block w-full rounded-lg border border-line bg-white p-3 text-base" onChange={e=>{set(values.map((v,j)=>i===j?e.target.value:v));notify('');}}/>
    </label>)}</div>
    <output className="block font-medium">{valid?result+' · '+difference+' '+unit:'Enter two positive measurements in '+unit+'.'}</output>
    <div className="mt-3 flex flex-wrap gap-4 text-sm underline">
      <button disabled={!valid} className="min-h-11 disabled:opacity-50" onClick={()=>{try{localStorage.setItem(key,JSON.stringify(values));notify('Saved on this device.');}catch{notify('Storage unavailable.');}}}>Save on device</button>
      <button className="min-h-11" onClick={()=>{try{const data=JSON.parse(localStorage.getItem(key)||'null');if(!Array.isArray(data)||data.length!==2||!data.every(v=>typeof v==='string'))throw Error();set(data);notify('Measurements restored.');}catch{notify('No saved measurements available.');}}}>Restore</button>
      <button className="min-h-11" onClick={()=>{set(['','']);try{localStorage.removeItem(key);notify('Cleared.');}catch{notify('Could not remove saved measurements.');}}}>Clear</button>
    </div><p role="status" className="text-sm">{status}</p>
  </div>;
}
