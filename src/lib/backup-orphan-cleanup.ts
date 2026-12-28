/**
 * One-time, owner-approved Dec 28 quota repair. No arbitrary deletion and no
 * public route. Store only hashes (not private object names) in source.
 */
import { createHash } from 'node:crypto';
import approved from './approved-backup-orphans-20261228.json';

const PROJECT_HASH = '018b33634b36fd70753219eeecdcd72d6b80bf2f868a40b672045187aee9eb90';
const BUCKET = 'alaya-backups';
const FILES = ['catalogue.db.gz.part-01','catalogue.db.gz.part-02','catalogue.db.gz.part-03'] as const;
export const ORPHAN_CLEANUP_MARKER = 'approved_backup_orphan_cleanup_20261228';
export const APPROVED_ORPHAN_HASHES = Object.freeze(approved.orphan);
export const PROTECTED_BACKUP_HASHES = Object.freeze(approved.protected);
const APPROVED_SCOPE={projectHash:PROJECT_HASH,orphan:APPROVED_ORPHAN_HASHES,protected:PROTECTED_BACKUP_HASHES};
type Scope={projectHash:string;orphan:readonly string[];protected:readonly string[]};
type CleanupConfig={url:string;bucket:string;key:string};
type CleanupResult={ok:boolean;inspected:number;removed:number;protected:number;reason?:string};
export const hashBackupName=(name:string)=>createHash('sha256').update(name).digest('hex');
const validSnapshot=(name:string)=>/^\d{4}-\d{2}-\d{2}(?:T\d{6}-[a-f0-9]{8})?$/.test(name);
export function isApprovedCleanupTarget(config:CleanupConfig|null):boolean {
  return !!config && hashBackupName(config.url)===PROJECT_HASH && config.bucket===BUCKET && !!config.key;
}

/** A manifest or any unexpected entry protects the whole prefix. */
export function approvedOrphanPaths(snapshot:string, listing:unknown, allowlist:ReadonlySet<string>): string[]|null {
  if (!validSnapshot(snapshot) || !allowlist.has(hashBackupName(snapshot)) || !Array.isArray(listing) || listing.length > FILES.length) return null;
  const folder = 'db/' + snapshot;
  const found = new Set<string>();
  for (const entry of listing) {
    if (typeof entry !== 'object' || entry === null || typeof entry.name !== 'string' || !entry.id) return null;
    const relative = entry.name.startsWith(folder + '/') ? entry.name.slice(folder.length + 1) : entry.name;
    if (!(FILES as readonly string[]).includes(relative) || found.has(relative)) return null;
    found.add(relative);
  }
  return [...found].sort().map(name => folder + '/' + name);
}

/** No preview, old build, or changed catalogue can unlock maintenance. */
export async function confirmsProductionBuild(sha:string, fetcher:typeof fetch=fetch):Promise<boolean> {
  if (!/^[a-f0-9]{40}$/.test(sha)) return false;
  try {
    const response=await fetcher('https://alayainsider.com/api/version',{
      cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15_000),
    });
    if(!response.ok) return false;
    const data=await response.json();
    return data.sha===sha && data.environment==='production'
      && data.instance?.runtime?.servedSha===sha && data.instance?.runtime?.stale===false
      && data.content?.products===57_636 && data.content?.fingerprint==='00c272e96924';
  } catch { return false; }
}

/** Server-only storage API; no DELETE on storage.objects. Scope is supplied
 * only by the immutable incident inventory (or a synthetic test fixture). */
export async function cleanupOrphanScope(
  config:CleanupConfig,headers:Record<string,string>,scope:Scope,fetcher:typeof fetch=fetch,
):Promise<CleanupResult> {
  const result:CleanupResult={ok:false,inspected:0,removed:0,protected:0};
  if(hashBackupName(config.url)!==scope.projectHash || config.bucket!==BUCKET || !config.key) {
    return {...result,reason:'Unexpected backup project or bucket'};
  }
  const allow=new Set(scope.orphan),preserve=new Set(scope.protected);
  if(!allow.size || !preserve.size || [...allow].some(h=>preserve.has(h))) {
    return {...result,reason:'Invalid or overlapping scope'};
  }
  const storage=config.url+'/storage/v1/object';
  const requestHeaders={...headers,'Content-Type':'application/json'};
  const list=async(prefix:string,limit:number):Promise<unknown>=>{
    const response=await fetcher(storage+'/list/'+BUCKET,{
      method:'POST',headers:requestHeaders,redirect:'error',signal:AbortSignal.timeout(15_000),
      body:JSON.stringify({prefix,limit,offset:0,sortBy:{column:'name',order:'asc'}}),
    });
    if(!response.ok) throw new Error('Listing failed: HTTP '+response.status);
    return response.json();
  };
  try {
    // The preflight inventory had 690 folders. A full, untruncated listing
    // MUST contain all 36 protected backup names by hash before any deletion.
    const root=await list('db/',1000);
    if(!Array.isArray(root)||root.length>=1000||root.some(x=>!x||typeof x.name!=='string')) throw new Error('Incomplete root inventory');
    const folders=root.map(x=>x.name.replace(/^db\//,'').replace(/\/$/,'')).filter(validSnapshot);
    const rootHashes=new Set(folders.map(hashBackupName));
    if([...preserve].some(h=>!rootHashes.has(h))) throw new Error('A protected backup was not found; no deletion');
    const candidates=[...new Set(folders)].filter(name=>allow.has(hashBackupName(name)));
    const groupSize=4;
    // At most four small read-only listings and one exact-path delete at a time.
    for(let i=0;i<candidates.length;i+=groupSize){
      const group=candidates.slice(i,i+groupSize);
      const paths=await Promise.all(group.map(async snapshot=>{
        const candidates=approvedOrphanPaths(snapshot,await list('db/'+snapshot,10),allow);
        result.inspected++;
        if(candidates===null){result.protected++;return [];}
        return candidates;
      }));
      const exactPaths=paths.flat();
      if(exactPaths.length){
        const deleted=await fetcher(storage+'/'+BUCKET,{
          method:'DELETE',headers:requestHeaders,redirect:'error',signal:AbortSignal.timeout(20_000),
          body:JSON.stringify({prefixes:exactPaths}),
        });
        if(!deleted.ok) throw new Error('Deletion failed: HTTP '+deleted.status);
        const response=await deleted.json();
        if(!Array.isArray(response)) throw new Error('Unexpected deletion response');
        const count=new Set(response.filter(item=>item&&typeof item.name==='string'&&exactPaths.includes(item.name)).map(item=>item.name)).size;
        if(count!==exactPaths.length) throw new Error('Deletion response did not confirm every exact path');
        result.removed+=count;
      }
    }
    result.ok=result.protected===0;
    if(!result.ok) result.reason='One or more prefixes changed and were protected';
    return result;
  } catch(error) {
    return {...result,reason:error instanceof Error?error.message:'Cleanup request failed'};
  }
}
export function cleanupApprovedOrphans(config:CleanupConfig,headers:Record<string,string>,fetcher:typeof fetch=fetch):Promise<CleanupResult> {
  return cleanupOrphanScope(config,headers,APPROVED_SCOPE,fetcher);
}
