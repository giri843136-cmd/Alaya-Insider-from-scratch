import {MAX_LOOK_PICKS,MAX_PICK_TEXT,validSlug,occasions,occasionOf,outfitUrl,shadeOf,type Occasion,type Slot,type Piece} from './wardrobe';

export type SavedLook={slug:string;mode:Occasion;name:string;picks:string[]};
export type LookKey=Omit<SavedLook,'name'>;
export const lookId=(s:LookKey)=>outfitUrl(s.slug,s.mode,s.picks);
export function isLook(s:unknown):s is LookKey{
  if(!s || typeof s!=='object')return false;
  const a=s as Partial<LookKey>;
  return validSlug(a.slug)&&typeof a.mode==='string'&&occasionOf(a.mode)===a.mode&&
    Array.isArray(a.picks)&&a.picks.length>0&&a.picks.length<=MAX_LOOK_PICKS&&a.picks.every(validSlug)&&
    new Set([a.slug,...a.picks]).size===a.picks.length+1;
}
// Slugs contain only letters, digits and hyphens. No display text, shopper
// identifiers, retailer URLs or browsing history are carried in the fragment.
export function packLooks(looks:LookKey[]){
  if(!looks.length||looks.length>40||!looks.every(isLook))return '';
  return '#closet-v1='+looks.map(s=>[occasions.indexOf(s.mode),s.slug,...s.picks].join('.')).join('~');
}
export function unpackLooks(hash:string):LookKey[]{
  if(!hash.startsWith('#closet-v1=')||hash.length>40*(MAX_PICK_TEXT+224)+16)return [];
  const groups=hash.slice('#closet-v1='.length).split('~');
  if(groups.length>40)return [];
  const items=new Map<string,LookKey>();
  for(const group of groups){
    const [n,slug,...picks]=group.split('.');
    const item={mode:occasions[Number(n)],slug,picks};
    if(!/^[0-3]$/.test(n)||!isLook(item))return [];
    items.set(lookId(item),item);
  }
  return Array.from(items.values());
}
export function mergeLooks(existing:SavedLook[],incoming:SavedLook[]){
  const ids=new Set(existing.map(lookId));
  const added:SavedLook[]=[];
  let full=0;
  for(const item of incoming){
    if(!isLook(item)||ids.has(lookId(item)))continue;
    if(existing.length+added.length>=40){full++;continue;}
    added.push(item);ids.add(lookId(item));
  }
  return {next:[...added,...existing],count:added.length,full};
}
type Signal={slug:string;name:string};
// Rank only the already-vetted options inside each slot. Explicit pins always win.
export function personalPicks(slots:Slot[],current:number[],locked:(i:number)=>boolean,hearts:Signal[],recent:Signal[],looks:SavedLook[]){
  const scores=new Map<string,number>();
  const colours=new Map<string,number>();
  function prefer(slug:string,n:number,name?:string){
    scores.set(slug,Math.max(n,scores.get(slug)||0));
    const shade=name?shadeOf(name):'';
    if(shade)colours.set(shade,Math.min(12,(colours.get(shade)||0)+n/10));
  }
  for(const item of recent.slice(0,12))prefer(item.slug,20,item.name);
  for(const item of hearts.slice(0,40))prefer(item.slug,60,item.name);
  for(const look of looks){
    prefer(look.slug,50,look.name);
    for(const pick of look.picks)prefer(pick,40);
  }
  function affinity(p:Piece){return (scores.get(p.slug)||0)+(colours.get(p.shade)||0);}
  return slots.map((slot,i)=>locked(i)?current[i]:slot.options.reduce((best,item,index)=>
    affinity(item)>affinity(slot.options[best])?index:best,current[i]));
}
