import * as T from 'three';
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {lower,one,upper,shoes,swatches,type Piece,type Role} from '@/lib/wardrobe';

// Design study in the supplied standing pose, in metres. Never derive a size,
// a unique silhouette or a texture from an ID. The product inset carries identity.
export function applyStyle(root:T.Group,all:Piece[],male:boolean){
  const pick=(...roles:Role[])=>all.find(p=>roles.includes(p.role));
  const color=(p?:Piece,otherwise='#49413e')=>swatches[p?.shade||'']||otherwise;
  const dress=pick(...one),top=pick(...upper),bottom=pick(...lower),layer=pick('layer');
  const shirt=color(top||dress,'#eaded1'),skirt=color(bottom||dress,'#67253a');
  const shoe=pick(...shoes),ear=pick('earrings');
  const gold='#e7b968';
  const props=new T.Group();
  root.traverse(o=>{
    if(!(o instanceof T.Mesh))return;
    const m=o.material as T.MeshStandardMaterial;
    if(m.name==='satin'||m.name==='trim'){
      const pos=o.geometry.getAttribute('position');
      // Reuse this GPU buffer when recolouring instead of retaining every prior selection.
      const attribute=o.geometry.getAttribute('color')||new T.BufferAttribute(new Float32Array(pos.count*3),3);
      const tint=new T.Color();
      for(let i=0;i<pos.count;i++){
        tint.set(pos.getY(i)>1.11?shirt:skirt);
        attribute.setXYZ(i,tint.r,tint.g,tint.b);
      }
      attribute.needsUpdate=true;
      o.geometry.setAttribute('color',attribute);
      m.vertexColors=true;m.color.set(0xffffff);m.needsUpdate=true;
      m.roughness=/silk|satin/i.test((dress||top)?.name||'')?.34:.68;
    }
    if(m.name==='gold'){o.visible=!!ear;m.color.set(color(ear,gold));}
    if(m.name==='patent'){
      m.color.set(color(shoe,'#332324'));
      o.visible=shoe?.role!=='sandal';
    }
    if(m.name==='sole')m.color.set(color(shoe,'#352d28')).multiplyScalar(.55);
  });
  root.add(props);
  const place=(g:T.BufferGeometry,c:string,x:number,y:number,z:number,metal=false)=>{
    const m=new T.MeshStandardMaterial({color:c,roughness:metal?.23:.62,metalness:metal?.78:.03,side:T.DoubleSide});
    const object=new T.Mesh(g,m);
    object.position.set(x,y,z);props.add(object);return object;
  };
  const oval=(c:string,x:number,y:number,z:number,w:number,h:number,d:number,metal=false)=>{
    const mesh=place(new T.SphereGeometry(1,32,20),c,x,y,z,metal);
    mesh.scale.set(w,h,d);return mesh;
  };
  const cord=(points:number[][],radius:number,c:string,metal=false)=>{
    const path=new T.CatmullRomCurve3(points.map(([x,y,z])=>new T.Vector3(x,y,z)));
    return place(new T.TubeGeometry(path,54,radius,10,false),c,0,0,0,metal);
  };
  // Radius, height and centre offsets describe the fitted display form.
  function form(c:string,rings:number[][],depth=.8){
    const geo=new T.LatheGeometry(rings.map(([r,y])=>new T.Vector2(r,y)),64);
    const pos=geo.getAttribute('position');
    for(let i=0;i<pos.count;i++){
      const [,y,x=0,z=0]=rings[i%rings.length];
      pos.setXYZ(i,pos.getX(i)+x,y,pos.getZ(i)*depth+z);
    }
    geo.computeVertexNormals();
    return place(geo,c,0,0,0);
  }
  const fabric=layer?color(layer):shirt;
  const long=dress && (['ethnic','sari'].includes(dress.role)||/maxi|gown|long dress/i.test(dress.name));
  if(long||bottom?.role==='skirt'){
    form(skirt,[[.265,long?.107:.584],[.219,.765],[.203,.945],[.187,1.01],[.15,1.095]],.91);
  }
  const neutral='#b4a493';
  if(male){
    form(neutral,[[.07,1.39],[.058,1.54],[.04,1.58]]);
    oval(neutral,0,1.629,.005,.09,.13,.099);
    form(skirt,[[.181,.855],[.186,.971],[.156,1.14]]);
  }
  if(male||top||layer||dress?.role==='ethnic'||dress?.role==='set'){
    form(fabric,[[.164,1.081],[.151,1.16],[.173,1.28,0,.015],[.185,1.35,0,.014],[.188,1.407],[.15,1.45],[.065,1.48]],.85);
    if(layer)cord([[0,1.095,.143],[0,1.24,.167],[0,1.35,.175],[0,1.418,.158]],.004,shirt);
  }
  for(const sign of [-1,1]){
    const x=(v:number)=>sign*v;
    if(male){
      form(neutral,[[.022,.81,x(.29)],[.029,.98,x(.29)],[.045,1.18,x(.21)],[.05,1.39,x(.178)]],1);
      oval(neutral,x(.29),.812,.002,.031,.068,.029);
      oval(neutral,x(.10),.143,-.014,.039,.079,.042);
      oval(color(shoe),x(.10),.056,.04,.063,.054,.127);
      oval(color(shoe),x(.10),.084,-.012,.06,.058,.079);
    }
    if(male||top||layer||dress?.role==='ethnic'||dress?.role==='set'){
      const sleeve=layer||top?.role==='shirt'||male||dress?.role==='ethnic';
      form(fabric,[...(sleeve?[[.038,.987,x(.283)],[.053,1.14,x(.204),-.02]]:[]),
        [.056,1.242,x(.186),-.014],[.059,1.37,x(.17)],[.045,1.425,x(.164)],[.001,1.456,x(.143)]],1.1);
    }
    if(male||bottom && bottom.role!=='skirt'||dress?.role==='set'){
      form(skirt,[[.059,.164,x(.10),-.02],[.073,.39,x(.094)],[.071,.57,x(.088)],[.103,.824,x(.089)],[.098,.928,x(.089)]],1.13);
    }
    if(shoe?.role==='sandal'){
      const c=color(shoe);
      for(const z of [.075,.107])cord([[x(.052),.02,z],[x(.077),.057,z],[x(.115),.06,z],[x(.147),.023,z]],.009,c);
      place(new T.TorusGeometry(.044,.008,12,48),c,x(.101),.162,-.019).rotation.x=Math.PI/2;
      cord([[x(.14),.16,-.019],[x(.131),.116,.045],[x(.073),.055,.09]],.006,c);
    }
    if(shoe?.role==='trainer'||shoe?.role==='loafer'){
      oval(color(shoe),x(.102),.067,.042,.058,.067,.128);
      oval('#e9e5dd',x(.102),.024,.052,.059,.022,.127);
    }
    const socks=pick('socks');
    if(socks)form(color(socks,'#faf5ed'),[[.046,.119,x(.1),-.018],[.051,.211,x(.098),-.02],[.056,.282,x(.096),-.021]],1.1);
    const wrist=sign<0?pick('watch'):pick('bracelet');
    if(wrist){
      const c=color(wrist,gold);
      const band=place(new T.TorusGeometry(.032,wrist.role==='watch'?.009:.005,12,48),c,x(.291),.944,0,true);
      band.rotation.x=Math.PI/2;
      if(wrist.role==='watch'){
        oval(c,x(.291),.944,.036,.021,.021,.006,true);
        oval('#282224',x(.291),.944,.042,.016,.016,.003);
      }
    }
    const shades=pick('shades');
    if(shades)oval(color(shades,'#231b18'),x(.037),1.612,male?.105:.093,.04,.025,.008,true);
  }
  const pendant=pick('pendant');
  if(pendant){
    const c=color(pendant,gold),y=/choker/i.test(pendant.name)?1.462:1.39;
    const z=y>1.45?.093:.178;
    cord([[-.062,1.47,-.046],[-.079,1.483,.036],[-.06,1.465,z*.78],[0,y,z],[.06,1.465,z*.78],[.079,1.483,.036],[.062,1.47,-.046]],.003,c,true);
    if(!/chain only|choker/i.test(pendant.name))oval(c,0,y-.013,z,.011,.017,.005,true);
  }
  const belt=pick('belt');
  if(belt){
    form(color(belt),[[.171,1.086],[.17,1.127]],.91);
    place(new RoundedBoxGeometry(.06,.039,.008,3,.004),gold,0,1.107,.157,true);
  }
  const bag=pick('bag','clutch');
  if(bag){
    const c=color(bag),small=bag.role==='clutch'||/mini/i.test(bag.name);
    place(new RoundedBoxGeometry(small?.202:.245,small?.125:.183,.085,4,.021),c,.326,.638,.071);
    cord([[.255,.691,.071],[.27,.794,.035],[.293,.83,.027],[.354,.791,.047],[.394,.691,.071]],.009,c);
    place(new RoundedBoxGeometry(.034,.021,.009,3,.003),gold,.326,.65,.117,true);
  }
  return props;
}
