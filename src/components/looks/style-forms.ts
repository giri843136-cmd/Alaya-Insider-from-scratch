import {tailor} from './tailor';
import {weave,dressFromPhoto} from './textile';
import * as T from 'three';
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {shoes,swatches,type Piece,type Role} from '@/lib/wardrobe';

// Design study in the supplied standing pose, in metres. Never derive a size,
// a unique silhouette or a texture from an ID. The product inset carries identity.
export function applyStyle(root:T.Group,all:Piece[],male:boolean,signal?:AbortSignal,refresh?:()=>void){
  const pick=(...roles:Role[])=>all.find(p=>roles.includes(p.role));
  const color=(p?:Piece,otherwise='#49413e')=>swatches[p?.shade||'']||otherwise;
  const shoe=pick(...shoes),ear=pick('earrings');
  const gold='#e7b968';
  const props=new T.Group();
  root.traverse(o=>{
    if(!(o instanceof T.Mesh))return;
    const m=o.material as T.MeshStandardMaterial;
    // Hide the original outfit under the new cut, including the straps.
    if(m.name==='satin'||m.name==='trim'||m.name==='gold')o.visible=false;
    if(m.name==='patent'){
      m.color.set(color(shoe,'#332324'));
      o.visible=!shoe||shoe.role==='heel'&&!/sandal/i.test(shoe.name);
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
  for(const [piece,mat] of tailor(props,all,male)){
    weave(piece,mat);
    if(signal)void dressFromPhoto(piece,mat,signal).then(changed=>{
      if(changed&&!signal.aborted)refresh?.();
    }).catch(()=>{ /* Always keep the woven material if the source is unavailable. */ });
  }
  const neutral='#b4a493';
  if(male){
    form(neutral,[[.07,1.39],[.058,1.54],[.04,1.58]]);
    oval(neutral,0,1.629,.005,.09,.13,.099);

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
    if(ear){
      const c=color(ear,gold),stud=/stud/i.test(ear.name);
      oval(c,x(.074),1.576,.011,.006,.006,.006,true);
      if(!stud){
        const r=/large|oversized/i.test(ear.name)?.027:.016;
        place(new T.TorusGeometry(r,.0022,12,44),c,x(.075),1.576-r,.011,true).rotation.y=sign*.48;
        if(/drop|jhum|dangle/i.test(ear.name))oval(c,x(.075),1.572-2*r,.011,.009,.014,.009,true);
      }
    }
    if(shoe?.role==='flat'||shoe?.role==='jutti'){
      oval(color(shoe),x(.099),.038,.109,.051,.033,.059);
      if(shoe.role==='jutti')cord([[x(.061),.047,.108],[x(.1),.073,.119],[x(.14),.047,.108]],.0035,gold,true);
    }
    if(shoe&&(shoe.role==='sandal'||/sandal/i.test(shoe.name))){
      const c=color(shoe);
      if(/wedge/i.test(shoe.name)){
        const block=place(new RoundedBoxGeometry(.079,.082,.129,4,.012),c,x(.1),.046,-.004);
        block.rotation.x=.39;
      }
      for(const z of /single strap/i.test(shoe.name)?[.092]:[.075,.107])cord([[x(.052),.02,z],[x(.077),.057,z],[x(.115),.06,z],[x(.147),.023,z]],.009,c);
      place(new T.TorusGeometry(.044,.008,12,48),c,x(.101),.162,-.019).rotation.x=Math.PI/2;
      cord([[x(.14),.16,-.019],[x(.131),.116,.045],[x(.073),.055,.09]],.006,c);
    }
    if(shoe?.role==='trainer'||shoe?.role==='loafer'){
      oval(color(shoe),x(.102),.067,.042,.058,.067,.128);
      oval(shoe.role==='trainer'?'#e9e5dd':'#382f2a',x(.102),.024,.052,.059,.022,.127);
      if(shoe.role==='trainer'){
        for(let j=0;j<5;j++)cord([[x(.076),.12-j*.004,.019+j*.015],[x(.1),.136-j*.004,.027+j*.015],[x(.129),.119-j*.004,.034+j*.015]],.0026,'#e4dfd7');
      }else cord([[x(.054),.09,.063],[x(.1),.137,.07],[x(.148),.09,.063]],.008,color(shoe));
    }
    const socks=pick('socks');
    if(socks)form(color(socks,'#faf5ed'),[[.046,.119,x(.1),-.018],[.051,.211,x(.098),-.02],[.056,.282,x(.096),-.021]],1.1);
    const wrist=sign<0?pick('watch'):pick('bracelet');
    if(wrist){
      const c=color(wrist,gold);
      const band=place(new T.TorusGeometry(.029,wrist.role==='watch'?.009:.005,12,48),c,x(.279),.944,0,true);
      band.rotation.x=Math.PI/2;
      if(wrist.role==='watch'){
        oval(c,x(.279),.944,.036,.021,.021,.006,true);
        oval('#282224',x(.279),.944,.042,.016,.016,.003);
      }
    }
    const shades=pick('shades');
    if(shades)oval(color(shades,'#231b18'),x(.037),1.612,male?.105:.093,.04,.025,.008,true);
  }
  const pendant=pick('pendant');
  if(pendant){
    const c=color(pendant,gold),y=/choker/i.test(pendant.name)?1.462:/long|layered/i.test(pendant.name)?1.30:1.366;
    const z=y>1.45?.089:y<1.34?.166:.14;
    cord([[-.062,1.47,-.046],[-.071,1.495,.023],[-.062,1.467,.082],[-.035,(y+1.467)/2,y>1.45?.091:y<1.34?.126:.102],[0,y,z],[.035,(y+1.467)/2,y>1.45?.091:y<1.34?.126:.102],[.062,1.467,.082],[.071,1.495,.023],[.062,1.47,-.046]],.003,c,true);
    if(/layered|double strand/i.test(pendant.name))cord([[-.079,1.48,.036],[0,1.378,.131],[.079,1.48,.036]],.002,c,true);
    if(!/choker/i.test(pendant.name)&&(!/chain/i.test(pendant.name)||/pendant/i.test(pendant.name)))oval(c,0,y-.013,z,.011,.017,.005,true);
  }
  const belt=pick('belt');
  if(belt){
    form(color(belt),[[.171,1.086],[.17,1.127]],.91);
    place(new RoundedBoxGeometry(.06,.039,.008,3,.004),gold,0,1.107,.157,true);
  }
  const bag=pick('bag','clutch');
  if(bag){
    const c=color(bag),small=bag.role==='clutch'||/mini/i.test(bag.name);
    const tote=/tote|shopper/i.test(bag.name);
    const w=small?.202:tote?.295:.245,h=small?.125:tote?.232:.183;
    place(new RoundedBoxGeometry(w,h,.085,4,.021),c,.326,.638,.071);
    if(!tote)place(new RoundedBoxGeometry(w-.009,h*.49,.015,3,.007),c,.326,.638+h*.218,.112);
    for(const a of [-1,1])place(new T.TorusGeometry(.012,.0026,10,32),gold,.326+a*.068,.638+h*.42,.107,true);
    cord([[.258,.638+h*.42,.105],[.264,.785,.04],[.293,.832,.013],[.363,.789,.045],[.394,.638+h*.42,.105]],.007,c);
    // Rolled leather piping follows the front panel.
    const l=.326-w*.46,r=.326+w*.46,lo=.638-h*.45,hi=.638+h*.43;
    cord([[l,hi,.113],[l,.636,.113],[l,lo+.012,.113],[l+.013,lo,.113],[.326,lo,.113],[r-.013,lo,.113],[r,lo+.012,.113],[r,.636,.113],[r,hi,.113]],.0018,c);
    place(new RoundedBoxGeometry(.034,.021,.009,3,.003),gold,.326,.65,.117,true);
  }
  return props;
}
