// Estimate a length band only from a centred, full-length catalogue pose.
// A cropped subject or an ambiguous background must keep its title-based cut.
export type DressLength='ankle'|'calf'|'knee'|'short';
export const hems:Record<DressLength,number>={ankle:.16,calf:.378,knee:.575,short:.745};
export function dressLength(photo:Uint8Array,patch:Uint8Array|null):DressLength|null{
  if(!patch||patch.length!==36*36*3||photo.length!==256*256*3)return null;
  const mean=[0,0,0];
  for(let i=0;i<patch.length;i++)mean[i%3]+=patch[i]/1296;
  const spread=Math.max(...mean)-Math.min(...mean);
  // Do not mistake a grey studio or a skin tone for a dress.
  if(spread<18||mean[0]>mean[1]&&mean[1]>mean[2])return null;
  const matches=(x:number,y:number)=>{
    const i=3*(256*y+x);
    const r=photo[i],g=photo[i+1],b=photo[i+2];
    if(Math.max(r,g,b)-Math.min(r,g,b)<spread*.34)return false;
    const gain=(r+g+b)/(mean[0]+mean[1]+mean[2]);
    return gain>.39&&gain<2.25&&Math.hypot(r-gain*mean[0],g-gain*mean[1],b-gain*mean[2])<Math.max(16,spread*.58);
  };
  let start=0,end=0,gaps=0,valid=0;
  for(let y=0;y<256;y++){
    let center=0,edges=0;
    for(let x=0;x<256;x+=2)if(matches(x,y)){
      if(x>=84&&x<=172)center++;
      if(x<20||x>=236)edges++;
    }
    if(edges>6)return null;
    if(center>=12){
      if(!start)start=y;
      end=y;valid++;gaps=0;
    }else if(start&&++gaps>7)break;
  }
  if(start<32||start>79||end>230||end<121||valid<.82*(end-start)||end-start<62)return null;
  // Reject a close crop where a top fills the frame to the bottom.
  for(let y=241;y<256;y++)if(matches(128,y))return null;
  return end>=201?'ankle':end>=179?'calf':end>=151?'knee':'short';
}
