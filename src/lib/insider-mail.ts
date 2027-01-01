import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { getAuthSecret, assertUsableSessionSecret } from '@/lib/auth-secret';
import getDb from '@/lib/db';
import { sendEmail, isEmailConfigured } from '@/lib/email';

const host = 'https://alayainsider.com';
const day = 86400;
const now = () => Math.floor(Date.now()/1000);
type Reader = { id:string; email:string; generation:string; requested:number; confirmed:number|null; last_sent:number };
function sign(action:string, id:string, generation:string) {
  const secret = getAuthSecret();
  assertUsableSessionSecret(secret);
  return createHmac('sha256',secret).update(['insider-v1', action, id, generation].join('|')).digest('hex');
}
export function mailDb(){
  const db=getDb();
  db.exec(`CREATE TABLE IF NOT EXISTS insider_delivery (
    subscriber_id TEXT PRIMARY KEY, generation TEXT NOT NULL,
    requested INTEGER NOT NULL, confirmed INTEGER, last_sent INTEGER DEFAULT 0 NOT NULL,
    retry_after INTEGER DEFAULT 0 NOT NULL, lease TEXT DEFAULT ''
  );
    CREATE TABLE IF NOT EXISTS insider_mail_attempts (id TEXT PRIMARY KEY, attempted INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS insider_mail_attempts_time ON insider_mail_attempts(attempted)`);
  return db;
}
const join = ' FROM newsletter_subscribers s JOIN insider_delivery d ON d.subscriber_id=s.id ';
const columns = 'SELECT s.id,s.email,d.generation,d.requested,d.confirmed,d.last_sent';
function link(r:Reader, action:string){
  return host+'/insider/manage?'+new URLSearchParams({id:r.id,action,token:sign(action,r.id,r.generation)});
}
function escapeHtml(s:string){
  return s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
}
// Reserve before contacting SMTP. A single guarded INSERT serializes competing
// SQLite writers; attempted sends count even after transport errors or restarts.
// The 250/rolling-24h ceiling leaves headroom below Brevo's free 300/day limit.
function reserveAttempt(){
  const db=mailDb(),t=now();
  const requested=Number(process.env.INSIDER_MAIL_DAILY_LIMIT||250);
  const limit=Number.isInteger(requested)&&requested>0?Math.min(requested,250):250;
  db.prepare('DELETE FROM insider_mail_attempts WHERE attempted<=?').run(t-day);
  return db.prepare(`INSERT INTO insider_mail_attempts (id,attempted)
    SELECT ?,? WHERE (SELECT COUNT(*) FROM insider_mail_attempts WHERE attempted>?)<?`)
    .run(randomUUID(),t,t-day,limit).changes>0;
}
async function mail(r:Reader, subject:string, intro:string, links:string[][]){
  try {
    if(!isEmailConfigured()||!reserveAttempt())return false;
    const address=process.env.INSIDER_MAILING_ADDRESS?.trim();
    const footer=['ALAYA INSIDER',address].filter(Boolean).join(' · ');
    const text = [intro,...links.map(([label,url])=>label+'\n'+url),footer].join('\n\n');
    const html = '<div style="max-width:540px;margin:auto;padding:24px;font:17px/1.6 Georgia;color:#382a21"><strong>ALAYA INSIDER</strong><p>'+escapeHtml(intro)+'</p>'+
      links.map(([label,url])=>'<p><a style="color:#734022" href="'+escapeHtml(url)+'">'+escapeHtml(label)+'</a></p>').join('')+
      '<p style="font-size:13px;color:#6e625b">'+escapeHtml(footer)+'</p></div>';
    return (await sendEmail({to:r.email,subject,text,html})).success;
  }catch{return false}
}
export async function requestLetter(id:string){
  const db=mailDb(), t=now(), generation=randomUUID();
  // Atomically claim one confirmation per address per 15 minutes.
  const claim=db.prepare(`INSERT INTO insider_delivery (subscriber_id,generation,requested)
    VALUES (?,?,?) ON CONFLICT(subscriber_id) DO UPDATE SET
    generation=excluded.generation,requested=excluded.requested,confirmed=NULL,last_sent=0,retry_after=0,lease=''
    WHERE insider_delivery.requested<=? AND insider_delivery.confirmed IS NULL`).run(id,generation,t,t-900);
  if(!claim.changes){
    const state=db.prepare('SELECT retry_after,confirmed FROM insider_delivery WHERE subscriber_id=?').get(id) as {retry_after:number;confirmed:number|null}|undefined;
    return !!state && (state.confirmed!==null || !state.retry_after);
  }
  const r=db.prepare(columns+join+'WHERE s.id=? AND d.generation=?').get(id,generation) as Reader|undefined;
  if(!r)return false;
  return sendConfirmation(r);
}
async function sendConfirmation(r:Reader){
  const db=mailDb();
  const ok=isEmailConfigured() && await mail(r,'Confirm your ALAYA INSIDER email',
    'Confirm to receive our welcome letter and up to one weekly edit of new finds. This link expires in 24 hours. If you did not request it, ignore this email.',
    [['Confirm my email',link(r,'confirm')]]);
  db.prepare('UPDATE insider_delivery SET retry_after=? WHERE subscriber_id=? AND generation=? AND confirmed IS NULL')
    .run(ok?0:now()+1800,r.id,r.generation);
  return ok;
}
export function manageLetter(id:string,action:string,token:string){
  if(!['confirm','unsubscribe'].includes(action)||!/^[a-f0-9]{64}$/.test(token))return false;
  const db=mailDb(),t=now();
  const r=db.prepare(columns+join+'WHERE s.id=?').get(id) as Reader|undefined;
  if(!r||!timingSafeEqual(Buffer.from(token),Buffer.from(sign(action,id,r.generation))))return false;
  if(action==='confirm'&&!r.confirmed&&t-r.requested>day)return false;
  return db.transaction(()=>{
    if(action==='unsubscribe'){
      if(!db.prepare('DELETE FROM insider_delivery WHERE subscriber_id=? AND generation=?').run(id,r.generation).changes)return false;
      db.prepare('UPDATE newsletter_subscribers SET is_active=0,unsubscribed_at=? WHERE id=?').run(new Date().toISOString(),id);
    }else{
      if(!db.prepare('UPDATE insider_delivery SET confirmed=COALESCE(confirmed,?),retry_after=CASE WHEN confirmed IS NULL THEN 0 ELSE retry_after END WHERE subscriber_id=? AND generation=?').run(t,id,r.generation).changes)return false;
      db.prepare('UPDATE newsletter_subscribers SET is_active=1,unsubscribed_at=NULL WHERE id=?').run(id);
    }
    return true;
  })();
}
export async function deliverLetters(onlyId?:string){
  const db=mailDb(), t=now();
  const due=' WHERE s.is_active=1 AND d.confirmed IS NOT NULL AND d.retry_after<=? AND d.last_sent<=?';
  const args:[number,number]=[t,t-7*day];
  const readers=db.prepare(columns+join+due+(onlyId?' AND s.id=? AND d.last_sent=0':'')+' ORDER BY d.last_sent,s.id LIMIT 10')
    .all(...args,...(onlyId?[onlyId]:[])) as Reader[];
  if(!readers.length)return {sent:0,failed:0};
  const picks=db.prepare(`SELECT name,slug,published_at FROM products WHERE status='published' AND deleted_at IS NULL
    AND published_at IS NOT NULL ORDER BY published_at DESC LIMIT 10`).all() as {name:string;slug:string;published_at:string}[];
  let sent=0,failed=0;
  for(const r of readers){
    const fresh=picks.filter(p=>{
      const time=Date.parse(p.published_at)/1000;
      return time>Math.max(r.last_sent,t-7*day)&&time<=t;
    }).slice(0,3);
    if(r.last_sent&&!fresh.length){
      db.prepare('UPDATE insider_delivery SET retry_after=? WHERE subscriber_id=? AND generation=? AND last_sent=?').run(t+3600,r.id,r.generation,r.last_sent);
      continue;
    }
    const lease=randomUUID();
    if(!db.prepare(`UPDATE insider_delivery SET lease=?,retry_after=? WHERE subscriber_id=? AND generation=?
      AND last_sent=? AND confirmed IS NOT NULL AND retry_after<=? AND EXISTS
      (SELECT 1 FROM newsletter_subscribers WHERE id=? AND is_active=1)`).run(lease,t+900,r.id,r.generation,r.last_sent,t,r.id).changes)continue;
    const ok=await mail(r,r.last_sent?'New finds from ALAYA INSIDER':'Welcome to ALAYA INSIDER',
      (r.last_sent?'Our latest discoveries.':'Your email is confirmed. Welcome to the Insider Letter.')+' We may earn a commission on purchases through our site.',
      [...fresh.map(p=>[p.name,host+'/product/'+encodeURIComponent(p.slug)]),['Explore ALAYA INSIDER',host],['Unsubscribe',link(r,'unsubscribe')]]);
    db.prepare("UPDATE insider_delivery SET last_sent=?,retry_after=?,lease='' WHERE subscriber_id=? AND lease=?")
      .run(ok?now():r.last_sent,ok?0:t+1800,r.id,lease);
    if(ok)sent++;else failed++;
  }
  return {sent,failed};
}

