import * as T from 'three';
import {hems,type DressLength} from '@/lib/dress-profile';
import type {Fabric} from './textile';
import {lower,one,upper,swatches,type Piece} from '@/lib/wardrobe';

// Horizontal sections of the standing Bordeaux rig, in metres:
// elevation, half-width, half-depth, centre depth, lateral offset.
type Ring=[number,number,number,number?,number?];
const tau=2*Math.PI;
export function cut(p:Piece,length?:DressLength|null){
  const n=p.name.toLowerCase().replace(/-/g,' ');
  // Hand-fitted details only apply to this verified photo revision. A new
  // supplier photo or a different SKU must fall back to its own evidence.
  const cascade=p.role==='dress'&&p.slug.endsWith('-mp000000030238541')&&
    p.image.endsWith('/MP000000030238541_437Wx649H_202602260306281.jpeg');
  return {
    cascade,
    hem:cascade?.237:/maxi|floor length|full length|gown|long dress|ankle length|saree|sari|lehenga/.test(n)?.133:
      /midi|calf length/.test(n)?.392:/mini|above knee/.test(n)?.784:/knee/.test(n)?.571:length?hems[length]:.688,
    flare:cascade||/pleat|flared?|a line|gown|anarkali|lehenga|skater|tiered/.test(n),
    pleats:/pleat|saree|sari/.test(n),
    slim:!cascade&&/slim|skinny|bodycon|sheath|pencil|legging|tights/.test(n),
    sleeve:cascade?3:/sleeveless|strapless|camisole|spaghetti|tank top/.test(n)?0:/three quarter|3\/4|elbow/.test(n)?2:
      /short sleeve|half sleeve/.test(n)?1:/long sleeve|full sleeve|sweater|jacket|blazer|hoodie/.test(n)||['layer','shirt','kurta','ethnic'].includes(p.role)?3:1,
    neck:/v neck|wrap|surplice/.test(n)?'v':/square neck/.test(n)?'square':/high neck|turtleneck/.test(n)?'high':'round',
    sheen:/satin|silk|velvet|leather/.test(n),
    wide:/wide|palazzo|bootcut|relaxed|baggy/.test(n),
    hemPant:/shorts/.test(n)?.694:/cropped|capri/.test(n)?.359:.134,
    wrap:/wrap|surplice/.test(n)
  };
}

