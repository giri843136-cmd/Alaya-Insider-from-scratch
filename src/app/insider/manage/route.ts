import { ensureDbReady } from '@/lib/init';
import { manageLetter, deliverLetters } from '@/lib/insider-mail';

const page=(html:string,status=200)=>new Response('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Insider Letter</title><body style="background:#faf5ef;color:#32251c;font:18px/1.6 Georgia;padding:6vw;max-width:560px;margin:auto"><h1>ALAYA INSIDER</h1>'+html+'</body></html>',{status,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"}});
// Mail security scanners often visit every link. Only an explicit POST changes consent.
export function GET(req:Request){
  const action=new URL(req.url).searchParams.get('action');
  const label=action==='confirm'?'Confirm my subscription':action==='unsubscribe'?'Unsubscribe':'';
  if(!label)return page('Invalid link.',400);
  return page('<form method="post"><p>'+ (action==='confirm'?'Receive a welcome letter and up to one weekly edit.':'Stop receiving the Insider Letter.')+'</p><button style="font:inherit;padding:12px 24px;background:#34291f;color:white;border:0;border-radius:28px">'+label+'</button></form>');
}
export async function POST(req:Request){
  const q=new URL(req.url).searchParams,action=q.get('action')||'',id=q.get('id')||'';
  ensureDbReady();
  if(!manageLetter(id,action,q.get('token')||''))return page('This link has expired or is no longer valid. <a href="/">Visit ALAYA INSIDER</a>',400);
  if(action==='unsubscribe')return page('You have unsubscribed from the Insider Letter.');
  try { await deliverLetters(id) }catch { /* Confirmed. Scheduled delivery will retry. */ }
  return page('Your subscription is confirmed. <a href="/">Explore ALAYA INSIDER</a>');
}