export async function retryConfirmations(){
  if(!isEmailConfigured())return;
  const db=mailDb(),t=now();
  const queued=db.prepare(columns+join+`WHERE d.confirmed IS NULL AND d.retry_after>0
    AND d.retry_after<=? AND d.requested>? ORDER BY d.retry_after LIMIT 5`).all(t,t-day+600) as Reader[];
  for(const r of queued){
    const claimed=db.prepare(`UPDATE insider_delivery SET retry_after=?
      WHERE subscriber_id=? AND generation=? AND confirmed IS NULL AND retry_after>0 AND retry_after<=?`)
      .run(t+1800,r.id,r.generation,t);
    if(claimed.changes)await sendConfirmation(r);
  }
}

export function startLetterSchedule(){
  const state=globalThis as typeof globalThis & {insiderMailTimer?:NodeJS.Timeout};
  if(state.insiderMailTimer || !isEmailConfigured() || process.env.INSIDER_MAIL_PAUSED==='1')return;
  let running=false;
  const run=async()=>{
    if(running)return;
    running=true;
    try{
      await retryConfirmations();
      await deliverLetters();
    }catch{console.warn('[newsletter] Delivery will retry on the next pass')}
    finally{running=false}
  };
  state.insiderMailTimer=setInterval(run,5*60*1000);
  state.insiderMailTimer.unref();
  setTimeout(run,30000).unref();
}
