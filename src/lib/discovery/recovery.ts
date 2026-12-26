import getDb from '../db';
import {getJob,saveJob} from '../bulk-jobs';
import {providerStatus} from './provider';
import {backfillEverything} from './backfill-runner';

const missedInterval=35*60_000;

// A missed external cron should not require an open admin tab. Use one small
// text-only slice, and do not multiply provider traffic across web workers.
export async function recoverMissedSchedule(now=Date.now()){
  if(!providerStatus().hasKey)return false;
  const db=getDb();
  const claimed=db.transaction(()=>{
    const {state}=getJob('text-index',db);
    const previous=Date.parse(String(state.lastRunAt||''))||0;
    if(Number(state.resumeAfter)>now||previous+missedInterval>now||
      Number(state.recoveryAfter)>now||Number(state.busyUntil)>now)return false;
    const recoveryAfter=now+missedInterval;
    saveJob('text-index',{state:{recoveryAfter}},db);
    return getJob('text-index',db).state.recoveryAfter===recoveryAfter;
  }).immediate();
  if(!claimed)return false;
  await backfillEverything({budgetMs:15000,textOnly:true});
  return true;
}

export function startDiscoveryRecovery(){
  if(process.env.NODE_ENV!=='production'||process.env.NEXT_PHASE==='phase-production-build'||
    process.env.DB_BACKEND==='postgres'||process.env.DISABLE_DISCOVERY_RECOVERY==='1')return;
  const runtime=globalThis as typeof globalThis & {alayaRecoveryStarted?:boolean};
  if(runtime.alayaRecoveryStarted)return;
  runtime.alayaRecoveryStarted=true;
  async function check(){
    try{await recoverMissedSchedule();}
    catch{console.warn('[discovery] Scheduled fallback deferred');}
    setTimeout(check,5*60_000).unref();
  }
  setTimeout(check,45_000).unref();
}
