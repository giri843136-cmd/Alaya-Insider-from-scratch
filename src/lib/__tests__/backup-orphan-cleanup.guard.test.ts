import { APPROVED_ORPHAN_HASHES, PROTECTED_BACKUP_HASHES, approvedOrphanPaths, cleanupOrphanScope, confirmsProductionBuild, hashBackupName } from '@/lib/backup-orphan-cleanup';
const config={url:'https://example.supabase.co',bucket:'alaya-backups',key:'test-only'};
const snapshot='2026-12-12T171529-12345678',safe='2026-12-26T072909-11111111',folder='db/'+snapshot;
const scope={projectHash:hashBackupName(config.url),orphan:[hashBackupName(snapshot)],protected:[hashBackupName(safe)]};
const allow=new Set(scope.orphan);
const entry=(name:string)=>({id:'fixture-id',name});
const parts=[1,2,3].map(n=>'catalogue.db.gz.part-0'+n);
const root=[{name:snapshot},{name:safe}];
describe('owner-approved orphan backup cleanup',()=>{
  it('pins 654 orphan and 36 protected hashes; only exact file paths qualify',()=>{
    expect(APPROVED_ORPHAN_HASHES).toHaveLength(654);
    expect(PROTECTED_BACKUP_HASHES).toHaveLength(36);
    expect(new Set([...APPROVED_ORPHAN_HASHES,...PROTECTED_BACKUP_HASHES]).size).toBe(690);
    expect([...APPROVED_ORPHAN_HASHES,...PROTECTED_BACKUP_HASHES].every(h=>/^[a-f0-9]{64}$/.test(h))).toBe(true);
    expect(approvedOrphanPaths(snapshot,parts.map(entry),allow)).toEqual(parts.map(p=>folder+'/'+p));
    expect(approvedOrphanPaths(snapshot,[],allow)).toEqual([]);
    expect(approvedOrphanPaths(snapshot,[entry(parts[1])],allow)).toEqual([folder+'/'+parts[1]]);
    expect(approvedOrphanPaths(safe,parts.map(entry),allow)).toBeNull();
  });
  it('protects a whole folder if any unexpected file or manifest appears',()=>{
    expect(approvedOrphanPaths(snapshot,[entry(parts[0]),entry('manifest.json')],allow)).toBeNull();
    expect(approvedOrphanPaths(snapshot,[entry('catalogue-seed.json')],allow)).toBeNull();
    expect(approvedOrphanPaths(snapshot,[entry(parts[0]),entry(parts[0])],allow)).toBeNull();
    expect(approvedOrphanPaths(snapshot,[{id:null,name:parts[0]}],allow)).toBeNull();
    expect(approvedOrphanPaths(snapshot,[entry('../other')],allow)).toBeNull();
  });
  it('never sends to another project and removes only approved exact paths',async()=>{
    const calls:string[][]=[];
    const fake=jest.fn(async (_url:unknown,init:RequestInit={})=>{
      const data=JSON.parse(String(init.body));
      if(init.method==='POST') return new Response(JSON.stringify(data.prefix==='db/'?root:data.prefix===folder?parts.map(entry):[]));
      calls.push(data.prefixes);
      return new Response(JSON.stringify(data.prefixes.map((name:string)=>({name}))));
    }) as unknown as typeof fetch;
    expect((await cleanupOrphanScope({...config,url:'https://other.supabase.co'},{},scope,fake)).ok).toBe(false);
    expect(fake).not.toHaveBeenCalled();
    expect(await cleanupOrphanScope(config,{},scope,fake)).toEqual({ok:true,inspected:1,removed:3,protected:0});
    expect(calls).toEqual([parts.map(p=>folder+'/'+p)]);
  });
  it('never deletes if the protected root folder is missing, listing fails or a manifest appears',async()=>{
    const denied=jest.fn(async()=>new Response('',{status:402})) as unknown as typeof fetch;
    expect((await cleanupOrphanScope(config,{},scope,denied)).ok).toBe(false);
    expect((denied as jest.Mock).mock.calls.every(([,init])=>init.method==='POST')).toBe(true);
    const missing=jest.fn(async()=>new Response(JSON.stringify([{name:snapshot}]))) as unknown as typeof fetch;
    expect((await cleanupOrphanScope(config,{},scope,missing)).ok).toBe(false);
    expect((missing as jest.Mock).mock.calls.every(([,init])=>init.method==='POST')).toBe(true);
    const fake=jest.fn(async (_url:unknown,init:RequestInit={})=>{
      if(init.method==='DELETE') throw new Error('must not delete');
      const data=JSON.parse(String(init.body));
      return new Response(JSON.stringify(data.prefix==='db/'?root:[entry(parts[0]),entry('manifest.json')]));
    }) as unknown as typeof fetch;
    expect(await cleanupOrphanScope(config,{},scope,fake)).toMatchObject({ok:false,removed:0,protected:1});
    expect((fake as jest.Mock).mock.calls.every(([,init])=>init.method==='POST')).toBe(true);
  });
  it('requires canonical live build and intact catalogue before any cleanup',async()=>{
    const sha='a'.repeat(40);
    const fixture={sha,environment:'production',instance:{runtime:{servedSha:sha,stale:false}},content:{products:57636,fingerprint:'00c272e96924'}};
    const serve=(value:unknown)=>jest.fn(async()=>new Response(JSON.stringify(value))) as unknown as typeof fetch;
    expect(await confirmsProductionBuild(sha,serve(fixture))).toBe(true);
    expect(await confirmsProductionBuild('b'.repeat(40),serve(fixture))).toBe(false);
    expect(await confirmsProductionBuild(sha,serve({...fixture,content:{products:1,fingerprint:'wrong'}}))).toBe(false);
    expect(await confirmsProductionBuild('',serve(fixture))).toBe(false);
  });
});
