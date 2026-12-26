import * as T from 'three';
import type {Piece} from '@/lib/wardrobe';

function tile(data:Uint8Array,n:number,frequency:number,colour=false){
  const t=new T.DataTexture(data,n,n,T.RGBAFormat);
  t.wrapS=t.wrapT=T.MirroredRepeatWrapping;
  t.repeat.set(frequency,frequency);
  if(colour)t.colorSpace=T.SRGBColorSpace;
  t.generateMipmaps=true;t.anisotropy=4;
  t.minFilter=T.LinearMipMapLinearFilter;t.magFilter=T.LinearFilter;t.needsUpdate=true;
  return t;
}
export function weave(piece:Piece,m:T.MeshStandardMaterial){
  const n=96,data=new Uint8Array(n*n*4),pattern=new Uint8Array(data.length);
  const knit=/knit|ribbed|wool|crochet/i.test(piece.name);
  const denim=/denim|jeans/i.test(piece.name);
  const stripe=/striped|pinstripe/i.test(piece.name),check=/check|plaid|gingham/i.test(piece.name);
  for(let i=0;i<n*n;i++){
    const x=i%n,y=Math.floor(i/n);
    const ridge=Math.sin((denim?x+y:knit?x:y)*Math.PI/(knit?8:3));
    const value=127+60*ridge+35*Math.cos(x*Math.PI/2)*Math.cos(y*Math.PI/2);
    data.set([value,value,value,255],4*i);
    const tone=check?(x<48?47:0)+(y<48?47:0):stripe&&( /vertical|pinstripe/i.test(piece.name)?x:y)<15?89:0;
    pattern.set([255-tone,255-tone,255-tone,255],4*i);
  }
  m.bumpMap=tile(data,n,knit?15:24);m.bumpScale=knit?.0016:.00055;
  if(stripe||check)m.map=tile(pattern,n,16,true);
}
// Each material belongs to a single outfit generation. A delayed supplier
// response cannot paint a replacement item, even when the role is unchanged.
export async function dressFromPhoto(piece:Piece,m:T.MeshStandardMaterial,signal:AbortSignal){
  if(!piece.slug||!piece.shade||!piece.image||piece.image.includes('photo-pending.svg'))return false;
  const r=await fetch('/api/looks/fabric?item='+encodeURIComponent(piece.slug),{signal});
  if(r.status!==200)return false;
  const rgb=new Uint8Array(await r.arrayBuffer());
  if(signal.aborted||rgb.length!==36*36*3)return false;
  const pixels=new Uint8Array(36*36*4);
  for(let i=0;i<36*36;i++)pixels.set([rgb[i*3],rgb[i*3+1],rgb[i*3+2],255],i*4);
  m.map?.dispose();m.map=tile(pixels,36,6,true);
  m.color.set(0xffffff);m.needsUpdate=true;
  return true;
}