// Rebuild only the selected pieces, never stretch a photograph over a body.
export function tailor(group:T.Group,all:Piece[],male:boolean,fabrics=new Map<Piece,Fabric>()){
  const dress=all.find(p=>one.includes(p.role));
  const top=all.find(p=>upper.includes(p.role));
  const bottom=all.find(p=>lower.includes(p.role));
  const layer=all.find(p=>p.role==='layer');
  const base=(role:Piece['role'],shade:string):Piece=>({slug:'',role,shade,name:'',image:''});
  const bodice=layer||dress||top||base('tee','ivory');
  const legs=bottom||dress||base('trousers','navy');
  const two=legs.role==='set'||/jumpsuit/i.test(legs.name);
  const skirt=legs.role==='skirt'||legs.role==='sari'||(legs.role==='dress'&&!two)||/lehenga/i.test(legs.name);
  const mats=new Map<Piece,T.MeshStandardMaterial>();
  function material(p:Piece){
    let mat=mats.get(p);
    if(!mat){
      const satin=cut(p).sheen;
      mat=new T.MeshPhysicalMaterial({color:cut(p).cascade?'#184739':swatches[p.shade]||'#716462',side:T.DoubleSide,
        specularIntensity:satin?.75:.28,roughness:satin?.34:.79,sheen:satin?.32:.055,sheenColor:0xfff3ee,sheenRoughness:.68});
      mat.color.multiplyScalar(.73);
      mat.userData.fabric=p.slug;
      mats.set(p,mat);
    }
    return mat;
  }
  function mesh(p:Piece,geo:T.BufferGeometry){
    const m=new T.Mesh(geo,material(p));
    m.name=p.role;m.userData.item=p.slug;group.add(m);return m;
  }
  // Smooth loft with a welded normal at the UV seam. The angular folds
  // broaden toward the hem, with a small gravity ripple along the bias.
  function loft(p:Piece,rings:Ring[],fold=0,neck=false,mode:'normal'|'hem'|'ruffle'|'open'='normal'){
    const detail=cut(p),segments=96,steps=(rings.length-1)*5;
    const positions=[],uv=[],indices=[];
    const total=rings.at(-1)![0]-rings[0][0];
    for(let j=0;j<=steps;j++){
      const section=Math.min(rings.length-2,Math.floor(j/5)),t=j/5-section;
      const at=(k:number)=>T.MathUtils.lerp(rings[section][k]||0,rings[section+1][k]||0,t);
      const y=at(0),rx=at(1),rz=at(2),z=at(3),x=at(4);
      const v=(y-rings[0][0])/total;
      for(let i=0;i<=segments;i++){
        const u=i/segments;
        // Open front panels expose the actual selected underlayer.
        const gap=mode==='open'?.24+.29*v:0;
        const a=gap?gap+(tau-2*gap)*u:tau*(u-.5);
        const front=Math.cos(a),side=Math.sin(a);
        const pleat=detail.pleats?Math.asin(Math.sin(20*a))*.64:Math.sin(12*a+.55*v);
        const wave=fold*(1-v)**1.55*(pleat+.27*Math.cos(7*a+v));
        const bias=.0009*Math.sin(y*67+side*3+Math.cos(4*a))*Math.sin(v*Math.PI);
        let drop=0;
        if(neck&&front>0){
          const curve=detail.neck==='v'?Math.max(0,1-Math.abs(side)*1.35)*.113:detail.neck==='square'?.074*Math.min(1,front*4):detail.neck==='high'?0:.047*front*front;
          drop=curve*v**4;
        }
        if(mode==='hem'&&front>0){
          const slit=Math.max(0,1-Math.abs(side-.25)*1.65);
          drop-=.354*slit**1.65*(1-v)**1.36;
        }
        if(mode==='ruffle')drop+=.014*(1-v)*Math.sin(11*a)+.098*Math.max(0,1-Math.abs(side))*Math.max(0,front);
        positions.push(x+(rx+wave+bias)*side,y-drop,z+(rz+wave+bias)*front);
        // Align the front centreline on every section. Keep meter scale
        // consistent at the waist and invert the vertical image coordinate.
        uv.push((gap?a/tau:u-.5)*tau*rings[Math.floor(rings.length/2)][1],1.5-y+drop);
        if(i<segments&&j<steps){
          const k=j*(segments+1)+i,b=k+segments+1;
          indices.push(k,k+1,b,b,k+1,b+1);
        }
      }
    }
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(indices);g.computeVertexNormals();
    const norm=g.getAttribute('normal');
    for(let j=0;mode!=='open'&&j<=steps;j++){
      const k=j*(segments+1),h=k+segments;
      const n=new T.Vector3().fromBufferAttribute(norm,k).add(new T.Vector3().fromBufferAttribute(norm,h)).normalize();
      for(const i of [k,h])norm.setXYZ(i,n.x,n.y,n.z);
    }
    mesh(p,g);
  }
  const bottomCut=cut(legs,fabrics.get(legs)?.length);
  if(skirt){
    const {hem,flare,slim,pleats}=bottomCut;
    const edge=bottomCut.cascade?.266:slim?.191:hem>.67?.22:flare?.275+(1-hem)*.082:.219+(1-hem)*.047;
    const panels:Ring[]=[[hem,edge,edge*.78,-.012]];
    if(hem<.5)panels.push([.58,.2+(edge-.2)*.55,.168,-.014]);
    panels.push([.831,.198+(edge-.198)*(hem>.67?.72:.23),hem>.67?.164:.145,-.013],
      [.939,.196,.148,-.015],[1.013,.184,.14,-.014],[1.119,.148,.115,-.009]);
    loft(legs,panels,pleats?.018:slim?.003:flare?.012:.003,false,bottomCut.cascade?'hem':'normal');
  }else{
    const {wide,slim,hemPant}=bottomCut;
    for(const s of [-1,1]){
      const w=wide?.113:slim?.057:.078;
      const rings:Ring[]=[[hemPant,hemPant>.6?.091:w,hemPant>.6?.101:w*1.12,-.019,.1*s]];
      if(hemPant<.4)rings.push([.43,wide?.106:.075,.086,-.015,.098*s]);
      if(hemPant<.55)rings.push([.583,wide?.102:.076,.085,.002,.087*s]);
      rings.push([.75,.093,.108,-.006,.085*s],[.861,.101,.12,-.012,.087*s],[.94,.099,.126,-.018,.083*s]);
      loft(legs,rings,wide?.002:.001);
    }
    loft(legs,[[.798,.049,.052,-.012],[.844,.159,.095,-.014],[.909,.179,.114,-.018],[.957,.185,.129,-.016],[1.024,.177,.134,-.015],[1.122,.149,.113,-.009]]);
  }
  const b=cut(bodice),extra=(male?.019:0)+(layer?.017:0);
  const tunic=['ethnic','kurta'].includes(bodice.role)&&!/lehenga/i.test(bodice.name);
  const torso:Ring[]=[];
  if(tunic)torso.push([/short kurta/i.test(bodice.name)?.755:.526,.229,.177,-.01],[.85,.207,.158,-.009]);
  if(tunic||layer||/longline|untucked/.test(bodice.name))torso.push([.974,.202,.158,-.01]);
  torso.push([1.076,.17+extra,.142,-.009],[1.128,.151+extra,.124,-.004],[1.18,.142+extra,.11],
    [1.26,.152+extra,.121,.019],[1.319,.154+extra,.132,.021],[1.39,.16+extra,.106,.006],
    [1.433,.164+extra,.096],[1.458,b.sleeve?.16:.121,.085],[1.477,b.sleeve?.132:.096,.074],[1.492,.069,.066]);
  if(b.neck==='high')torso.push([1.531,.06,.065]);
  if(layer&&top){
    const lining:Ring[]=torso.filter(r=>r[0]>=1.076).map(([y,x,z,d])=>[y,x-.015,z,d]);
    loft(top,lining,.002,true);
    loft(layer,torso.map(([y,x,z,d])=>[y,x,z+.017,d]),.004,false,'open');
  }else loft(bodice,torso,tunic?.011:.002,true);
  if(b.cascade||/ruffle|flounce/i.test(bodice.name)){
    loft(bodice,[[1.306,.211,.178,.011],[1.362,.204,.161,.012],[1.434,.187,.106,.006],
      [1.475,.136,.086],[1.496,.078,.072]],.019,false,'ruffle');
  }
  for(const s of [-1,1]){
    if(b.sleeve){
      const arm:Ring[]=[];
      if(b.sleeve===3)arm.push([.966,.034,.036,0,.29*s],[.994,.04,.042,-.006,.281*s],
        [1.024,b.cascade?.052:.045,.049,-.011,.267*s],[1.067,.053,.056,-.017,.25*s]);
      if(b.sleeve>=2)arm.push([1.138,.054,.062,-.02,.222*s]);
      arm.push([1.247,.055,.066,-.019,.183*s],[1.36,.057,.067,-.016,.163*s],[1.415,.052,.065,-.02,.158*s],[1.451,.046,.061,-.019,.147*s],[1.472,.024,.028,0,.133*s],[1.477,.003,.007,0,.122*s]);
      loft(bodice,arm,.001);
    }
  }
  function seam(p:Piece,points:number[][],r:number){
    const path=new T.CatmullRomCurve3(points.map(([x,y,z])=>new T.Vector3(x,y,z)));
    mesh(p,new T.TubeGeometry(path,48,r,10,false));
  }
  if(b.wrap||bodice.role==='sari'){
    seam(bodice,[[-.102,1.45,.071],[-.063,1.347,.154],[.014,1.265,.149],[.083,1.174,.099],[.133,1.106,.074]],bodice.role==='sari'?.035:.006);
    loft(bodice,[[1.077,.172,.144,-.009],[1.118,.155,.13,-.007]]);
  }
  if(b.cascade||/tie waist|waist tie|belted/i.test(bodice.name)){
    loft(bodice,[[1.085,.174,.149,-.005],[1.145,.154,.132,-.004]]);
    const knot=mesh(bodice,new T.SphereGeometry(.024,24,16));
    knot.position.set(.078,1.113,.131);
    for(const side of [-1,1]){
      const ribbon=new T.CatmullRomCurve3([[.078,1.11,.134],[.089+side*.033,1.082,.149],
        [.094+side*.043,1.026,.138],[.099+side*.029,.933+side*.038,.133]].map(v=>new T.Vector3(...v)));
      const ribbonMesh=mesh(bodice,new T.TubeGeometry(ribbon,32,.016,8,false));
      ribbonMesh.scale.z=.4;ribbonMesh.position.z=.085;
    }
  }
  if(!layer&&(bodice.role==='shirt'||/button front/i.test(bodice.name))){
    seam(bodice,[[0,1.084,.135],[0,1.175,.115],[0,1.262,.145],[0,1.32,.16],[0,1.39,.118],[0,1.441,.09]],.006);
    for(const [y,z] of [[1.107,.137],[1.18,.124],[1.257,.153],[1.321,.166],[1.398,.123]]){
      const stud=new T.Mesh(new T.SphereGeometry(.0055,16,8),new T.MeshStandardMaterial({color:0xe6dbca,roughness:.3}));
      stud.position.set(0,y,z);group.add(stud);
    }
  }
  return mats;
}
