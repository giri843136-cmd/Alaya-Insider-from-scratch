import {Group,Mesh,BufferGeometry,Float32BufferAttribute} from 'three';
import {dressLength} from "../dress-profile";
import {footPose} from "../../components/looks/footwear";
import {cut,tailor} from '../../components/looks/tailor';
import {fabricSample} from '../fabric-sample';
import {clothing,type Piece,type Role} from '../wardrobe';

function piece(role:Role,name:string):Piece{return {role,name,slug:'sample',image:'/example.webp',shade:'navy'};}
test('new titles change the hem, shape, sleeve and neckline independent of slug',()=>{
  const gown=cut(piece('dress','Sleeveless pleated maxi gown'));
  const mini=cut(piece('dress','Long sleeve V-neck mini sheath dress'));
  expect(gown.hem).toBeLessThan(mini.hem);
  expect(gown.sleeve).toBe(0);
  expect(gown.pleats).toBe(true);
  expect(mini).toMatchObject({sleeve:3,slim:true,neck:'v'});
  expect(cut(piece('jeans','Wide leg denim jeans')).wide).toBe(true);
});
test.each(clothing)('produces finite geometry and UVs for %s',role=>{
  const group=new Group(),sku=piece(role,role);
  const mats=tailor(group,[sku],false);
  expect(mats.has(sku)).toBe(true);
  for(const item of group.children){
    const geo=(item as Mesh).geometry;
    for(const name of ['normal','position','uv'])expect(geo.getAttribute(name).array.every(Number.isFinite)).toBe(true);
    geo.dispose();
  }
  mats.forEach(m=>m.dispose());
});
test('only accepts an interior sample matching the garment',()=>{
  const rgb=new Uint8Array(256*256*3).fill(255);
  expect(fabricSample(rgb,'#ffffff',false)).toBeNull();
  for(let y=68;y<157;y++)for(let x=76;x<172;x++)rgb.set([43,53,110],(y*256+x)*3);
  expect(fabricSample(rgb,'#2b356e',false)).toHaveLength(36*36*3);
  expect(fabricSample(rgb,'#d83642',false)).toBeNull();
  expect(fabricSample(rgb,'',false)).toBeNull();
});

test('use a measured hem only for a clear centred garment, with explicit titles taking precedence',()=>{
  const photo=new Uint8Array(256*256*3).fill(248);
  const patch=new Uint8Array(36*36*3);
  for(let i=0;i<patch.length;i+=3)patch.set([21,89,60],i);
  for(let y=48;y<192;y++)for(let x=83;x<172;x++)photo.set([21,89,60],3*(256*y+x));
  expect(dressLength(photo,patch)).toBe('calf');
  expect(cut(piece('dress','Green dress'),'calf').hem).toBe(.378);
  expect(cut(piece('dress','Mini dress'),'calf').hem).toBe(.784);
  expect(dressLength(photo,null)).toBeNull();
  photo.set([21,89,60],3*(256*246+128));
  expect(dressLength(photo,patch)).toBeNull();
  expect(dressLength(photo,patch.fill(95))).toBeNull();
});

test('verified cascade cut cannot leak to a revised supplier image',()=>{
  const dress={...piece('dress','Wrap dress'),slug:'dress-mp000000030238541',image:'/MP000000030238541_437Wx649H_202602260306281.jpeg'};
  expect(cut(dress)).toMatchObject({cascade:true,sleeve:3,hem:.237});
  expect(cut({...dress,image:'/new.jpeg'}).cascade).toBe(false);
  expect(cut({...dress,slug:'other'}).cascade).toBe(false);
});

test('open jackets retain a separate shirt material',()=>{
  const jacket=piece('layer','Jacket'),shirt=piece('shirt','Shirt');
  const materials=tailor(new Group(),[shirt,jacket],false);
  expect(materials.has(shirt)&&materials.has(jacket)).toBe(true);
  expect(materials.get(jacket)).not.toBe(materials.get(shirt));
});

test('shoe changes restore the original heel position and normals without drift',()=>{
  const geo=new BufferGeometry();
  const pos=new Float32BufferAttribute([.1,.13,-.05,.12,.02,.125,.13,.9,0],3);
  geo.setAttribute('position',pos);
  geo.computeVertexNormals();
  const before=pos.array.slice(),normal=geo.getAttribute('normal').array.slice();
  for(let i=0;i<3;i++){
    footPose(geo,true);
    expect(pos.getY(0)).toBeLessThan(.07);
    expect(pos.getY(2)).toBe(before[7]);
    footPose(geo,false);
    expect(pos.array).toEqual(before);
    expect(geo.getAttribute('normal').array).toEqual(normal);
  }
});
