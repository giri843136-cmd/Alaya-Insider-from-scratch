import * as T from 'three';
import {lower,swatches,type Piece} from '@/lib/wardrobe';
import {dressLength,hems,type DressLength} from '@/lib/dress-profile';
import {fabricSample} from '@/lib/fabric-sample';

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
// The CDN sometimes permits the shopper's browser but declines the server.
// Read only the exact public photo the backend just revalidated for this SKU.
async function browserSample(piece:Piece,approved:string|null,signal:AbortSignal){
  if(signal.aborted||!approved||approved!==encodeURIComponent(piece.image)||
     !piece.image.startsWith('https://img.tatacliq.com/'))return null;
  const image=new Image();
  image.crossOrigin='anonymous';
  image.referrerPolicy='no-referrer';
  const cancel=()=>image.removeAttribute('src');
  signal.addEventListener('abort',cancel,{once:true});
  const timer=setTimeout(cancel,16000);
  try{
    image.src=piece.image;
    await image.decode();
    if(signal.aborted||image.naturalWidth*image.naturalHeight>24000000||image.naturalWidth<96||image.naturalHeight<96)return null;
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=256;
    const ctx=canvas.getContext('2d');
    if(!ctx)return null;
    ctx.fillStyle='white';ctx.fillRect(0,0,256,256);
    ctx.drawImage(image,0,0,256,256);
    const rgba=ctx.getImageData(0,0,256,256).data;
    const rgb=new Uint8Array(256*256*3);
    for(let i=0;i<256*256;i++){
      rgb[3*i]=rgba[4*i];rgb[3*i+1]=rgba[4*i+1];rgb[3*i+2]=rgba[4*i+2];
    }
    const patch=fabricSample(rgb,swatches[piece.shade],lower.includes(piece.role));
    return patch?{patch,length:piece.role==='dress'?dressLength(rgb,patch):null}:null;
  }finally{
    signal.removeEventListener('abort',cancel);clearTimeout(timer);cancel();
  }
}

export type Fabric={patch:Uint8Array;length:DressLength|null};
export async function readFabric(piece:Piece,signal:AbortSignal):Promise<Fabric|null>{
  if(!piece.slug||!piece.shade||!piece.image||piece.image.includes('photo-pending.svg'))return null;
  const r=await fetch('/api/looks/fabric?item='+encodeURIComponent(piece.slug),{signal});
  if(r.status===204)return browserSample(piece,r.headers.get('X-Atelier-Photo'),signal);
  if(r.status!==200)return null;
  const patch=new Uint8Array(await r.arrayBuffer());
  const key=r.headers.get('X-Dress-Length');
  const length=key&&Object.hasOwn(hems,key)?key as DressLength:null;
  return !signal.aborted&&patch.length===3888?{patch,length}:null;
}

export function applyFabric(piece:Piece,m:T.MeshStandardMaterial,{patch}:Fabric){
  const pixels=new Uint8Array(36*36*4);
  const mean=[0,0,0];
  for(let i=0;i<patch.length;i++)mean[i%3]+=patch[i]/1296;
  // Remove baked directional shading from solids. Repeating a shadow creates
  // phantom stripes. Keep real print variation where the listing specifies it.
  const variation=/print|floral|stripe|check|pattern|paisley|plaid/i.test(piece.name)?1:.07;
  for(let i=0;i<1296;i++){
    for(let c=0;c<3;c++)pixels[4*i+c]=Math.round(mean[c]+(patch[3*i+c]-mean[c])*variation);
    pixels[4*i+3]=255;
  }
  m.map?.dispose();m.map=tile(pixels,36,6,true);
  m.color.set(0xffffff);m.needsUpdate=true;
}
