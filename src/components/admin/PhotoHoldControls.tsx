'use client';
import {useState} from 'react';
import {writeAdmin} from '@/lib/admin-auth-context';
import type {PhotoAction,previewPhotoHold} from '@/lib/photo-hold';

type RecyclePlan={batch:string;count:number;excluded:number;chunks:{offset:number;token:string;count:number}[]};
type Preview=ReturnType<typeof previewPhotoHold>;
export default function PhotoHoldControls({onChanged}:{onChanged:()=>void}){
  const [plan,setPlan]=useState<Preview|null>(null);
  const [recycle,setRecycle]=useState<RecyclePlan|null>(null);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [error,setError]=useState('');
  async function review(action:PhotoAction,batch='',token?:string){
    if(busy)return;
    setBusy(true);setMessage('');setError('');setPlan(null);setRecycle(null);
    try{
      const result=await writeAdmin('/api/admin/catalogue/photo-hold',{method:'POST',
        headers:{'Content-Type':'application/json','x-alaya-photo-review':'1'},body:JSON.stringify({action,batch,token})});
      if(token){
        setMessage(`${result.count} ${action==='undo'?'restored':'moved to drafts'}. ${result.after} published. Batch ${result.batch}`);
        onChanged();
      }else setPlan(result);
    }catch(e){setError(e instanceof Error?e.message:'Refresh the preview before retrying.');}
    finally{setBusy(false);}
  }
  async function clean(batch:string,approved?:RecyclePlan){
    if(busy)return;
    setBusy(true);setPlan(null);setRecycle(null);setMessage('');setError('');
    const send=(data:object)=>writeAdmin('/api/admin/catalogue/photo-restore',{method:'POST',
      headers:{'x-alaya-photo-restore':'1'},body:JSON.stringify({hold_batch:batch,...data})});
    let moved=0;
    try{
      if(!approved){setRecycle(await send({action:'previewRecycle'}));return;}
      for(const part of approved.chunks){
        const result=await send({action:'recycle',offset:part.offset,token:part.token,confirm:'RECYCLE UNCHANGED DRAFTS'});
        if(result.count!==part.count)throw new Error('Unexpected receipt. Refresh the preview.');
        moved+=result.count;
        setMessage(moved+' of '+approved.count+' moved to the recycle bin.');
      }
    }catch(e){setError((e instanceof Error?e.message:'Request interrupted.')+' Check a fresh preview before continuing.');}
    finally{setBusy(false);if(approved)onChanged();}
  }
  const button='rounded border bg-white px-3 py-2 disabled:opacity-50';
  return <section className="rounded-lg bg-stone-100 p-3 text-sm text-stone-900">
    <h3 className="font-medium">Unresolved photo conflicts</h3>
    <p className="my-2">Only published listings with conflicting IDs and no usable photo qualify. Preview all to see rollback options. Rollback skips drafts with a changed timestamp or slug.</p>
    <div className="flex flex-wrap gap-2">
      <button type="button" className={button} disabled={busy} onClick={()=>review('pilot')}>Preview 25 drafts</button>
      <button type="button" className={button} disabled={busy} onClick={()=>review('hold')}>Preview all unresolved</button>
      {plan?.batches.map(b=><button key={b.batch} type="button" className={button} onClick={()=>review('undo',b.batch)}>Preview rollback {b.batch.slice(0,8)} ({b.held})</button>)}
      {plan?.batches.map(b=><button type="button" className={button} key={'clean'+b.batch} onClick={()=>clean(b.batch)}>Preview recycle {b.batch.slice(0,8)}</button>)}
    </div>
    {recycle&&<div className="mt-3">
      <p>{recycle.count} unchanged drafts with unresolved photos. {recycle.excluded} original entries excluded. Published products stay live.</p>
      <p>Automatic permanent deletion after 90 days. Restore from the recycle bin before then. Keep this tab open while running.</p>
      {recycle.count>0&&<button type="button" className="rounded bg-red-800 px-3 py-2 text-white" onClick={()=>clean(recycle.batch,recycle)}>Move {recycle.count} drafts to recycle bin</button>}
    </div>}
    <div role="status"  className="mt-2 break-words">{message||(busy?'Checking catalogue…':'')}</div>
    {error&&<p role="alert">{error}</p>}
    {plan&&<div className="mt-2 break-words">
      <strong>{plan.action==='undo'?'Rollback '+plan.batch:'Draft preview'}</strong>
      <p>{plan.before} published now · {plan.count} eligible · {plan.after} published after</p>
      {plan.sample.map(slug=><p className="text-xs" key={slug}>{slug}</p>)}
      {plan.count>0&&<button type="button" className="mt-3 rounded bg-stone-900 px-3 py-2 text-white" onClick={()=>review(plan.action,plan.batch,plan.token)}>
        {plan.action==='undo'?`Restore ${plan.count} to published`:`Move ${plan.count} to drafts`}
      </button>}
    </div>}
  </section>;
}
