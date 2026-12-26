// Select a small interior textile patch. Never project a supplier portrait onto
// the avatar. Reject skin, backgrounds and colours inconsistent with the SKU.
export function fabricSample(rgb:Uint8Array, shade:string, lower:boolean){
  const n=256, side=36;
  if(rgb.length!==n*n*3||!/^#[0-9a-f]{6}$/i.test(shade))return null;
  const target=[1,3,5].map(i=>parseInt(shade.slice(i,i+2),16));
  const distance=(a:number[],b:number[])=>Math.hypot(...a.map((x,i)=>x-b[i]));
  const bg=[0,1,2].map(i=>(rgb[i]+rgb[3*(n-1)+i])/2);
  let best=Infinity,patch:Uint8Array|null=null;
  for(const y of lower?[126,155,177]:[80,99,118,135]){
    for(const x of [96,110,124]){
      const pixels=new Uint8Array(side*side*3);
      let off=0,errors=0;
      const mean=[0,0,0];
      for(let j=0;j<side;j++)for(let i=0;i<side;i++){
        const k=3*((y+j)*n+x+i);
        const r=rgb[k],g=rgb[k+1],b=rgb[k+2];
        if((r>90&&r>g+15&&g>b+6&&r-b>25&&g>50&&r/g<1.8)||distance([r,g,b],bg)<13)errors++;
        for(let c=0;c<3;c++){
          mean[c]+=rgb[k+c]/(side*side);
          pixels[off++]=rgb[k+c];
        }
      }
      const score=distance(mean,target)+errors*.24;
      if(errors<side*side*.055&&score<92&&score<best){best=score;patch=pixels;}
    }
  }
  return patch;
}
