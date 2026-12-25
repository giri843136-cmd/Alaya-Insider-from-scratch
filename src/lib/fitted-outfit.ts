import type {Piece,Role} from './wardrobe';

// Ordinate in a full-length portrait. Only the inset is a catalogue photograph.
const positions: Partial<Record<Role,number>>={
  shades:11,earrings:14,pendant:21,watch:49,bracelet:52,belt:39,bag:58,clutch:57,
  skirt:54,jeans:65,trousers:65,ethnicBottom:65,socks:85,
  sandal:93,heel:93,trainer:93,jutti:93,flat:93,loafer:93
};
export const heightFor=(role:Role)=>positions[role]??32;
export function fittingFiles(pieces:Piece[],male:boolean,available:string[]){
  if(pieces.length&&pieces.every(p=>available.includes('@'+p.slug))){
    const root='/api/looks/asset?rig='+(male?'men':'women');
    return [root,...pieces.map(p=>root+'&item='+encodeURIComponent(p.slug))];
  }
  if(!pieces.length||!pieces.every(p=>available.includes(p.slug)))return [];
  const root='/studio/fitting/'+(male?'men':'women')+'/';
  return [root+'body.glb',...pieces.map(p=>root+'items/'+p.slug+'.glb')];
}
