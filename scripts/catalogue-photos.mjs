/**
 * Authenticated, one-way catalogue indexing. Never send site credentials to a
 * supplier. Only the local 63-component descriptor goes back with the row key.
 */
import sharp from 'sharp';
import {setTimeout as wait} from 'node:timers/promises';
import {pathToFileURL} from 'node:url';
import {describeImage} from '../src/lib/discovery/image-descriptor.ts';
import {SUPPLIER_HOSTS} from '../src/lib/supplier-permissions.ts';

const endpoint='https://alayainsider.com/api/cron/catalogue-photos';
const model='local-subject-shape-63';
const stopped=new Set();
const maxBytes=5*1024*1024;

export async function measure(source,read=fetch){
  const url=new URL(source);
  if(url.protocol!=='https:'||url.port||url.username||url.password||!SUPPLIER_HOSTS.has(url.hostname))return null;
  if(stopped.has(url.hostname))return undefined;
  const res=await read(url,{redirect:'error',signal:AbortSignal.timeout(8000),
    headers:{'user-agent':'AlayaInsiderImport/1.0 (+https://alayainsider.com)'}});
  if([403,429].includes(res.status))stopped.add(url.hostname);
  if(!res.ok||!/^image\/(jpeg|jpg|png|webp|avif|gif)\b/i.test(res.headers.get('content-type')||'')||
     Number(res.headers.get('content-length'))>maxBytes){
    await res.body?.cancel();return null;
  }
  const parts=[];
  let bytes=0;
  for await(const part of res.body){
    bytes+=part.length;
    if(bytes>maxBytes)return null;
    parts.push(part);
  }
  const input=sharp(Buffer.concat(parts),{limitInputPixels:32000000});
  const meta=await input.metadata();
  if(!['jpeg','png','webp','heif','gif'].includes(meta.format))return null;
  const pixels=await input.removeAlpha().resize(64,64,{fit:'fill'}).raw().toBuffer();
  return describeImage(new Uint8Array(pixels),64,64).vector;
}

export async function exchange(after,results,send=fetch,sleep=wait){
  const payload=JSON.stringify({model,after,results});
  // A push may precede the production deploy. Allow the new endpoint to start.
  for(let tryNo=0;tryNo<12;tryNo++){
    let response;
    try{
      response=await send(endpoint,{method:'POST',redirect:'error',signal:AbortSignal.timeout(30000),
      headers:{'content-type':'application/json','x-cron-secret':process.env.CRON_SECRET},body:payload});
    }catch(error){
      // Upserting the same model, slug and source is safe on a lost reply.
      // Retry transient connection failures only, never redirects or TLS errors.
      if(tryNo>=2||!(error?.name==='TimeoutError'||
        ['UND_ERR_CONNECT_TIMEOUT','UND_ERR_SOCKET','ECONNRESET','ETIMEDOUT','EAI_AGAIN'].includes(error?.cause?.code)))throw error;
      await sleep(5000*(tryNo+1));
      continue;
    }
    if(response.ok)return response.json();
    if(![404,405,502,503,504].includes(response.status)||tryNo===11)throw Error('Photo queue returned '+response.status);
    await response.body?.cancel();
    await sleep(20000);
  }
}

export async function run(send=exchange,descriptor=measure){
  const end=Date.now()+10*60000;
  let after='',results=[],saved=0,attempts=0,failures=0;
  for(let page=0;page<=120;page++){
    const batch=await send(after,results);
    if(batch.disabled)break;
    if(batch.model!==model)throw Error('Incompatible descriptor version');
    saved+=batch.saved;
    if(page===120||!batch.next||Date.now()>end||attempts>=2000)break;
    after=batch.next;
    results=[];
    const queue=batch.pending.slice();
    // Slow down under load and stop requesting a host on an explicit denial.
    async function consume(){
      while(queue.length&&Date.now()<end){
        const {slug,source}=queue.shift();
        const vector=await descriptor(source).catch(()=>null);
        if(vector===undefined)continue;
        attempts++;
        if(!vector)failures++;
        results.push({slug,source,vector});
        await wait(350);
      }
    }
    await Promise.all([consume(),consume()]);
    if(!results.length)await wait(250);
  }
  console.log(JSON.stringify({attempts,saved,failures,pausedSuppliers:stopped.size}));
  if(attempts>0&&!saved&&failures===attempts)throw Error('No accessible supplier photos in this run');
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  if(!process.env.CRON_SECRET)throw Error('Missing site scheduler configuration');
  await run();
}
