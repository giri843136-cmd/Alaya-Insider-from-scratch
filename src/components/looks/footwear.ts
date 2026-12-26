import * as T from 'three';
import type {Piece} from '@/lib/wardrobe';

// The exported rig stands in heels. Lower the arch for flats, preserving the
// tibia and the original bind pose for the next swap. All coordinates in m.
const rest=new WeakMap<T.BufferGeometry,{positions:Float32Array,normal?:T.BufferAttribute,flat:boolean}>();
export function footPose(geometry:T.BufferGeometry,flat:boolean){
  const pos=geometry.getAttribute('position');
  let pose=rest.get(geometry);
  if((pose?.flat??false)===flat)return;
  if(!pose){
    pose={positions:new Float32Array(pos.count*3),normal:geometry.getAttribute('normal')?.clone(),flat};
    rest.set(geometry,pose);
    const original=pose.positions;

    for(let i=0;i<pos.count;i++)original.set([pos.getX(i),pos.getY(i),pos.getZ(i)],3*i);
  }
  pose.flat=flat;
  const original=pose.positions;
  for(let i=0;i<pos.count;i++){
    const x=original[3*i],y=original[3*i+1],z=original[3*i+2];
    if(y>.4)continue;
    const blend=flat?1-T.MathUtils.smoothstep(y,.174,.4):0;
    const arch=T.MathUtils.smoothstep(.092-z,0,.15);
    pos.setXYZ(i,x,flat?Math.max(.024,y+blend*(.012-.123*arch)):y,z+blend*.038*T.MathUtils.smoothstep(z,0,.126));
  }
  pos.needsUpdate=true;
  if(flat||!pose.normal)geometry.computeVertexNormals();
  else geometry.setAttribute('normal',pose.normal.clone());
  geometry.computeBoundingSphere();geometry.computeBoundingBox();
}

// Closed shoe last swept from the heel counter to the toe box. The footbed
// and upper share section widths so the soles remain attached in profile.
export function shoePair(group:T.Group,piece:Piece,c:string){
  const trainer=piece.role==='trainer',loafer=piece.role==='loafer';
  const sole=trainer?.024:.015;
  const pointed=/pointed|jutti|mojari/i.test(piece.name);
  const rows=[
    [-.086,.006,.066],[-.08,.031,.092],[-.06,.043,.118],[-.027,.047,.127],
    [.008,.047,.144],[.036,.047,.14],
    [.064,.048,.127],[.086,.049,trainer?.109:.102],
    [.115,.05,trainer?.086:.081],[.146,.044,.058],[.168,pointed?.019:.032,.049],
    [pointed?.192:.18,.003,.036]
  ];
  for(const sign of [-1,1]){
    const x=.103*sign;
    function shell(bottom:boolean){
      const pos:number[]=[],indices:number[]=[],uv:number[]=[];
      const count=40;
      rows.forEach(([z,w,h],j)=>{
        const lift=Math.max(0,z-.133)*.21;
        const hi=bottom?sole+lift:h+lift,lo=bottom?lift:sole+lift-.006;
        for(let i=0;i<=count;i++){
          const theta=2*Math.PI*i/count;
          const round=(q:number)=>Math.sign(q)*Math.pow(Math.abs(q),bottom?.38:.68);
          pos.push(x+round(Math.cos(theta))*(w+(bottom?.002:0)),(lo+hi)/2+round(Math.sin(theta))*(hi-lo)/2,z);
          uv.push(i/count,j/(rows.length-1));
          if(i<count&&j<rows.length-1){
            const a=j*(count+1)+i,b=a+count+1;
            indices.push(a,a+1,b,b,a+1,b+1);
          }
        }
      });
      const last=(rows.length-1)*(count+1);
      for(let i=1;i<count-1;i++)indices.push(0,i+1,i,last,last+i,last+i+1);
      const geo=new T.BufferGeometry();
      geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
      geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
      geo.setIndex(indices);geo.computeVertexNormals();
      const mat=new T.MeshStandardMaterial({color:bottom?(trainer?'#f1eee8':'#402f29'):c,roughness:bottom?.77:trainer?.68:.42});
      const mesh=new T.Mesh(geo,mat);mesh.userData.item=piece.slug;group.add(mesh);
    }
    shell(true);shell(false);
    if(trainer||loafer){
      for(let i=0;i<(trainer?5:1);i++){
        const z=trainer?.028+i*.012:.068;
        const y=trainer?.146-i*.004:.129;
        const path=new T.CatmullRomCurve3([new T.Vector3(x-.044,y-.032,z),new T.Vector3(x,y,z+.003),new T.Vector3(x+.044,y-.032,z)]);
        group.add(new T.Mesh(new T.TubeGeometry(path,18,trainer?.002:.006,8,false),new T.MeshStandardMaterial({color:trainer?'#f5efe8':c})));
      }
    }
  }
}
