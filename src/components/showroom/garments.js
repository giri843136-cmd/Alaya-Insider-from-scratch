// Metres, Y up. Each section describes a full circumference, including the back.
// Separate surfaces share the same waist, shoulder, wrist and ankle landmarks.
import * as T from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export async function loadAvatar(url = '/studio/alaya-v1.glb') {
  // Embedded textures use the site's img-src blob allowance, without broadening connect-src.
  const loader = new GLTFLoader().register(parser => {
    parser.textureLoader = new T.TextureLoader(parser.options.manager);
    return {name: 'AlayaEmbeddedImages'};
  });
  const {scene} = await loader.loadAsync(url);
  scene.traverse(o => {
    if (!o.isMesh) return;
    o.geometry.computeVertexNormals();
    o.material.toneMapped = false;
  });
  return scene;
}

const {sin,cos,PI} = Math;
const clamp = x => Math.max(0, Math.min(1,x));
const V = T.Vector3;

export function dressAvatar(base, look) {
  const group = new T.Group(), root = new T.Group();
  group.add(root);
  root.scale.setScalar(2.1);
  root.position.y = -1.79;
  const pants = look.pants || look.kurta;
  const skin = ['#ffffff','#deae90','#b58669','#875d4b'][look.skinTone || 0];
  for (const part of base.children) {
    if (part.name.startsWith('Leg') && pants) continue;
    const mesh = part.clone();
    mesh.userData.sharedGeometry = true;
    if (mesh.name.startsWith('Leg')) {
      // Tuck the hidden thighs inside the skirt, keeping visible knees and calves intact.
      mesh.geometry = part.geometry.clone();
      mesh.userData.sharedGeometry = false;
      const pos = mesh.geometry.attributes.position;
      for (let i=0;i<pos.count;i++) {
        const ease=1-.22*clamp((pos.getY(i)-.64)/.12);
        pos.setXYZ(i,pos.getX(i)*ease,pos.getY(i),pos.getZ(i)*ease);
      }
    }
    if (mesh.name === 'Neck' || (mesh.name.startsWith('Arm') && !part.material.map)) {
      mesh.material=new T.MeshLambertMaterial({color:'#c09279',side:T.DoubleSide});
    }
    else mesh.material = part.material.clone();
    if (!mesh.name.startsWith('Hair')) mesh.material.color.multiply(new T.Color(skin));
    root.add(mesh);
  }
  const mats = new Map();
  function put(geometry,col,x=0,y=0,z=0,metal=0) {
    const id=col+':'+metal;
    if (!mats.has(id)) mats.set(id,new T.MeshStandardMaterial({
      color:col,roughness:metal?.29:.78,metalness:metal,side:T.DoubleSide,
    }));
    const mesh=new T.Mesh(geometry,mats.get(id));
    mesh.position.set(x,y,z);
    root.add(mesh);
    return mesh;
  }
  function oval(x,y,z,w,h,d,col,metal=0) {
    const mesh=put(new T.SphereGeometry(1,28,16),col,x,y,z,metal);
    mesh.scale.set(w,h,d);
    return mesh;
  }
  function trim(points,r,col,metal=0,closed=false) {
    return put(new T.TubeGeometry(new T.CatmullRomCurve3(points,closed),Math.max(24,points.length),r,7,closed),col,0,0,0,metal);
  }
  // Section rows run from top to bottom: y, half-width, front, back, optional centre x.
  function tailor(rows,col,warp,segments=112) {
    const positions=[],index=[],rings=[];
    function ring(row){
      const [y,w,front,back,cx=0]=row;
      const points=[];
      for(let j=0;j<segments;j++){
        const a=j*2*PI/segments;
        const v=new V(cx+w*sin(a),y,(front-back)/2+cos(a)*(front+back)/2);
        warp?.(v,a,y);
        points.push(v);
        const i=positions.length/3, next=j===segments-1?i-j:i+1;
        if(rings.length) index.push(i-segments,i,next,next,next-segments,i-segments);
        positions.push(v.x,v.y,v.z);
      }
      rings.push(points);
    }
    for(let n=0;n<rows.length-1;n++){
      const a=rows[n],b=rows[n+1],steps=Math.max(3,Math.ceil((a[0]-b[0])*85));
      const prev=rows[n-1]||a,after=rows[n+2]||b;
      for(let j=0;j<steps;j++){
        const t=j/steps;
        ring(a.map((x,i)=>{
          if (!i) return x+t*(b[i]-x);
          const slope=(left,right)=>left*right<=0?0:2*left*right/(left+right);
          const delta=b[i]-x;
          const left=slope((x-prev[i])/(prev[0]-a[0]||1),(delta/(a[0]-b[0])))*(a[0]-b[0]);
          const right=slope(delta/(a[0]-b[0]),(after[i]-b[i])/(b[0]-after[0]||1))*(a[0]-b[0]);
          return x+t*t*(3-2*t)*delta+t*(1-t)*((1-t)*left-t*right);
        }));
      }
    }
    ring(rows.at(-1));
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
    g.setIndex(index);
    g.computeVertexNormals();
    put(g,col);
    return rings;
  }
  const fabric=look.color,metal=look.metal||'#d4a45b',skirt=look.bottom||fabric;
  const seam=c=>'#'+new T.Color(c).multiplyScalar(.62).getHexString();
  const hem=look.hem??(look.short?.24:0);
  const length=look.kurta?.51:hem>.55?.653:hem>.35?.485:hem>.1?.322:.102;
  const fitted=look.shape>0, flare=look.shape<0;
  const separate=pants&&!look.kurta;
  const sleeve=look.sleeve || 'none';
  const fold=(a,y)=>sin(14*a+y*2.1+.5*sin(4*a))+0.45*sin(22*a-y*3)+.23*cos(9*a+5*y);
  const upper=tailor([
    [1.444,.073,.069,.064],[1.423,.125,.081,.078],[1.399,.168,.092,.088],
    [1.366,.167,.109,.094],[1.321,.152,.143,.1],[1.268,.153,.161,.107],
    [1.218,.144,.143,.105],[1.164,.132,.111,.101],[1.116,.128,.102,.098],
    [1.088,.135,.105,.101]
  ],fabric,(v,a,y)=>{
    const f=clamp((y-1.31)/.134);
    const cut=look.neck==='v'?Math.max(0,1-Math.abs(sin(a))*1.55):Math.pow(Math.max(0,cos(a)),3);
    const drop=(cos(a)>0?(look.neck==='v'?.095:.054)*cut:.012)*f*f;
    v.y-=drop;
    v.z+=drop*.59;
    v.z-=.012*Math.exp(-Math.pow(sin(a)*4,2)-Math.pow((y-1.268)*19,2))*Math.max(0,cos(a));
    v.z+=.0028*sin(12*a+14*y)*(1-f);
  });
  trim(upper[0],.0027,seam(fabric),0,true);
  if(look.buttons) for(let i=4;i<upper.length-1;i+=5){
    const p=upper[i][0];oval(p.x,p.y,p.z+.002,.0048,.0048,.003,metal,.63);
  }
  if(!separate){
    const w=look.kurta?.237:fitted?.181:flare?.24+.15*(.74-length):.228+.11*(.74-length);
    const lower=tailor([[1.113,.13,.105,.102],[1.085,.139,.108,.104],[1.006,.181,.121,.127],
      [.924,.206,.129,.153],[.83,.217,.124,.15],[.736,.219,.13,.148],
      [length,w,w*.59+.028,w*.63+.03]],skirt,(v,a,y)=>{
      const t=clamp((1.023-y)/(1.023-length));
      const d=(.002+Math.pow(t,1.32)*(fitted?.005:flare?.023:hem>.55?.007:.014))*fold(a,y);
      v.x+=d*sin(a);v.z+=d*cos(a);v.y+=.005*t*t*sin(8*a+.5);
    },160);
    trim(lower.at(-1),.002,seam(skirt),0,true);
  }
  if(separate){
    const c=look.trouser;
    tailor([[1.114,.13,.105,.102],[1.08,.142,.108,.104],[.99,.181,.121,.127],
      [.925,.201,.129,.148],[.87,.209,.128,.143],[.796,.212,.115,.127]],c,(v,a,y)=>{
        const t=clamp((.915-y)/.119);
        const u=Math.abs(sin(a));
        v.z+=t*t*(Math.sign(cos(a))*(.115*Math.sqrt(Math.max(0,1-(2*u-1)**2))-.121*Math.abs(cos(a))));
        v.y+=.012*t*u;
      });
  }
  const band=look.belt||seam(separate?look.trouser:skirt);
  tailor([[1.123,.132,.108,.106],[1.106,.135,.11,.107],[1.081,.145,.113,.11]],band);
  if(look.belt || look.buckle) {
    put(new RoundedBoxGeometry(.048,.034,.008,3,.004),metal,0,1.102,.113,.72);
    put(new T.BoxGeometry(.034,.022,.004),band,0,1.102,.117);
  }
  for(const s of [-1,1]){
    const x=s>0?.097:-.052,z=s>0?.008:-.035;
    if(pants){
      const wide=look.wide?.035:0;
      const leg=tailor([[.889,.094,.093,.107,s*.099],[.81,.104,.111,.123,s*.105],
        [.68,.092+wide*.15,.099,.11,s*.1],[.482,.072+wide*.52,.085,.09,s*.091],
        [.34,.067+wide*.58,.077,.097,s>0?.094:-.083],[.16,.055+wide,.061+z+wide,.062-z+wide,x],
        [.062,.054+wide,.065+z+wide,.064-z+wide,x]],look.trouser,(v,a,y)=>{
          if(look.kurta){
            const blend=clamp((y-.49)/.14);
            v.x*=1-.38*blend;v.z*=1-.42*blend;
          }
          v.z+=.002*fold(a,y)*clamp((.82-y)*5);v.x+=.001*sin(8*a+y);
        },72);
      trim(leg.at(-1),.002,seam(look.trouser),0,true);
    }
    if(sleeve!=='none'){
      const rows=[[1.422,.02,.043,.04,s*.132],[1.398,.056,.07,.066,s*.148],
        [1.352,.061,.074,.065,s*.17],[1.25,.05,.063,.053,s*.18],[1.202,.057,.062,.049,s*.183]];
      if(sleeve==='long') rows.push([1.12,.059,.063,.048,s*.201],[1.035,.05,.068,.031,s*.227],
        [.948,.043,.077,.004,s*.258],[.926,.036,.074,-.001,s*.266]);
      const arm=tailor(rows,fabric,(v,a,y)=>{v.z+=.0028*fold(a,y);},60);
      trim(arm.at(-1),.003,seam(fabric),0,true);
    }
    const shoe=look.shoe||'#48312c';
    const inset=look.socks||('#'+new T.Color('#bd886e').multiply(new T.Color(skin)).getHexString());
    tailor([[.102,.03,.033+z,.032-z,x],[.068,.032,.039+z,.033-z,x],[.045,.036,.074+z,.038-z,x],[.026,.04,.095+z,.04-z,x]],inset,null,48);
    const vamp=tailor([[.067,.037,.049+z,.044-z,x],[.045,.043,.12+z,.046-z,x],
      [.026,.047,.165+z,.048-z,x],[.004,.044,.169+z,.047-z,x]],shoe,(v,a,y)=>{
        v.y-=(.017*clamp((y-.02)/.047)*Math.max(0,cos(a)));
        v.x+=.004*sin(a)*cos(a);
      },64);
    trim(vamp[0],.002,seam(shoe),0,true);
    oval(x,.005,z+.061,.046,.009,.112,look.trainers?'#eee8dc':'#291c16');
    if(look.socks&&!pants)tailor([[.179,.039,.043+z,.044-z,x],[.095,.036,.042+z,.04-z,x],[.043,.041,.048+z,.045-z,x]],look.socks,null,48);
    if(look.earrings)put(new T.TorusGeometry(.015,.002,10,36),metal,s*.069,1.526,.064,.82);
    if(s>0?look.watch:look.bracelet){
      put(new T.TorusGeometry(.031,.004,8,32),metal,s*.276,.902,.045,.73).rotation.x=PI/2;
      if(s>0)oval(.276,.902,.077,.016,.018,.005,'#252122',.6);
    }
    if(look.shades)oval(s*.034,1.602,.109,.033,.022,.007,'#271d21',.33);
  }
  if (look.drape) {
    // The pallu crosses the bodice and falls down the back of the left shoulder.
    const rows=[[.93,-.116,.115,.081],[1.02,-.086,.134,.091],[1.126,-.018,.14,.103],
      [1.25,.049,.174,.095],[1.35,.102,.136,.074],[1.426,.13,.067,.057],
      [1.432,.139,-.017,.058],[1.388,.14,-.108,.061],[1.192,.162,-.151,.066],
      [.944,.174,-.164,.083],[.61,.176,-.162,.09]];
    const verts=[],indices=[],edges=[[],[]];
    for(let i=0;i<rows.length;i++){
      const [y,x,z,width]=rows[i];
      for(let j=0;j<=36;j++){
        const t=j/18-1;
        const v=new V(x+t*width,y-(i<5?.038*t:0),z+.009*sin(14*t));
        verts.push(v.x,v.y,v.z);
        if(j===0||j===36)edges[j/36].push(v);
        if(i&&j){const k=i*37+j;indices.push(k-38,k-37,k,k-38,k,k-1);}
      }
    }
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(verts,3));
    geometry.setIndex(indices);geometry.computeVertexNormals();
    put(geometry,skirt);
    edges.forEach(points=>trim(points,.004,metal,.5));
  }
  if(look.shades)put(new T.BoxGeometry(.024,.004,.004),metal,0,1.605,.11,.6);
  if(look.jewels){
    trim([[-.064,1.446,.029],[-.071,1.4,.087],[0,1.319,.148],[.071,1.4,.087],[.064,1.446,.029]].map(p=>new V(...p)),.0018,metal,.8);
    oval(0,1.313,.151,.009,.013,.004,metal,.7);
  }
  if(look.bag){
    const c=look.bag,x=-.298;
    put(new RoundedBoxGeometry(.172,.128,.076,4,.014),c,x,.647,.105);
    put(new RoundedBoxGeometry(.164,.069,.012,3,.006),seam(c),x,.675,.143);
    trim([new V(x-.056,.708,.116),new V(x-.036,.773,.075),new V(x,.793,.066),new V(x+.036,.773,.075),new V(x+.056,.708,.116)],.006,c);
    oval(x,.644,.154,.012,.012,.005,metal,.88);
  }
  return group;
}
