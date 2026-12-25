import {realpathSync,statSync} from 'node:fs';
import {dirname,join,sep} from 'node:path';
import {resolveDbLocation} from './db-path';
import {validSlug} from './wardrobe';

// A trusted operator/feed can install assets atomically beside the persistent
// database. Never follow an asset outside the dedicated directory.
export function atelierFile(rig:string,item:string,root=process.env.ATELIER_ASSET_ROOT||join(dirname(resolveDbLocation().path),'fitting')){
  if(!['women','men','products'].includes(rig)||(!item&&rig==='products')||(item&&!validSlug(item)))return null;
  try{
    const path=realpathSync(join(root,rig,rig==='products'?'':item?'items':'',(item||'body')+'.glb'));
    if(!path.startsWith(realpathSync(root)+sep))return null;
    const stat=statSync(path);
    if(!stat.isFile()||stat.size<20||stat.size>48*1024*1024)return null;
    return path;
  }catch{return null;}
}
export function fittingInventory(slugs:string[],male:boolean){
  const rig=male?'men':'women',shipped=join(process.cwd(),'public/studio/fitting');
  // Never combine different exports of a body with incompatible garments.
  if(atelierFile(rig,''))return slugs.filter(s=>atelierFile(rig,s)).map(s=>'@'+s);
  return atelierFile(rig,'',shipped)?slugs.filter(s=>atelierFile(rig,s,shipped)):[];
}
